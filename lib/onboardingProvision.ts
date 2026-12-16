import type { SupabaseClient, User } from '@supabase/supabase-js'
import { addStoredUser } from '@/lib/authorizedUsersStore'

export interface ProvisionOverride {
    companyName?: string
    firstName?: string
    lastName?: string
    siret?: string | null
    phone?: string | null
}

/**
 * Provisionne la société, le profil, l'accès admin (authorized_users) et company_settings
 * pour un utilisateur DÉJÀ AUTHENTIFIÉ (session active -> RLS OK).
 *
 * Se déclenche uniquement si l'utilisateur :
 *  - possède company_name dans ses métadonnées / override (/signup), OU
 *  - possède déjà une société dans companies (owner_id = user.id), OU
 *  - la table authorized_users est totalement vide (tout premier utilisateur après reset DB).
 */
export async function ensureWorkspaceProvisionedForAuthenticatedUser(
    supabase: SupabaseClient,
    user: User,
    override?: ProvisionOverride
): Promise<{ provisioned: boolean; companyId: string | null }> {
    const email = (user.email || '').trim().toLowerCase()
    if (!email) return { provisioned: false, companyId: null }

    // 1. Déjà présent dans authorized_users ?
    try {
        const { data: existingAuth, error: checkErr } = await supabase
            .from('authorized_users')
            .select('id, company_id')
            .ilike('email', email)
            .maybeSingle()

        if (!checkErr && existingAuth) {
            return { provisioned: false, companyId: existingAuth.company_id || null }
        }
    } catch {
        // continue
    }

    const meta = (user.user_metadata || {}) as Record<string, any>
    const metaCompanyName = override?.companyName?.trim() || String(meta.company_name || '').trim()

    // 2. Vérifier s'il possède déjà une société ou si authorized_users est vide (1er admin)
    let existingCompanyId: string | null = null
    let existingCompanyName: string | null = null
    try {
        const { data: ownComp } = await supabase
            .from('companies')
            .select('id, name')
            .eq('owner_id', user.id)
            .maybeSingle()
        if (ownComp?.id) {
            existingCompanyId = ownComp.id
            existingCompanyName = ownComp.name || null
        }
    } catch {
        // table companies optionnelle
    }

    let isWorkspaceEmpty = false
    try {
        const { count, error: countErr } = await supabase
            .from('authorized_users')
            .select('id', { count: 'exact', head: true })
        if (!countErr && (count === 0 || count === null)) {
            isWorkspaceEmpty = true
        }
    } catch {
        // fallback
    }

    if (!metaCompanyName && !existingCompanyId && !isWorkspaceEmpty) {
        return { provisioned: false, companyId: null }
    }

    const rawFull = String(meta.full_name || meta.name || '').trim()
    const fullParts = rawFull ? rawFull.split(/\s+/) : []
    const firstName =
        override?.firstName?.trim() ||
        String(meta.first_name || '').trim() ||
        fullParts[0] ||
        email.split('@')[0]
    const lastName =
        override?.lastName?.trim() ||
        String(meta.last_name || '').trim() ||
        fullParts.slice(1).join(' ') ||
        ''
    const companyName =
        metaCompanyName || existingCompanyName || `Entreprise de ${firstName}`
    const siret =
        override?.siret !== undefined
            ? override.siret
            : meta.siret
            ? String(meta.siret).trim()
            : null
    const phone =
        override?.phone !== undefined
            ? override.phone
            : meta.phone
            ? String(meta.phone).trim()
            : null

    // 3. Créer ou récupérer la société
    let companyId: string | null = existingCompanyId
    if (!companyId) {
        try {
            const trialEnds = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString()
            const compPayload: Record<string, any> = {
                name: companyName,
                owner_id: user.id,
                email,
                phone: phone || null,
                siret: siret || null,
                plan: 'trial',
                subscription_status: 'trialing',
                trial_ends_at: trialEnds,
                max_users: 5,
            }

            let { data: created, error: compErr } = await supabase
                .from('companies')
                .insert(compPayload)
                .select('id')
                .single()

            if (compErr && (compErr.code === 'PGRST204' || compErr.code === '42703')) {
                const { plan, subscription_status, trial_ends_at, max_users, ...baseComp } =
                    compPayload
                const retry = await supabase
                    .from('companies')
                    .insert(baseComp)
                    .select('id')
                    .single()
                created = retry.data
            }
            if (created?.id) companyId = created.id
        } catch {
            // non bloquant
        }
    }

    // 4. Upsert profil
    try {
        await supabase.from('profiles').upsert(
            {
                id: user.id,
                email,
                first_name: firstName,
                last_name: lastName,
                role: 'admin',
            },
            { onConflict: 'id' }
        )
    } catch {
        // non bloquant
    }

    // 5. Insérer l'utilisateur comme admin dans authorized_users (DB + fallback local)
    try {
        const auPayload: Record<string, any> = {
            email,
            first_name: firstName,
            last_name: lastName,
            phone: phone || null,
            role: 'admin',
            status: 'actif',
            last_login_at: new Date().toISOString(),
            created_by: user.id,
        }
        if (companyId) auPayload.company_id = companyId

        const { error: auErr } = await supabase
            .from('authorized_users')
            .upsert(auPayload, { onConflict: 'email' })

        if (auErr && (auErr.code === 'PGRST204' || auErr.message?.includes('company_id'))) {
            const { company_id, ...fallbackAu } = auPayload
            await supabase.from('authorized_users').upsert(fallbackAu, { onConflict: 'email' })
        }
    } catch {
        // fallback store local ci-dessous
    }

    try {
        addStoredUser({
            email,
            first_name: firstName,
            last_name: lastName,
            phone: phone || null,
            role: 'admin',
            status: 'actif',
            last_login_at: new Date().toISOString(),
            company_id: companyId,
            created_by: user.id,
        })
    } catch {
        // ignore en environnement read-only
    }

    // 6. Initialiser company_settings
    try {
        const setPayload: Record<string, any> = {
            user_id: user.id,
            name: companyName,
            siret: siret || null,
            email,
            phone: phone || null,
        }
        if (companyId) setPayload.company_id = companyId

        const { error: setErr } = await supabase
            .from('company_settings')
            .upsert(setPayload, { onConflict: 'user_id' })

        if (setErr && (setErr.code === 'PGRST204' || setErr.message?.includes('company_id'))) {
            const { company_id, ...fallbackSet } = setPayload
            await supabase
                .from('company_settings')
                .upsert(fallbackSet, { onConflict: 'user_id' })
        }
    } catch {
        // non bloquant
    }

    return { provisioned: true, companyId }
}
