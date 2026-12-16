import AsyncStorage from '@react-native-async-storage/async-storage'
import { AppState, type AppStateStatus } from 'react-native'
import type { Session } from '@supabase/supabase-js'
import * as WebBrowser from 'expo-web-browser'
import * as Linking from 'expo-linking'
import Constants from 'expo-constants'
import { supabase } from '../config/supabase'
import { ACTIVE_TUNNEL_URL, fetchLatestCloudTunnelUrl, getConnectionState } from '../config/env'

// Permet à la fenêtre d'authentification intégrée de se fermer automatiquement au retour
WebBrowser.maybeCompleteAuthSession()

export interface MobileUserProfile {
  id: string
  email: string
  fullName: string
  role: string
  companyId: string
  companyName: string
}

const PROFILE_STORAGE_KEY = '@kota_mobile_user_profile'

const USER_DATA_CACHE_KEYS = [
  '@kota_planning_cache',
  '@kota_chantiers_cache',
  '@kota_mobile_depot_photos',
  '@kota_created_devis',
]

function withTimeout<T>(promise: PromiseLike<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    let settled = false
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        resolve(fallback)
      }
    }, ms)

    Promise.resolve(promise)
      .then((val) => {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          resolve(val)
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          resolve(fallback)
        }
      })
  })
}

export function formatRoleLabel(role?: string): string {
  switch ((role || '').toLowerCase()) {
    case 'admin':
    case 'administrateur':
      return 'Administrateur'
    case 'metreur':
      return 'Métreur / Chiffreur'
    case 'conducteur':
    case 'conducteur_travaux':
      return 'Conducteur de travaux'
    case 'chef_chantier':
      return 'Chef de chantier'
    case 'technicien':
      return 'Technicien terrain'
    case 'commercial':
      return 'Commercial'
    case 'comptable':
      return 'Comptable'
    default:
      return role || 'Collaborateur'
  }
}

/**
 * Construit les en-têtes HTTP authentifiés pour tous les appels vers KOTA Web (/api/mobile/*).
 */
export async function getAuthHeaders(
  extraHeaders: Record<string, string> = {}
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Bypass-Tunnel-Reminder': 'true',
    ...extraHeaders,
  }

  try {
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }
  } catch {
    // Non-bloquant
  }

  return headers
}

export async function getCachedUserProfile(): Promise<MobileUserProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(PROFILE_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && parsed.id && parsed.companyId) {
      return parsed as MobileUserProfile
    }
    return null
  } catch {
    return null
  }
}

async function clearUserDataCaches() {
  try {
    await AsyncStorage.multiRemove(USER_DATA_CACHE_KEYS)
  } catch {
    // Non-bloquant
  }
}

async function saveProfileAndCleanIfSwitched(profile: MobileUserProfile) {
  const prev = await getCachedUserProfile()
  if (prev && prev.companyId !== profile.companyId) {
    await clearUserDataCaches()
  }
  await AsyncStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile))
}

function extractParamsFromAuthUrl(url: string): Record<string, string> {
  const params: Record<string, string> = {}
  const parsePart = (part?: string) => {
    if (!part) return
    part.split('&').forEach((pair) => {
      if (!pair) return
      const eqIdx = pair.indexOf('=')
      if (eqIdx === -1) return
      const key = decodeURIComponent(pair.slice(0, eqIdx))
      const val = decodeURIComponent(pair.slice(eqIdx + 1).replace(/\+/g, ' '))
      params[key] = val
    })
  }

  const hashIdx = url.indexOf('#')
  const queryIdx = url.indexOf('?')

  if (queryIdx !== -1) {
    const queryStr =
      hashIdx !== -1 && hashIdx > queryIdx
        ? url.slice(queryIdx + 1, hashIdx)
        : url.slice(queryIdx + 1)
    parsePart(queryStr)
  }

  if (hashIdx !== -1) {
    parsePart(url.slice(hashIdx + 1))
  }

  return params
}

