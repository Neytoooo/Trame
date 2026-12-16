import { createClient as createSupabaseJsClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { createClient as createServerSupabaseClient } from '@/utils/supabase/server'
import { DEFAULT_COMPANY_ID, getCurrentCompanyId } from '@/lib/company'

export interface MobileAuthContext {
    authenticated: true
    user: User
    userId: string
    email: string
    fullName: string
    role: string
    companyId: string
    companyName: string
    supabase: SupabaseClient
}

export interface MobileAuthFailure {
    authenticated: false
    status: number
    error: string
}

export type MobileAuthResult = MobileAuthContext | MobileAuthFailure

function extractBearerToken(request: Request): string | null {
    const authHeader =
        request.headers.get('authorization') || request.headers.get('Authorization')
    if (!authHeader) return null
    const match = authHeader.match(/^Bearer\s+(.+)$/i)
    return match ? match[1].trim() : null
}

/**
 * Résout l'identité et l'entreprise (company_id) d'une requête API Mobile.
 * Accepte soit :
 *  1) Un JWT Supabase dans `Authorization: Bearer <access_token>` (KOTA Mobile)
 *  2) Une session cookie Next.js / Supabase (appels depuis KOTA Web)
 */
export async function resolveMobileAuthContext(request: Request): Promise<MobileAuthResult> {
    const bearerToken = extractBearerToken(request)
    let supabase: any = null
    let user: User | null = null

    if (bearerToken) {
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
        const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

        if (!supabaseUrl || !supabaseAnonKey) {
            return {
                authenticated: false,
                status: 500,
                error: 'Configuration Supabase manquante sur le serveur KOTA.',
            }
        }

        const tokenClient = createSupabaseJsClient(supabaseUrl, supabaseAnonKey, {
            auth: {
                persistSession: false,
                autoRefreshToken: false,
            },
            global: {
                headers: {
                    Authorization: `Bearer ${bearerToken}`,
                },
            },
        })

        const { data, error } = await tokenClient.auth.getUser(bearerToken)
        if (error || !data?.user) {
            return {
                authenticated: false,
                status: 401,
                error: 'Session expirée ou invalide. Veuillez vous reconnecter dans KOTA Mobile.',
            }
        }

        supabase = tokenClient
        user = data.user
    } else {
        // Fallback cookies navigateur (ex: appels client depuis KOTA Web)
        try {
            const serverClient = await createServerSupabaseClient()
            const { data } = await serverClient.auth.getUser()
            if (data?.user) {
                supabase = serverClient
                user = data.user
            }
        } catch {
            // Pas de cookies valides
        }
    }

    if (!user || !supabase) {
        return {
            authenticated: false,
            status: 401,
            error: 'Connexion requise. Veuillez vous connecter à votre compte KOTA.',
        }
    }

    const email = (user.email || '').trim().toLowerCase()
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

    // 1. Vérifier authorized_users (rôle, statut actif, company_id)
    if (email) {
        try {
            const { data: authRecord } = await supabase
                .from('authorized_users')
                .select('first_name, last_name, role, status, company_id')
                .ilike('email', email)
                .maybeSingle()

            if (authRecord) {
                if (authRecord.status === 'suspendu') {
                    return {
                        authenticated: false,
                        status: 403,
                        error: 'Votre accès a été suspendu par votre administrateur.',
                    }
                }
                const composedName = [authRecord.first_name, authRecord.last_name]
                    .filter(Boolean)
                    .join(' ')
                    .trim()
                if (composedName) fullName = composedName
                if (authRecord.role) role = authRecord.role
                if (authRecord.company_id) companyId = authRecord.company_id
            }
        } catch {
            // Ignorer si RLS ou colonne manquante
        }
    }

    // 2. Fallback résolution complète de l'entreprise
    if (!companyId) {
        const resolved = await getCurrentCompanyId(supabase)
        if (resolved && resolved !== DEFAULT_COMPANY_ID) {
            companyId = resolved
        } else {
            companyId = user.id
        }
    }

    // 3. Nom de l'entreprise
    let companyName = user.user_metadata?.company_name || 'Mon Entreprise'
    try {
        const { data: comp } = await supabase
            .from('companies')
            .select('name')
            .eq('id', companyId)
            .maybeSingle()
        if (comp?.name) {
            companyName = comp.name
        } else {
            const { data: settings } = await supabase
                .from('company_settings')
                .select('company_name')
                .eq('company_id', companyId)
                .maybeSingle()
            if (settings?.company_name) {
                companyName = settings.company_name
            }
        }
    } catch {
        // Garder le nom par défaut
    }

    return {
        authenticated: true,
        user,
        userId: user.id,
        email,
        fullName,
        role,
        companyId,
        companyName,
        supabase,
    }
}
