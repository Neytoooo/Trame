import { createClient, getCachedUser } from '@/utils/supabase/server'
import { computeCompanyTotals, buildRealTeamMembers } from '@/lib/teamData'
import TeamPerformanceClient from '@/components/equipe/TeamPerformanceClient'
import { getStoredUsers } from '@/lib/authorizedUsersStore'
import type { AuthorizedUser } from '@/types/users'

export const dynamic = 'force-dynamic'

export default async function EquipePage() {
    const supabase = await createClient()
    const user = await getCachedUser()

    // 1. Chargement parallèle 100% réel depuis Supabase
    const [facturesRes, devisRes, chantiersRes, clientsRes, usersRes, profilesRes] =
        await Promise.all([
            supabase
                .from('factures')
                .select(
                    'id, reference, total_ht, status, chantier_id, created_by, created_at, chantiers(clients(name))'
                )
                .order('created_at', { ascending: false }),
            supabase
                .from('devis')
                .select(
                    'id, reference, total_ht, status, chantier_id, created_by, created_at, chantiers(clients(name))'
                )
                .order('created_at', { ascending: false }),
            supabase
                .from('chantiers')
                .select('id, name, status, address_line1, created_by')
                .order('created_at', { ascending: false }),
            supabase
                .from('clients')
                .select('id, name, city, created_by')
                .order('created_at', { ascending: false }),
            supabase
                .from('authorized_users')
                .select('*')
                .order('created_at', { ascending: true }),
            supabase.from('profiles').select('id, email, first_name, last_name'),
        ])

    const allFactures = (facturesRes.data || []).map((f: any) => ({
        id: f.id,
        reference: f.reference,
        total_ht: f.total_ht,
        status: f.status,
        chantier_id: f.chantier_id,
        created_by: f.created_by,
        client_name: f.chantiers?.clients?.name || null,
    }))

    const allDevis = (devisRes.data || []).map((d: any) => ({
        id: d.id,
        reference: d.reference,
        total_ht: d.total_ht,
        status: d.status,
        chantier_id: d.chantier_id,
        created_by: d.created_by,
        client_name: d.chantiers?.clients?.name || null,
    }))

    const allChantiers = (chantiersRes.data || []).map((ch: any) => ({
        id: ch.id,
        name: ch.name,
        status: ch.status,
        city: ch.address_line1 || null,
        created_by: ch.created_by,
    }))

    const allClients = (clientsRes.data || []).map((cl: any) => ({
        id: cl.id,
        name: cl.name,
        city: cl.city,
        created_by: cl.created_by,
    }))

    let authorizedUsers: AuthorizedUser[] = []
    if (!usersRes.error && usersRes.data && usersRes.data.length > 0) {
        authorizedUsers = usersRes.data as AuthorizedUser[]
    } else {
        authorizedUsers = getStoredUsers()
    }

    const profiles = profilesRes.error ? [] : profilesRes.data || []

    // 2. Attribution réelle des données par collaborateur (aucune donnée factice)
    const enrichedMembers = buildRealTeamMembers(authorizedUsers, {
        currentUser: user
            ? {
                  id: user.id,
                  email: user.email,
                  firstName: user.user_metadata?.first_name,
                  lastName: user.user_metadata?.last_name,
              }
            : null,
        profiles,
        factures: allFactures,
        devis: allDevis,
        chantiers: allChantiers,
        clients: allClients,
    })

    const initialTotals = computeCompanyTotals(enrichedMembers)

    return (
        <TeamPerformanceClient
            initialMembers={enrichedMembers}
            initialTotals={initialTotals}
        />
    )
}
