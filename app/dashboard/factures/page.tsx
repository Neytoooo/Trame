import { createClient, getCachedUser } from '@/utils/supabase/server'
import { redirect } from 'next/navigation'
import { getCurrentUserRoleAction } from '@/app/actions/users'
import { getRolePermissions } from '@/lib/permissions'
import { getCurrentCompanyId } from '@/lib/company'
import FactureList from '@/components/factures/FactureList'

export const dynamic = 'force-dynamic'

export default async function FacturesPage() {
    const currentUser = await getCachedUser()
    if (!currentUser?.email) redirect('/')
    const roleInfo = await getCurrentUserRoleAction(currentUser.email)
    if (!getRolePermissions(roleInfo.role).canAccessFactures) {
        redirect('/dashboard')
    }

    const supabase = await createClient()
    const companyId = await getCurrentCompanyId(supabase)
    const isUuidCompany = Boolean(companyId && companyId.length === 36)

    let facturesQuery = supabase
        .from('factures')
        .select(`
            *,
            factures_items (*),
            chantiers (
                id,
                name,
                clients ( id, name, address_line1, city, zip_code, email, billing_email )
            )
        `)
        .order('date_emission', { ascending: false })
        .limit(300)

    let settingsQuery = supabase
        .from('company_settings')
        .select('*')
        .limit(1)

    if (isUuidCompany) {
        facturesQuery = facturesQuery.eq('company_id', companyId)
        settingsQuery = settingsQuery.eq('company_id', companyId)
    }

    const [facturesRes, settingsRes] = await Promise.all([
        facturesQuery,
        settingsQuery.maybeSingle(),
    ])

    const factures = facturesRes.data
    const error = facturesRes.error
    const companySettings = settingsRes.data

    if (error && error.code === '42P01') {
        return (
            <div className="p-8 text-center">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-4">Module Facturation</h1>
                <p className="text-slate-500 dark:text-gray-400 mb-6">La table des factures n&apos;a pas encore été créée.</p>
                <div className="p-4 bg-orange-500/10 border border-orange-500/20 rounded-xl text-orange-600 inline-block text-left text-sm font-mono">
                    <p>Veuillez exécuter le script SQL fourni pour activer ce module.</p>
                </div>
            </div>
        )
    }

    return (
        <div className="h-full flex flex-col overflow-hidden animate-in fade-in duration-300">
            <div className="shrink-0 flex flex-col gap-4 md:flex-row md:items-center md:justify-between pb-4">
                <div>
                    <h1 className="text-2xl md:text-3xl font-black text-slate-900 dark:text-white tracking-tight">Factures</h1>
                    <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 font-medium">Suivi des règlements, acomptes et situations de travaux.</p>
                </div>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
                <FactureList initialFactures={factures || []} companySettings={companySettings} />
            </div>
        </div>
    )
}
