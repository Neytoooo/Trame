import AsyncStorage from '@react-native-async-storage/async-storage'
import Constants from 'expo-constants'

// Tunnel public actif sécurisé (mis à jour automatiquement par tunnel-manager)
export const ACTIVE_TUNNEL_URL = 'https://6c74a8b32d7840.app.lhr.life'

// Topic de synchronisation cloud temps réel (ntfy.sh)
export const CLOUD_SYNC_TOPIC = 'kota_btp_tunnel_sync_7f8a92'

// IP locale Wi-Fi (mise à jour automatiquement par tunnel-manager)
export const SERVER_LOCAL_IP = '192.168.1.14'
export const SERVER_PORT = '3000'

export type ConnectionStatus = 'connecting' | 'connected' | 'offline'

export interface ConnectionState {
  status: ConnectionStatus
  url: string | null
  mode: 'wifi' | 'cloud' | null
  lastCheckedAt: number | null
}

const STORAGE_KEYS = {
  KOTA_API_URL: '@kota_api_url',
  GEMINI_KEY: '@kota_gemini_key',
}

export const DEFAULT_CONFIG = {
  SUPABASE_URL: 'https://yljsnkiewgsubimwatji.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_bGSTGeJbehf9bOumU0Nb2Q_WUzay69-',
  GEMINI_API_KEY: process.env.EXPO_PUBLIC_GEMINI_API_KEY || '',
  KOTA_API_URL: ACTIVE_TUNNEL_URL || `http://${SERVER_LOCAL_IP}:${SERVER_PORT}`,
}

let cachedKotaUrl: string | null = null
let lastVerifiedAt = 0
let inFlightDiscovery: Promise<ConnectionState> | null = null

let connectionState: ConnectionState = {
  status: 'connecting',
  url: null,
  mode: null,
  lastCheckedAt: null,
}

type ConnectionListener = (state: ConnectionState) => void
const listeners = new Set<ConnectionListener>()

function notifyListeners(next: ConnectionState) {
  connectionState = next
  listeners.forEach((fn) => {
    try {
      fn(next)
    } catch {}
  })
}

export function getConnectionState(): ConnectionState {
  return connectionState
}

export function subscribeConnectionState(listener: ConnectionListener): () => void {
  listeners.add(listener)
  listener(connectionState)
  return () => {
    listeners.delete(listener)
  }
}

function getExpoLanUrl(): string | null {
  const hostUri = Constants.expoConfig?.hostUri
  if (!hostUri) return null
  const host = hostUri.split(':')[0]
  if (
    host &&
    !host.startsWith('192.168.56.') &&
    !host.startsWith('169.254.') &&
    host !== 'localhost' &&
    host !== '127.0.0.1'
  ) {
    return `http://${host}:${SERVER_PORT}`
  }
  return null
}

export function getAutoDetectedHost(): string {
  if (ACTIVE_TUNNEL_URL) {
    return ACTIVE_TUNNEL_URL.replace(/\/+$/, '')
  }
  return getExpoLanUrl() || `http://${SERVER_LOCAL_IP}:${SERVER_PORT}`
}

function isLocalUrl(url: string): boolean {
  return url.startsWith('http://')
}

async function pingKotaServer(baseUrl: string, timeoutMs = 4500): Promise<boolean> {
  const clean = baseUrl.trim().replace(/\/+$/, '')
  if (!clean) return false

  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), timeoutMs)
    const res = await fetch(`${clean}/api/mobile/ping`, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'Bypass-Tunnel-Reminder': 'true',
        Accept: 'application/json',
      },
    })
    clearTimeout(timeout)

    if (res.ok) {
      const data = await res.json().catch(() => null)
      if (data && data.ok === true) return true
    }

    // Secours si le serveur web n'a pas encore été redémarré avec /api/mobile/ping
    if (res.status === 404) {
      const fallbackCtrl = new AbortController()
      const fbTimeout = setTimeout(() => fallbackCtrl.abort(), timeoutMs)
      const fbRes = await fetch(`${clean}/api/mobile/planning`, {
        method: 'GET',
        signal: fallbackCtrl.signal,
        headers: {
          'Bypass-Tunnel-Reminder': 'true',
          Accept: 'application/json',
        },
      })
      clearTimeout(fbTimeout)
      if (fbRes.ok) {
        const fbData = await fbRes.json().catch(() => null)
        return Boolean(fbData && fbData.success)
      }
    }

    return false
  } catch {
    return false
  }
}

interface CloudEndpoints {
  tunnelUrl: string | null
  lanUrl: string | null
}

async function fetchLatestCloudEndpoints(): Promise<CloudEndpoints> {
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 4000)

    const res = await fetch(`https://ntfy.sh/${CLOUD_SYNC_TOPIC}/json?poll=1`, {
      signal: controller.signal,
      headers: {
        'Cache-Control': 'no-cache',
      },
    })
    clearTimeout(timeout)

    if (!res.ok) return { tunnelUrl: null, lanUrl: null }

    const text = await res.text()
    const lines = text.trim().split('\n').filter(Boolean)

    let tunnelUrl: string | null = null
    let lanUrl: string | null = null

    for (let i = lines.length - 1; i >= 0; i--) {
      try {
        const item = JSON.parse(lines[i])
        if (
          item.event === 'message' &&
          typeof item.message === 'string' &&
          item.message.trim().startsWith('https://')
        ) {
          tunnelUrl = item.message.trim().replace(/\/+$/, '')
          if (typeof item.title === 'string') {
            const lanMatch = item.title.match(/lan=(http:\/\/[0-9.]+:\d+)/)
            if (lanMatch && lanMatch[1]) {
              lanUrl = lanMatch[1]
            }
          }
          break
        }
      } catch {}
    }

    return { tunnelUrl, lanUrl }
  } catch {
    return { tunnelUrl: null, lanUrl: null }
  }
}

