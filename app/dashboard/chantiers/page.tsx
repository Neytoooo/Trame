import { createClient } from '@/utils/supabase/server'
import { getCurrentCompanyId } from '@/lib/company'
import NewChantierModal from '@/components/dashboard/NewChantierModal'
import ChantiersListClient from '@/components/chantiers/ChantiersListClient'

export const dynamic = 'force-dynamic'

export default async function ChantiersPage() {
    const supabase = await createClient()
    const companyId = await getCurrentCompanyId(supabase)
    const isUuidCompany = Boolean(companyId && companyId.length === 36)

    let chantiersQuery = supabase
        .from('chantiers')
        .select(`
            *,
            clients(name),
            chantier_nodes(status, type)
        `)
        .order('created_at', { ascending: false })
        .limit(50)

    let clientsQuery = supabase
        .from('clients')
        .select('id, name')
        .order('name')

    if (isUuidCompany) {
        chantiersQuery = chantiersQuery.eq('company_id', companyId)
        clientsQuery = clientsQuery.eq('company_id', companyId)
    }

    const [chantiersRes, clientsRes] = await Promise.all([chantiersQuery, clientsQuery])

    const chantiers = chantiersRes.data
    const clients = clientsRes.data

    return (
        <div className="h-full flex flex-col overflow-hidden animate-in fade-in duration-300">
            {/* Header (Always Fixed) */}
            <div className="shrink-0 flex flex-col gap-4 md:flex-row md:items-center justify-between pb-4">
                <div>
                    <h1 className="text-2xl md:text-3xl font-black text-slate-900 dark:text-white tracking-tight">Chantiers en cours</h1>
                    <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 font-medium">Suivez l&apos;avancement et la rentabilité de vos projets.</p>
                </div>
                <NewChantierModal clients={clients || []} />
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
                <ChantiersListClient initialChantiers={chantiers || []} />
            </div>
        </div>
    )
}