export function isAuthCallbackUrl(url?: string | null): boolean {
  if (!url) return false
  return (
    url.includes('auth-callback') ||
    url.includes('access_token=') ||
    url.includes('code=')
  )
}

/**
 * Traite une URL de retour OAuth (`exp://.../auth-callback#access_token=...` ou `?code=...`)
 * et active la session Supabase + le profil entreprise.
 */
export async function completeAuthFromCallbackUrl(url: string): Promise<{
  success: boolean
  profile?: MobileUserProfile
  error?: string
}> {
  const params = extractParamsFromAuthUrl(url)

  if (params.error || params.error_description) {
    return {
      success: false,
      error: params.error_description || params.error || 'Authentification Google refusée.',
    }
  }

  let activeSession: Session | null = null

  if (params.code) {
    const { data: exchData, error: exchErr } =
      await supabase.auth.exchangeCodeForSession(params.code)
    if (exchErr || !exchData?.session) {
      return {
        success: false,
        error: exchErr?.message || 'Échec de validation du code Google.',
      }
    }
    activeSession = exchData.session
  } else if (params.access_token && params.refresh_token) {
    const { data: setData, error: setErr } = await supabase.auth.setSession({
      access_token: params.access_token,
      refresh_token: params.refresh_token,
    })
    if (setErr || !setData?.session) {
      return {
        success: false,
        error: setErr?.message || "Impossible d'activer la session Google.",
      }
    }
    activeSession = setData.session
  } else {
    return {
      success: false,
      error:
        "Session Google absente dans l'URL de retour. Vérifiez « exp://** » et « kotamobile://** » dans Supabase → Authentication → Redirect URLs.",
    }
  }

  return await resolveProfileFromSession(activeSession)
}

/**
 * Vérifie au démarrage si Expo Go a été ouvert/rechargé via un deep link OAuth.
 */
export async function handleInitialAuthUrlIfPresent(): Promise<MobileUserProfile | null> {
  try {
    const initialUrl = await Linking.getInitialURL()
    if (initialUrl && isAuthCallbackUrl(initialUrl)) {
      const res = await completeAuthFromCallbackUrl(initialUrl)
      if (res.success && res.profile) {
        return res.profile
      }
    }
  } catch {}
  return null
}

/**
 * Connexion Google 100% intégrée dans l'application mobile (Chrome Custom Tab / Safari Auth Sheet).
 * Gère aussi le bug connu Android/Samsung où openAuthSessionAsync reste bloqué alors que
 * le deep link est déjà reçu par Linking ou que l'utilisateur revient au premier plan.
 */
/**
 * Construit les URLs OAuth adaptées à l'environnement :
 * - APK/IPA compilé : retour direct `kotamobile://auth-callback` (aucun rebond)
 * - Expo Go via tunnel `*.exp.direct` : retour direct `exp://*.exp.direct/--/auth-callback`
 * - Expo Go sur Wi-Fi local (`exp://192.168.x.x:8081/...`) : Supabase bloque les IP locales
 *   non-loopback, donc on passe par le rebond invisible 0ms `https://<tunnel>/auth/expo-bounce?to=exp://...`
 *   qui referme immédiatement la fenêtre vers l'app mobile sans jamais afficher le site web.
 */
