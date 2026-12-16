import type { AuthorizedUser, UserRole } from '@/types/users'
import { USER_ROLES_CONFIG } from '@/types/users'

export interface TeamMember {
    id: string
    nom: string
    prenom: string
    role: string
    email: string
    telephone: string
    initials: string
    accentColor: 'indigo' | 'emerald' | 'amber' | 'sky' | 'rose' | 'violet'
    statut: 'Actif' | 'En chantier' | 'En déplacement' | 'Congés'
    manager_id?: string | null

    // 1. Argent rapporté (factures payées)
    caEncaisse: number

    // 2. Argent en attente (devis en attente)
    devisEnAttente: number

    // 3. Stats devis & factures
    nbDevis: number
    nbFactures: number
    tauxConversion: number // en %
    panierMoyen: number

    // 4. Chantiers & Clients gérés
    nbChantiers: number
    nbClients: number

    // Données détaillées
    chantiersList: Array<{
        id: string
        nom: string
        ville?: string
        statut: string
        montant: number
    }>
    clientsList: Array<{ id: string; nom: string; ville?: string }>
    derniersDevis: Array<{
        ref: string
        client: string
        montant: number
        statut: string
    }>
    dernieresFactures: Array<{
        ref: string
        client: string
        montant: number
        statut: string
    }>
}

export interface CompanyTotals {
    totalCaEncaisse: number
    totalDevisEnAttente: number
    totalDevis: number
    totalFactures: number
    totalChantiers: number
    totalClients: number
    tauxConversionGlobal: number
    panierMoyenGlobal: number
    nombreCollaborateurs: number
}

// Conservé vide pour compatibilité descendante (plus aucune donnée factice injectée)
export const INITIAL_TEAM_MEMBERS: TeamMember[] = []

export function computeCompanyTotals(members: TeamMember[]): CompanyTotals {
    const totalCaEncaisse = members.reduce((sum, m) => sum + (m.caEncaisse || 0), 0)
    const totalDevisEnAttente = members.reduce(
        (sum, m) => sum + (m.devisEnAttente || 0),
        0
    )
    const totalDevis = members.reduce((sum, m) => sum + (m.nbDevis || 0), 0)
    const totalFactures = members.reduce((sum, m) => sum + (m.nbFactures || 0), 0)
    const totalChantiers = members.reduce((sum, m) => sum + (m.nbChantiers || 0), 0)
    const totalClients = members.reduce((sum, m) => sum + (m.nbClients || 0), 0)

    const tauxConversionGlobal =
        totalDevis > 0 ? Math.round((totalFactures / totalDevis) * 100) : 0
    const panierMoyenGlobal =
        totalFactures > 0 ? Math.round(totalCaEncaisse / totalFactures) : 0

    return {
        totalCaEncaisse,
        totalDevisEnAttente,
        totalDevis,
        totalFactures,
        totalChantiers,
        totalClients,
        tauxConversionGlobal,
        panierMoyenGlobal,
        nombreCollaborateurs: members.length,
    }
}

export interface RealTeamDbInput {
    currentUser: {
        id?: string
        email?: string | null
        firstName?: string
        lastName?: string
    } | null
    profiles: Array<{
        id: string
        email?: string | null
        first_name?: string | null
        last_name?: string | null
    }>
    factures: Array<{
        id: string
        reference?: string | null
        total_ht?: number | null
        status?: string | null
        chantier_id?: string | null
        created_by?: string | null
        client_name?: string | null
    }>
    devis: Array<{
        id: string
        reference?: string | null
        total_ht?: number | null
        status?: string | null
        chantier_id?: string | null
        created_by?: string | null
        client_name?: string | null
    }>
    chantiers: Array<{
        id: string
        name?: string | null
        status?: string | null
        city?: string | null
        created_by?: string | null
    }>
    clients: Array<{
        id: string
        name?: string | null
        city?: string | null
        created_by?: string | null
    }>
}

const ROLE_COLORS: Record<
    UserRole,
    'indigo' | 'emerald' | 'amber' | 'sky' | 'rose' | 'violet'
> = {
    admin: 'indigo',
    conducteur_travaux: 'emerald',
    chef_chantier: 'amber',
    charge_affaires: 'sky',
    metreur: 'violet',
    comptabilite: 'rose',
}

/**
 * Construit la liste 100% réelle des collaborateurs et attribue les vraies données
 * (devis, factures, chantiers, clients) par `created_by` avec rattachement des
 * enregistrements historiques non assignés au responsable principal.
 */
