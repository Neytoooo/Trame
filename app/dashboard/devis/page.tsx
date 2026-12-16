import { createClient } from '@/utils/supabase/server'
import { getCurrentCompanyId } from '@/lib/company'
import DevisList from '@/components/devis/DevisList'
import AiDevisButton from '@/components/devis/AiDevisButton'
import NewDevisButton from '@/components/devis/NewDevisButton'
import { getMobileDevis } from '@/lib/mobileDevisStore'

export const dynamic = 'force-dynamic'

export default async function DevisPage() {
    const supabase = await createClient()
    const companyId = await getCurrentCompanyId(supabase)
    const isUuidCompany = Boolean(companyId && companyId.length === 36)

    // 1. Récupération des devis de l'entreprise active depuis Supabase
    let dbDevis: any[] = []
    try {
        let devisQuery = supabase
            .from('devis')
            .select(`
                *,
                chantiers (
                    id,
                    name,
                    clients ( id, name )
                )
            `)
            .order('created_at', { ascending: false })
            .limit(300)

        if (isUuidCompany) {
            devisQuery = devisQuery.eq('company_id', companyId)
        }

        const { data } = await devisQuery
        if (data) dbDevis = data
    } catch (e) {
        console.warn('Erreur récupération devis Supabase:', e)
    }

    // 2. Fusion uniquement avec les devis mobiles de CETTE entreprise
    const localMobileDevis = getMobileDevis(companyId)
    const seenIds = new Set(dbDevis.map((d: any) => d.id))
    const seenRefs = new Set(dbDevis.map((d: any) => d.reference))

    const mergedDevis = [...dbDevis]
    for (const m of localMobileDevis) {
        if (!seenIds.has(m.id) && !seenRefs.has(m.reference)) {
            mergedDevis.push(m)
        }
    }
    mergedDevis.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())

    // 3. Chantiers et clients scopés à l'entreprise active
    let chantiersQuery = supabase
        .from('chantiers')
        .select('id, name, clients ( name )')
        .order('created_at', { ascending: false })

    let clientsQuery = supabase
        .from('clients')
        .select('id, name')
        .order('name')

    if (isUuidCompany) {
        chantiersQuery = chantiersQuery.eq('company_id', companyId)
        clientsQuery = clientsQuery.eq('company_id', companyId)
    }

    const [{ data: chantiers }, { data: clients }] = await Promise.all([chantiersQuery, clientsQuery])

    const formattedChantiers = (chantiers || []).map((c: any) => ({
        id: c.id,
        name: c.name,
        clientName: c.clients?.name,
    }))

    // 4. Cibler uniquement les nodes des chantiers concernés
    const chantierIds = Array.from(new Set(mergedDevis?.map((d: any) => d.chantiers?.id).filter(Boolean)))
    let linkedDevisIds: string[] = []

    if (chantierIds.length > 0) {
        const { data: nodes } = await supabase
            .from('chantier_nodes')
            .select('data')
            .in('chantier_id', chantierIds)
            .eq('action_type', 'quote')

        linkedDevisIds = nodes?.map((n: any) => n.data?.devis_id).filter(Boolean) || []
    }

    return (
        <div className="h-full flex flex-col overflow-hidden animate-in fade-in duration-300">
            <div className="shrink-0 flex flex-col gap-4 md:flex-row md:items-center md:justify-between pb-4">
                <div>
                    <h1 className="text-2xl md:text-3xl font-black text-slate-900 dark:text-white tracking-tight">Devis</h1>
                    <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 font-medium">Gérez vos propositions commerciales et chiffrages BTP.</p>
                </div>

                <div className="flex items-center gap-3">
                    <AiDevisButton />
                    <NewDevisButton
                        chantiers={formattedChantiers}
                        clients={clients || []}
                    />
                </div>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
                <DevisList initialDevis={mergedDevis} linkedDevisIds={linkedDevisIds} />
            </div>
        </div>
    )
}
