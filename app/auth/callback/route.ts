import { createServerClient } from '@supabase/ssr'
import type { EmailOtpType } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { getCurrentUserRoleAction, recordUserLoginAction } from '@/app/actions/users'
import { ensureWorkspaceProvisionedForAuthenticatedUser } from '@/lib/onboardingProvision'
import { DEFAULT_COMPANY_ID, getCurrentCompanyId } from '@/lib/company'
import { getSafeRequestOrigin } from '@/lib/requestOrigin'
import {
    completeMobileAuthHandoff,
    failMobileAuthHandoff,
} from '@/lib/mobileAuthHandoff'

export async function GET(request: Request) {
    const origin = getSafeRequestOrigin(request)
    const { searchParams } = new URL(request.url)
    const code = searchParams.get('code')
    const tokenHash = searchParams.get('token_hash')
    const type = searchParams.get('type') as EmailOtpType | null

    const cookieStore = await cookies()
    const mobileHandoff =
        searchParams.get('mobile_handoff') ||
        cookieStore.get('kota_mobile_handoff')?.value ||
        null

    const clearHandoffCookie = (response: NextResponse) => {
        if (mobileHandoff) {
            response.cookies.set('kota_mobile_handoff', '', {
                path: '/',
                maxAge: 0,
            })
        }
        return response
    }

    const redirectError = (codeKey: string, humanMessage: string) => {
        if (mobileHandoff) {
            failMobileAuthHandoff(mobileHandoff, humanMessage)
            return clearHandoffCookie(
                NextResponse.redirect(
                    `${origin}/auth/mobile-done?status=error&message=${encodeURIComponent(humanMessage)}`
                )
            )
        }
        return NextResponse.redirect(`${origin}/?error=${codeKey}`)
    }

    console.log('🔍 Callback appelé (origin sûr):', origin, mobileHandoff ? '[MOBILE]' : '[WEB]')

    if (!code && !(tokenHash && type)) {
        console.error('❌ Callback: Pas de code ni de token_hash fourni')
        return redirectError('no_code', 'Erreur de redirection OAuth. Réessayez.')
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

    if (!supabaseUrl || !supabaseKey) {
        console.error("❌ Variables d'environnement manquantes!")
        return redirectError('config_error', 'Configuration serveur manquante.')
    }

    const supabase = createServerClient(supabaseUrl, supabaseKey, {
        cookies: {
            getAll: () => cookieStore.getAll(),
            setAll: (cookiesToSet) => {
                try {
                    cookiesToSet.forEach(({ name, value, options }) =>
                        cookieStore.set(name, value, options)
                    )
                } catch {
                    console.warn('⚠️ Impossible de définir les cookies dans le callback')
                }
            },
        },
    })

    if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code)
        if (error) {
            console.error("❌ Erreur d'échange de code:", error.message)
            return redirectError('auth_failed', "Échec de l'authentification Google.")
        }
    } else if (tokenHash && type) {
        const { error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type,
        })
        if (error) {
            console.error('❌ Erreur verifyOtp:', error.message)
            return redirectError('auth_failed', "Lien de validation expiré ou invalide.")
        }
    }

    let resolvedRole = 'collaborateur'
    let resolvedFullName = 'Utilisateur KOTA'
    let resolvedCompanyId = ''
    let resolvedCompanyName = 'Mon Entreprise'

    try {
        const {
            data: { user },
        } = await supabase.auth.getUser()

        if (user?.email) {
            const email = user.email.trim().toLowerCase()

            // Auto-provisionner si nouveau dirigeant (/signup), propriétaire de société ou base vierge
            await ensureWorkspaceProvisionedForAuthenticatedUser(supabase, user)

            const roleInfo = await getCurrentUserRoleAction(email)
            if (!roleInfo.isAuthorized) {
                console.warn(
                    `⛔ Accès refusé pour ${user.email} : non enregistré dans la liste autorisée.`
                )
                await supabase.auth.signOut()
                return redirectError(
                    'unauthorized_email',
                    "Votre adresse Google n'est pas autorisée sur un espace entreprise KOTA. Créez votre entreprise ou demandez une invitation à votre administrateur."
                )
            }

            await recordUserLoginAction(email)

            if (mobileHandoff) {
                resolvedRole = roleInfo.role || 'collaborateur'
                resolvedFullName =
                    [user.user_metadata?.first_name, user.user_metadata?.last_name]
                        .filter(Boolean)
                        .join(' ')
                        .trim() ||
                    user.user_metadata?.full_name ||
                    email.split('@')[0] ||
                    'Utilisateur KOTA'

                try {
                    const { data: authRecord } = await supabase
                        .from('authorized_users')
                        .select('first_name, last_name, role, company_id')
                        .ilike('email', email)
                        .maybeSingle()
                    if (authRecord) {
                        const composed = [authRecord.first_name, authRecord.last_name]
                            .filter(Boolean)
                            .join(' ')
                            .trim()
                        if (composed) resolvedFullName = composed
                        if (authRecord.role) resolvedRole = authRecord.role
                        if (authRecord.company_id) resolvedCompanyId = authRecord.company_id
                    }
                } catch {}

                if (!resolvedCompanyId) {
                    const cId = await getCurrentCompanyId(supabase)
                    resolvedCompanyId =
                        cId && cId !== DEFAULT_COMPANY_ID ? cId : user.id
                }

                try {
                    const { data: comp } = await supabase
                        .from('companies')
                        .select('name')
                        .eq('id', resolvedCompanyId)
                        .maybeSingle()
                    if (comp?.name) {
                        resolvedCompanyName = comp.name
                    } else if (user.user_metadata?.company_name) {
                        resolvedCompanyName = user.user_metadata.company_name
                    }
                } catch {}

                const {
                    data: { session },
                } = await supabase.auth.getSession()

                if (!session?.access_token || !session?.refresh_token) {
                    return redirectError(
                        'auth_failed',
                        'Session Google introuvable après validation.'
                    )
                }

                completeMobileAuthHandoff(mobileHandoff, {
                    accessToken: session.access_token,
                    refreshToken: session.refresh_token,
                    user: {
                        id: user.id,
                        email,
                        fullName: resolvedFullName,
                        role: resolvedRole,
                        companyId: resolvedCompanyId,
                        companyName: resolvedCompanyName,
                    },
                })

                return clearHandoffCookie(
                    NextResponse.redirect(
                        `${origin}/auth/mobile-done?status=ok&company=${encodeURIComponent(resolvedCompanyName)}`
                    )
                )
            }
        }
    } catch (e) {
        console.error('Erreur vérification whitelist dans callback:', e)
    }

    console.log('✅ Auth & Whitelist validées, redirection vers', `${origin}/dashboard`)
    return clearHandoffCookie(NextResponse.redirect(`${origin}/dashboard`))
}