async function getMobileOAuthUrls(): Promise<{
  appReturnUrl: string
  supabaseRedirectTo: string
}> {
  const isExpoGo =
    Constants.executionEnvironment === 'storeClient' ||
    Constants.appOwnership === 'expo' ||
    Boolean((Constants as any).expoGoConfig?.developer)

  let appReturnUrl = Linking.createURL('auth-callback')

  if (isExpoGo) {
    const hostUri =
      Constants.expoConfig?.hostUri ||
      (Constants as any).expoGoConfig?.debuggerHost ||
      ''
    if (hostUri) {
      const cleanHost = hostUri.replace(/^exp:\/\//, '').replace(/\/+$/, '')
      appReturnUrl = `exp://${cleanHost}/--/auth-callback`
    } else {
      appReturnUrl = Linking.createURL('auth-callback', { scheme: 'exp' })
    }
  }

  // Détecter si l'URL Expo Go contient une IP locale (bloquée par Supabase Auth)
  const isLocalIpExpoUrl = /^exp:\/\/\d{1,3}(\.\d{1,3}){3}(:\d+)?\//i.test(appReturnUrl)

  if (isLocalIpExpoUrl) {
    const conn = getConnectionState()
    let httpsBase =
      (conn.url && conn.url.startsWith('https://') ? conn.url : null) ||
      (await withTimeout(fetchLatestCloudTunnelUrl(), 2500, null)) ||
      (ACTIVE_TUNNEL_URL && ACTIVE_TUNNEL_URL.startsWith('https://') ? ACTIVE_TUNNEL_URL : null)

    if (httpsBase) {
      httpsBase = httpsBase.replace(/\/+$/, '')
      return {
        appReturnUrl,
        supabaseRedirectTo: `${httpsBase}/auth/expo-bounce?to=${encodeURIComponent(appReturnUrl)}`,
      }
    }
  }

  return {
    appReturnUrl,
    supabaseRedirectTo: appReturnUrl,
  }
}

export async function signInWithGoogleInApp(): Promise<{
  success: boolean
  cancelled?: boolean
  profile?: MobileUserProfile
  error?: string
}> {
  try {
    const { appReturnUrl, supabaseRedirectTo } = await getMobileOAuthUrls()
    console.log('[KOTA Auth] 1. appReturnUrl:', appReturnUrl)
    console.log('[KOTA Auth] 1b. supabaseRedirectTo:', supabaseRedirectTo)

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: supabaseRedirectTo,
        skipBrowserRedirect: true,
        queryParams: {
          prompt: 'select_account',
        },
      },
    })

    if (error || !data?.url) {
      console.warn('[KOTA Auth] Erreur signInWithOAuth:', error?.message)
      return {
        success: false,
        error: error?.message || "Impossible d'initialiser la connexion Google.",
      }
    }

    console.log('[KOTA Auth] 2. Ouverture fenêtre Google intégrée...')

    const callbackUrl = await new Promise<{
      type: 'success' | 'cancel' | 'error'
      url?: string
      error?: string
    }>((resolve) => {
      let settled = false
      let foregroundTimer: ReturnType<typeof setTimeout> | null = null
      let leftApp = false

      const finish = (outcome: {
        type: 'success' | 'cancel' | 'error'
        url?: string
        error?: string
      }) => {
        if (settled) return
        settled = true
        if (foregroundTimer) clearTimeout(foregroundTimer)
        urlSub.remove()
        appStateSub.remove()
        console.log('[KOTA Auth] 3. Retour fenêtre Google:', outcome.type)
        resolve(outcome)
      }

      // 1. Écoute directe du deep link Android/iOS
      const urlSub = Linking.addEventListener('url', ({ url }) => {
        console.log('[KOTA Auth] Linking URL reçue:', url.slice(0, 80))
        if (isAuthCallbackUrl(url)) {
          try {
            WebBrowser.dismissBrowser()
          } catch {}
          finish({ type: 'success', url })
        }
      })

      // 2. Filet de sécurité : si l'app revient au premier plan sans retour, débloquer le loader
      const appStateSub = AppState.addEventListener('change', (state: AppStateStatus) => {
        if (state === 'background' || state === 'inactive') {
          leftApp = true
          if (foregroundTimer) {
            clearTimeout(foregroundTimer)
            foregroundTimer = null
          }
        } else if (state === 'active' && leftApp && !settled) {
          foregroundTimer = setTimeout(() => {
            finish({ type: 'cancel' })
          }, 2500)
        }
      })

      // 3. Ouverture de la fenêtre Google intégrée (écoute le retour sur appReturnUrl)
      WebBrowser.openAuthSessionAsync(data.url, appReturnUrl)
        .then((res) => {
          console.log('[KOTA Auth] openAuthSessionAsync résolu:', res.type)
          if (res.type === 'success' && res.url) {
            finish({ type: 'success', url: res.url })
          } else {
            finish({ type: 'cancel' })
          }
        })
        .catch((err: any) => {
          console.warn('[KOTA Auth] Erreur openAuthSessionAsync:', err?.message)
          finish({
            type: 'error',
            error: err?.message || "Impossible d'ouvrir la fenêtre Google.",
          })
        })
    })

    if (callbackUrl.type === 'cancel') {
      // Vérifier si une session a quand même été enregistrée entre-temps
      const { data: sessionCheck } = await supabase.auth.getSession()
      if (sessionCheck?.session) {
        return await resolveProfileFromSession(sessionCheck.session)
      }
      return { success: false, cancelled: true }
    }

    if (callbackUrl.type === 'error' || !callbackUrl.url) {
      return {
        success: false,
        error: callbackUrl.error || "La connexion Google n'a pas pu aboutir.",
      }
    }

    return await completeAuthFromCallbackUrl(callbackUrl.url)
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Erreur lors de la connexion avec Google.',
    }
  }
}