export function buildRealTeamMembers(
    authorizedUsers: AuthorizedUser[],
    input: RealTeamDbInput
): TeamMember[] {
    const baseUsers: AuthorizedUser[] =
        authorizedUsers && authorizedUsers.length > 0
            ? authorizedUsers
            : input.currentUser?.email
            ? [
                  {
                      id: input.currentUser.id || 'current-user',
                      email: input.currentUser.email,
                      first_name:
                          input.currentUser.firstName ||
                          input.currentUser.email.split('@')[0],
                      last_name: input.currentUser.lastName || '',
                      role: 'admin',
                      status: 'actif',
                      created_at: new Date().toISOString(),
                      invited_at: new Date().toISOString(),
                      updated_at: new Date().toISOString(),
                      manager_id: null,
                  },
              ]
            : []

    if (baseUsers.length === 0) return []

    // Index email -> profile.id
    const emailToProfileId = new Map<string, string>()
    for (const p of input.profiles) {
        if (p.email) {
            emailToProfileId.set(p.email.trim().toLowerCase(), p.id)
        }
    }
    if (input.currentUser?.email && input.currentUser?.id) {
        emailToProfileId.set(
            input.currentUser.email.trim().toLowerCase(),
            input.currentUser.id
        )
    }

    // Associer chaque collaborateur à son profileId Supabase éventuel
    const resolved = baseUsers.map((u) => {
        const emailNorm = (u.email || '').trim().toLowerCase()
        const profileId = emailToProfileId.get(emailNorm) || null
        return { user: u, profileId, emailNorm }
    })

    // Déterminer le collaborateur principal pour les lignes historiques sans created_by
    const currentEmailNorm = (input.currentUser?.email || '').trim().toLowerCase()
    const primaryIndex = Math.max(
        0,
        resolved.findIndex(
            (r) =>
                (currentEmailNorm && r.emailNorm === currentEmailNorm) ||
                r.user.role === 'admin'
        )
    )

    const profileIdToIndex = new Map<string, number>()
    resolved.forEach((r, idx) => {
        if (r.profileId) profileIdToIndex.set(r.profileId, idx)
        profileIdToIndex.set(r.user.id, idx)
    })

    const resolveOwnerIndex = (createdBy?: string | null): number => {
        if (createdBy && profileIdToIndex.has(createdBy)) {
            return profileIdToIndex.get(createdBy)!
        }
        return primaryIndex
    }

    // Préparer les seaux réels par collaborateur
    const buckets = resolved.map(() => ({
        factures: [] as RealTeamDbInput['factures'],
        devis: [] as RealTeamDbInput['devis'],
        chantiers: [] as RealTeamDbInput['chantiers'],
        clients: [] as RealTeamDbInput['clients'],
    }))

    for (const f of input.factures) {
        buckets[resolveOwnerIndex(f.created_by)].factures.push(f)
    }
    for (const d of input.devis) {
        buckets[resolveOwnerIndex(d.created_by)].devis.push(d)
    }
    for (const ch of input.chantiers) {
        buckets[resolveOwnerIndex(ch.created_by)].chantiers.push(ch)
    }
    for (const cl of input.clients) {
        buckets[resolveOwnerIndex(cl.created_by)].clients.push(cl)
    }

    // Montant réel par chantier (somme des devis rattachés)
    const chantierAmountMap = new Map<string, number>()
    for (const d of input.devis) {
        if (d.chantier_id) {
            chantierAmountMap.set(
                d.chantier_id,
                (chantierAmountMap.get(d.chantier_id) || 0) + (Number(d.total_ht) || 0)
            )
        }
    }

    return resolved.map(({ user: u }, idx) => {
        const b = buckets[idx]
        const prenom = u.first_name || u.email.split('@')[0] || 'Collaborateur'
        const nom = u.last_name || ''
        const initials = `${prenom[0] || 'U'}${nom[0] || ''}`.toUpperCase()
        const roleLabel = USER_ROLES_CONFIG[u.role]?.label || u.role
        const accent = ROLE_COLORS[u.role] || 'indigo'
        const statut: TeamMember['statut'] =
            u.status === 'suspendu' ? 'Congés' : 'Actif'

        const paidFactures = b.factures.filter((f) => f.status === 'payee')
        const caEncaisse = paidFactures.reduce(
            (sum, f) => sum + (Number(f.total_ht) || 0),
            0
        )

        const pendingDevis = b.devis.filter(
            (d) => d.status === 'en_attente' || d.status === 'en_attente_approbation'
        )
        const devisEnAttente = pendingDevis.reduce(
            (sum, d) => sum + (Number(d.total_ht) || 0),
            0
        )

        const nbDevis = b.devis.length
        const nbFactures = b.factures.length
        const signedDevisCount = b.devis.filter(
            (d) =>
                d.status === 'signe' ||
                d.status === 'valide' ||
                d.status === 'accepte' ||
                d.status === 'facture'
        ).length
        const tauxConversion =
            nbDevis > 0
                ? Math.round(
                      (Math.max(signedDevisCount, nbFactures) / nbDevis) * 100
                  )
                : 0
        const panierMoyen =
            paidFactures.length > 0
                ? Math.round(caEncaisse / paidFactures.length)
                : 0

        return {
            id: u.id,
            nom,
            prenom,
            role: roleLabel,
            email: u.email,
            telephone: u.phone || '',
            initials,
            accentColor: accent,
            statut,
            manager_id: u.manager_id || null,
            caEncaisse,
            devisEnAttente,
            nbDevis,
            nbFactures,
            tauxConversion: Math.min(100, tauxConversion),
            panierMoyen,
            nbChantiers: b.chantiers.length,
            nbClients: b.clients.length,
            chantiersList: b.chantiers.slice(0, 6).map((ch) => ({
                id: ch.id,
                nom: ch.name || 'Chantier',
                ville: ch.city || undefined,
                statut: ch.status || 'en_cours',
                montant: chantierAmountMap.get(ch.id) || 0,
            })),
            clientsList: b.clients.slice(0, 6).map((cl) => ({
                id: cl.id,
                nom: cl.name || 'Client',
                ville: cl.city || undefined,
            })),
            derniersDevis: b.devis.slice(0, 5).map((d) => ({
                ref: d.reference || 'Devis',
                client: d.client_name || 'Client',
                montant: Number(d.total_ht) || 0,
                statut: d.status || 'brouillon',
            })),
            dernieresFactures: b.factures.slice(0, 5).map((f) => ({
                ref: f.reference || 'Facture',
                client: f.client_name || 'Client',
                montant: Number(f.total_ht) || 0,
                statut: f.status || 'en_attente',
            })),
        }
    })
}
