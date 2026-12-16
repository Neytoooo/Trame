import { createClient } from '@/utils/supabase/server'
import { getCurrentCompanyId } from '@/lib/company'
import ClientPageClient from './ClientPageClient'

export const dynamic = 'force-dynamic'

export default async function ClientsPage() {
    const supabase = await createClient()
    const companyId = await getCurrentCompanyId(supabase)
    const isUuidCompany = Boolean(companyId && companyId.length === 36)

    // 1. Récupérer les clients de l'entreprise active
    let query = supabase
        .from('clients')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50)

    if (isUuidCompany) {
        query = query.eq('company_id', companyId)
    }

    const { data: clients } = await query

    return (
        <div className="h-full flex flex-col overflow-hidden animate-in fade-in duration-300">
            {/* Header (Always Fixed) */}
            <div className="shrink-0 flex flex-col gap-4 md:flex-row md:items-center md:justify-between pb-4">
                <div>
                    <h1 className="text-2xl md:text-3xl font-black text-slate-900 dark:text-white tracking-tight">Clients</h1>
                    <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 font-medium">Gérez votre base de contacts et maîtres d&apos;ouvrage.</p>
                </div>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
                <ClientPageClient initialClients={clients || []} />
            </div>
        </div>
    )
}