/**
 * Résout rapidement le profil complet + l'entreprise (company_id) sans jamais bloquer le loader.
 */
export async function resolveProfileFromSession(session: Session): Promise<{
  success: boolean
  profile?: MobileUserProfile
  error?: string
}> {
  const user = session.user
  const email = (user.email || '').trim().toLowerCase()

  // 1. Si KOTA Web est déjà connecté, appel rapide (max 3s) à /api/mobile/auth/me
  const conn = getConnectionState()
  if (conn.status === 'connected' && conn.url) {
    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 3000)

      const res = await fetch(`${conn.url}/api/mobile/auth/me`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Bypass-Tunnel-Reminder': 'true',
          Accept: 'application/json',
        },
        signal: controller.signal,
      })
      clearTimeout(timeout)

      if (res.status === 403) {
        const errData = await res.json().catch(() => ({}))
        await supabase.auth.signOut().catch(() => {})
        return {
          success: false,
          error: errData.error || 'Votre compte a été suspendu par votre administrateur.',
        }
      }

      if (res.ok) {
        const data = await res.json()
        if (data.success && data.user) {
          const profile: MobileUserProfile = {
            id: data.user.id,
            email: data.user.email || email,
            fullName: data.user.fullName || email.split('@')[0] || 'Utilisateur KOTA',
            role: data.user.role || 'collaborateur',
            companyId: data.user.companyId,
            companyName: data.user.companyName || 'Mon Entreprise',
          }
          await saveProfileAndCleanIfSwitched(profile)
          return { success: true, profile }
        }
      }
    } catch {
      // Bascule immédiate sur Supabase ci-dessous
    }
  }

  // 2. Résolution directe et rapide via Supabase (avec timeout de sécurité 4s par requête)
  let role = 'collaborateur'
  let fullName =
    [user.user_metadata?.first_name, user.user_metadata?.last_name]
      .filter(Boolean)
      .join(' ')
      .trim() ||
    user.user_metadata?.full_name ||
    email.split('@')[0] ||
    'Utilisateur KOTA'
  let companyId: string | null = null
  let companyName = user.user_metadata?.company_name || 'Mon Entreprise'

  if (email) {
    const authRes = await withTimeout(
      supabase
        .from('authorized_users')
        .select('first_name, last_name, role, status, company_id')
        .ilike('email', email)
        .maybeSingle(),
      4000,
      { data: null } as any
    )

    const authRecord = authRes?.data
    if (authRecord) {
      if (authRecord.status === 'suspendu') {
        await supabase.auth.signOut().catch(() => {})
        return {
          success: false,
          error: 'Votre compte a été suspendu par votre administrateur.',
        }
      }
      const composed = [authRecord.first_name, authRecord.last_name]
        .filter(Boolean)
        .join(' ')
        .trim()
      if (composed) fullName = composed
      if (authRecord.role) role = authRecord.role
      if (authRecord.company_id) companyId = authRecord.company_id
    }
  }

  if (!companyId) {
    const ownRes = await withTimeout(
      supabase
        .from('companies')
        .select('id, name')
        .eq('owner_id', user.id)
        .maybeSingle(),
      4000,
      { data: null } as any
    )
    if (ownRes?.data?.id) {
      companyId = ownRes.data.id
      if (ownRes.data.name) companyName = ownRes.data.name
    }
  }

  if (!companyId) {
    const setRes = await withTimeout(
      supabase
        .from('company_settings')
        .select('company_id, company_name')
        .eq('user_id', user.id)
        .maybeSingle(),
      4000,
      { data: null } as any
    )
    if (setRes?.data?.company_id) {
      companyId = setRes.data.company_id
      if (setRes.data.company_name) companyName = setRes.data.company_name
    }
  }

  const finalCompanyId = companyId || user.id

  if (companyId) {
    const compRes = await withTimeout(
      supabase.from('companies').select('name').eq('id', companyId).maybeSingle(),
      3500,
      { data: null } as any
    )
    if (compRes?.data?.name) companyName = compRes.data.name
  }

  const profile: MobileUserProfile = {
    id: user.id,
    email,
    fullName,
    role,
    companyId: finalCompanyId,
    companyName,
  }

  await saveProfileAndCleanIfSwitched(profile)

  return { success: true, profile }
}

