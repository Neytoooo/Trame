import { createClient, getCachedUser } from '@/utils/supabase/server'
import { createEmptyDevis } from '@/app/actions/devis'
import { getChantierExpensesAction } from '@/app/actions/chantierExpenses'
import { getChantierPvReceptionsAction } from '@/app/actions/pvReception'
import { getCompanySettings } from '@/app/actions/settings'
import { getCurrentUserRoleAction } from '@/app/actions/users'
import { getRolePermissions } from '@/lib/permissions'
import { notFound } from 'next/navigation'
import ChantierDashboard from '@/components/chantiers/ChantierDashboard'

export const dynamic = 'force-dynamic'

// Cette fonction reçoit l'ID depuis l'URL (ex: /dashboard/chantiers/123-abc)
export default async function ChantierDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const supabase = await createClient()
    const user = await getCachedUser()

    // Exécution en parallèle des requêtes du chantier + rentabilité + PV de réception
    const [
        chantierRes,
        devisRes,
        facturesRes,
        nodesRes,
        expenses,
        pvReceptions,
        companySettings,
        roleInfo,
    ] = await Promise.all([
        supabase
            .from('chantiers')
            .select('*, clients(*)')
            .eq('id', id)
            .single(),
        supabase
            .from('devis')
            .select('*')
            .eq('chantier_id', id)
            .order('created_at', { ascending: false }),
        supabase
            .from('factures')
            .select('*')
            .eq('chantier_id', id)
            .order('created_at', { ascending: false }),
        supabase
            .from('chantier_nodes')
            .select('data')
            .eq('chantier_id', id)
            .eq('action_type', 'quote'),
        getChantierExpensesAction(id),
        getChantierPvReceptionsAction(id),
        getCompanySettings().catch(() => null),
        user?.email ? getCurrentUserRoleAction(user.email) : Promise.resolve({ role: 'admin' as const }),
    ])

    const chantier = chantierRes.data
    const error = chantierRes.error
    const devisList = devisRes.data
    const facturesList = facturesRes.data
    const nodes = nodesRes.data

    const linkedDevisIds = new Set(nodes?.map((n: any) => n.data?.devis_id).filter(Boolean))

    if (error || !chantier) {
        return notFound() // Affiche une page 404 si l'ID n'existe pas
    }

    const perms = getRolePermissions(roleInfo?.role)

    return (
        <ChantierDashboard
            chantier={chantier}
            devisList={devisList || []}
            facturesList={facturesList || []}
            linkedDevisIds={linkedDevisIds}
            createEmptyDevisAction={createEmptyDevis}
            initialExpenses={expenses}
            initialPvs={pvReceptions}
            companySettings={companySettings}
            canViewMargins={perms.canViewMargins}
        />
    )
}