export async function fetchLatestCloudTunnelUrl(): Promise<string | null> {
  const { tunnelUrl } = await fetchLatestCloudEndpoints()
  return tunnelUrl
}

function uniqueUrls(list: Array<string | null | undefined>): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of list) {
    if (!raw) continue
    const clean = raw.trim().replace(/\/+$/, '')
    if (!clean || clean === 'http://10.0.2.2:3000' || seen.has(clean)) continue
    seen.add(clean)
    result.push(clean)
  }
  return result
}

async function raceForFirstLiveServer(urls: string[]): Promise<string | null> {
  if (urls.length === 0) return null

  return new Promise((resolve) => {
    let settled = false
    let remaining = urls.length

    urls.forEach((url) => {
      const timeout = isLocalUrl(url) ? 2200 : 5500
      pingKotaServer(url, timeout)
        .then((ok) => {
          if (ok && !settled) {
            settled = true
            resolve(url)
            return
          }
          remaining -= 1
          if (remaining === 0 && !settled) {
            settled = true
            resolve(null)
          }
        })
        .catch(() => {
          remaining -= 1
          if (remaining === 0 && !settled) {
            settled = true
            resolve(null)
          }
        })
    })
  })
}

/**
 * Découverte & reconnexion 100% automatique entre KOTA Mobile et KOTA Web.
 * Teste en parallèle le Wi-Fi local et le tunnel 5G/Cloud synchronisé,
 * puis bascule automatiquement sur le premier serveur réellement joignable.
 */
export async function ensureAutoConnection(force = false): Promise<ConnectionState> {
  const now = Date.now()

  if (!force && connectionState.status === 'connected' && cachedKotaUrl && now - lastVerifiedAt < 18000) {
    return connectionState
  }

  if (inFlightDiscovery) {
    return inFlightDiscovery
  }

  inFlightDiscovery = (async () => {
    if (connectionState.status !== 'connected') {
      notifyListeners({
        ...connectionState,
        status: 'connecting',
      })
    }

    // 1. Si on a déjà une URL active et qu'on ne force pas, vérifier rapidement si elle répond toujours
    if (!force && cachedKotaUrl) {
      const stillAlive = await pingKotaServer(cachedKotaUrl, isLocalUrl(cachedKotaUrl) ? 2000 : 4000)
      if (stillAlive) {
        lastVerifiedAt = Date.now()
        const state: ConnectionState = {
          status: 'connected',
          url: cachedKotaUrl,
          mode: isLocalUrl(cachedKotaUrl) ? 'wifi' : 'cloud',
          lastCheckedAt: lastVerifiedAt,
        }
        notifyListeners(state)
        return state
      }
    }

    // 2. Rassembler toutes les pistes disponibles (Cloud ntfy + Wi-Fi local + cache)
    const [cloud, savedUrl] = await Promise.all([
      fetchLatestCloudEndpoints(),
      AsyncStorage.getItem(STORAGE_KEYS.KOTA_API_URL).catch(() => null),
    ])

    const candidates = uniqueUrls([
      cloud.lanUrl,
      getExpoLanUrl(),
      `http://${SERVER_LOCAL_IP}:${SERVER_PORT}`,
      cloud.tunnelUrl,
      cachedKotaUrl,
      savedUrl,
      ACTIVE_TUNNEL_URL,
    ])

    const liveUrl = await raceForFirstLiveServer(candidates)

    if (liveUrl) {
      cachedKotaUrl = liveUrl
      lastVerifiedAt = Date.now()
      await AsyncStorage.setItem(STORAGE_KEYS.KOTA_API_URL, liveUrl).catch(() => {})
      const state: ConnectionState = {
        status: 'connected',
        url: liveUrl,
        mode: isLocalUrl(liveUrl) ? 'wifi' : 'cloud',
        lastCheckedAt: lastVerifiedAt,
      }
      notifyListeners(state)
      return state
    }

    const offlineState: ConnectionState = {
      status: 'offline',
      url: cachedKotaUrl || cloud.tunnelUrl || savedUrl || null,
      mode: null,
      lastCheckedAt: Date.now(),
    }
    notifyListeners(offlineState)
    return offlineState
  })().finally(() => {
    inFlightDiscovery = null
  })

  return inFlightDiscovery
}

/**
 * Retourne automatiquement l'URL active et vérifiée du serveur KOTA Web.
 */
export async function getKotaApiUrl(forceCheck = false): Promise<string> {
  const state = await ensureAutoConnection(forceCheck)
  if (state.url) return state.url
  return cachedKotaUrl || getAutoDetectedHost().replace(/\/+$/, '')
}

export async function setKotaApiUrl(url: string): Promise<void> {
  const clean = url.trim().replace(/\/+$/, '')
  cachedKotaUrl = clean
  await AsyncStorage.setItem(STORAGE_KEYS.KOTA_API_URL, clean)
}

export async function getGeminiApiKey(): Promise<string> {
  try {
    const saved = (await AsyncStorage.getItem(STORAGE_KEYS.GEMINI_KEY))?.trim() || ''
    // Purger automatiquement une ancienne clé révoquée mise en cache
    if (saved && saved.endsWith('mSv8')) {
      await AsyncStorage.removeItem(STORAGE_KEYS.GEMINI_KEY).catch(() => {})
      return DEFAULT_CONFIG.GEMINI_API_KEY
    }
    return saved || DEFAULT_CONFIG.GEMINI_API_KEY
  } catch {
    return DEFAULT_CONFIG.GEMINI_API_KEY
  }
}

export async function setGeminiApiKey(key: string): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.GEMINI_KEY, key)
}