/**
 * Connexion par email et mot de passe (identique au compte KOTA Web).
 */
export async function signInWithEmail(
  email: string,
  password: string
): Promise<{
  success: boolean
  profile?: MobileUserProfile
  error?: string
}> {
  const cleanEmail = email.trim().toLowerCase()
  if (!cleanEmail || !password) {
    return {
      success: false,
      error: 'Veuillez renseigner votre adresse email et votre mot de passe.',
    }
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    })

    if (error || !data?.session) {
      const raw = String(error?.message || '').toLowerCase()
      if (raw.includes('invalid login credentials')) {
        return {
          success: false,
          error:
            'Email ou mot de passe incorrect. Si votre compte utilise Google, cliquez sur « Continuer avec Google ».',
        }
      }
      if (raw.includes('email not confirmed')) {
        return {
          success: false,
          error:
            'Votre adresse email n’est pas encore confirmée. Validez votre compte depuis KOTA Web.',
        }
      }
      if (raw.includes('network') || raw.includes('fetch')) {
        return {
          success: false,
          error: 'Connexion internet indisponible. Vérifiez votre réseau et réessayez.',
        }
      }
      return {
        success: false,
        error: error?.message || 'Impossible de vous connecter pour le moment.',
      }
    }

    return await resolveProfileFromSession(data.session)
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Erreur réseau lors de la connexion.',
    }
  }
}

/**
 * Restaure la session sauvegardée au démarrage de KOTA Mobile.
 */
export async function restoreMobileAuthSession(): Promise<MobileUserProfile | null> {
  try {
    const { data } = await supabase.auth.getSession()
    const session = data?.session
    if (!session) {
      await AsyncStorage.removeItem(PROFILE_STORAGE_KEY).catch(() => {})
      return null
    }

    const res = await resolveProfileFromSession(session)
    if (res.success && res.profile) {
      return res.profile
    }

    return await getCachedUserProfile()
  } catch {
    return null
  }
}

/**
 * Déconnexion complète et purge des caches locaux pour éviter tout mélange entre entreprises.
 */
export async function signOutMobile(): Promise<void> {
  try {
    await supabase.auth.signOut()
  } catch {}
  try {
    await AsyncStorage.multiRemove([PROFILE_STORAGE_KEY, ...USER_DATA_CACHE_KEYS])
  } catch {}
}
