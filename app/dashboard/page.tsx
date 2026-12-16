import { createClient, getCachedUser } from '@/utils/supabase/server'
import {
    Plus,
    FileText,
    FileCheck,
    Calendar,
    ChevronRight,
    TrendingUp,
    Users,
    Package,
} from 'lucide-react'
import Link from 'next/link'
import PillButton from '@/components/ui/PillButton'
import ActiveAutomations from '@/components/dashboard/ActiveAutomations'
import { formatDateKey, getMondayOfWeek } from '@/types/planning'
import { getCurrentUserRoleAction } from '@/app/actions/users'
import { getRolePermissions } from '@/lib/permissions'
import { getCurrentCompanyId } from '@/lib/company'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
    const supabase = await createClient()

    // 1. Utilisateur connecté réel & permissions RBAC (aucun email en dur)
    const user = await getCachedUser()
    const [roleInfo, companyId] = await Promise.all([
        getCurrentUserRoleAction(user?.email),
        getCurrentCompanyId(supabase),
    ])
    const perms = getRolePermissions(roleInfo.role)
    const canViewFinancials = perms.canViewCompanyFinancials
    let displayName =
        roleInfo.displayName?.split(' ')[0] ||
        user?.user_metadata?.first_name ||
        user?.user_metadata?.full_name?.split(' ')[0] ||
        user?.email?.split('@')[0] ||
        'Collaborateur'

    if (user?.email) {
        try {
            const { data: authUser } = await supabase
                .from('authorized_users')
                .select('first_name')
                .ilike('email', user.email)
                .maybeSingle()
            if (authUser?.first_name) {
                displayName = authUser.first_name
            }
        } catch {
            // fallback metadata / email
        }
    }

    // 2. Plages de dates (mois en cours, mois précédent, semaine en cours)
    const now = new Date()
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59)
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59)

    const monday = getMondayOfWeek(now)
    const sunday = new Date(monday)
    sunday.setDate(sunday.getDate() + 6)
    const weekStartKey = formatDateKey(monday)
    const weekEndKey = formatDateKey(sunday)

    // 3. Requêtes Supabase 100% réelles isolées par company_id
    const isUuidCompany = Boolean(companyId && companyId.length === 36)

    let facturesQ = supabase
        .from('factures')
        .select(
            'id, reference, total_ht, status, type, situation_index, date_emission, date_echeance, created_at, chantiers(name, clients(name))'
        )
        .order('created_at', { ascending: false })
    let devisQ = supabase
        .from('devis')
        .select(
            'id, reference, name, total_ht, status, created_at, chantiers(name, clients(name))'
        )
        .order('created_at', { ascending: false })
    let chantiersQ = supabase.from('chantiers').select('id, name, status')
    let clientsQ = supabase.from('clients').select('id', { count: 'exact', head: true })
    let articlesQ = supabase.from('articles').select('id, stock_quantity, min_stock')
    let planningQ = supabase
        .from('planning_interventions')
        .select('id, title, chantier_name, date, status, color')
        .gte('date', weekStartKey)
        .lte('date', weekEndKey)
        .order('date', { ascending: true })

    if (isUuidCompany) {
        facturesQ = facturesQ.eq('company_id', companyId)
        devisQ = devisQ.eq('company_id', companyId)
        chantiersQ = chantiersQ.eq('company_id', companyId)
        clientsQ = clientsQ.eq('company_id', companyId)
        articlesQ = articlesQ.eq('company_id', companyId)
        planningQ = planningQ.eq('company_id', companyId)
    }

    const [
        facturesRes,
        devisRes,
        chantiersRes,
        clientsRes,
        articlesRes,
        planningRes,
    ] = await Promise.all([facturesQ, devisQ, chantiersQ, clientsQ, articlesQ, planningQ])

    const formatCurrency = (amount: number) =>
        new Intl.NumberFormat('fr-FR', {
            style: 'currency',
            currency: 'EUR',
            maximumFractionDigits: 2,
        }).format(amount || 0)

    const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n))

    // --- CHANTIER METRICS ---
    const allChantiers = chantiersRes.data || []
    const ongoingCount = allChantiers.filter((c) => c.status === 'en_cours').length
    const etudeCount = allChantiers.filter((c) => c.status === 'etude').length
    const termineCount = allChantiers.filter((c) => c.status === 'termine').length
    const totalChantiers = allChantiers.length
    const chantierPreviewNames =
        allChantiers
            .map((c) => c.name)
            .filter(Boolean)
            .slice(0, 3)
            .join(', ') || 'Aucun chantier enregistré'

    // --- FACTURES & TRÉSORERIE METRICS ---
    const allFactures = facturesRes.data || []
    const paidFactures = allFactures.filter((f) => f.status === 'payee')

    const inRange = (dStr: string | null | undefined, start: Date, end: Date) => {
        if (!dStr) return false
        const t = new Date(dStr).getTime()
        return t >= start.getTime() && t <= end.getTime()
    }

    const revenueCurrent = paidFactures
        .filter((f) => inRange(f.date_emission || f.created_at, startOfMonth, endOfMonth))
        .reduce((acc, f) => acc + (Number(f.total_ht) || 0), 0)

    const revenueLast = paidFactures
        .filter((f) =>
            inRange(f.date_emission || f.created_at, startOfLastMonth, endOfLastMonth)
        )
        .reduce((acc, f) => acc + (Number(f.total_ht) || 0), 0)

    let trendLabel = 'Ce mois'
    if (revenueLast > 0) {
        const pct = Math.round(((revenueCurrent - revenueLast) / revenueLast) * 100)
        trendLabel = `${pct >= 0 ? '+' : ''}${pct}% vs m-1`
    } else if (revenueCurrent > 0) {
        trendLabel = 'En hausse'
    }

    const unpaidFactures = allFactures.filter((f) => f.status !== 'payee')
    const unpaidAmount = unpaidFactures.reduce(
        (acc, f) => acc + (Number(f.total_ht) || 0),
        0
    )
    const topUnpaidFactures = unpaidFactures.slice(0, 2)
    const latestPaidFacture = paidFactures[0]

    // --- DEVIS & PORTEFEUILLE COMMERCIAL ---
    const allDevis = devisRes.data || []
    const pendingQuotesList = allDevis.filter(
        (d) => d.status === 'en_attente' || d.status === 'en_attente_approbation'
    )
    const signedQuotesList = allDevis.filter(
        (d) =>
            d.status === 'signe' ||
            d.status === 'valide' ||
            d.status === 'accepte' ||
            d.status === 'facture'
    )

    const pendingQuotesCount = pendingQuotesList.length
    const pendingQuotesAmount = pendingQuotesList.reduce(
        (acc, d) => acc + (Number(d.total_ht) || 0),
        0
    )
    const totalMarcheVote = signedQuotesList.reduce(
        (acc, d) => acc + (Number(d.total_ht) || 0),
        0
    )
    const sentOrFinalDevisCount = allDevis.filter((d) => d.status !== 'brouillon').length
    const conversionRate =
        sentOrFinalDevisCount > 0
            ? Math.round((signedQuotesList.length / sentOrFinalDevisCount) * 100)
            : 0

    const topPendingQuotes = [...pendingQuotesList]
        .sort((a, b) => (Number(b.total_ht) || 0) - (Number(a.total_ht) || 0))
        .slice(0, 3)

    // --- PLANNING SEMAINE (Réel) ---
    const weekInterventions = planningRes.error ? [] : planningRes.data || []
    const weekInterventionsPreview = weekInterventions.slice(0, 3)

    // --- CLIENTS & BIBLIOTHÈQUE (Réel) ---
    const clientsCount = clientsRes.count ?? 0
    const allArticles = articlesRes.data || []
    const articlesCount = allArticles.length
    const lowStockCount = allArticles.filter(
        (a: any) =>
            typeof a.stock_quantity === 'number' &&
            typeof a.min_stock === 'number' &&
            a.min_stock > 0 &&
            a.stock_quantity <= a.min_stock
    ).length

    const draftQuotesCount = allDevis.filter((d) => (d.status || 'brouillon') === 'brouillon').length

    // --- ACTIVITÉ RÉCENTE (Réelle & filtrée par rôle RBAC) ---
    const activities = [
        ...(perms.canAccessDevis
            ? allDevis.slice(0, 5).map((d) => ({
                  type: 'devis' as const,
                  id: d.id,
                  href: `/dashboard/devis/${d.id}/edit`,
                  reference: d.reference || d.name || 'Devis',
                  clientName:
                      (d.chantiers as any)?.clients?.name ||
                      (d.chantiers as any)?.name ||
                      'Client non assigné',
                  amount: Number(d.total_ht) || 0,
                  status: d.status || 'brouillon',
                  date: new Date(d.created_at || Date.now()),
              }))
            : []),
        ...(perms.canAccessFactures
            ? allFactures.slice(0, 5).map((f) => ({
                  type: 'facture' as const,
                  id: f.id,
                  href: `/dashboard/factures/${f.id}/edit`,
                  reference: f.reference || 'Facture',
                  clientName:
                      (f.chantiers as any)?.clients?.name ||
                      (f.chantiers as any)?.name ||
                      'Client non assigné',
                  amount: Number(f.total_ht) || 0,
                  status: f.status || 'en_attente',
                  date: new Date(f.created_at || Date.now()),
              }))
            : []),
    ]
        .sort((a, b) => b.date.getTime() - a.date.getTime())
        .slice(0, 5)

    return (
        <div className="h-full flex flex-col overflow-hidden animate-in fade-in duration-300">
            {/* HERO HEADER */}
            <div className="shrink-0 flex flex-col md:flex-row md:items-end justify-between gap-4 pt-1 pb-4">
                <div>
                    <p className="text-slate-500 dark:text-slate-400 font-medium text-xs md:text-sm tracking-wide">
                        Bonjour, {displayName} !
                    </p>
                    <h1 className="mt-0.5 text-2xl md:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
                        Tableau de Bord
                    </h1>
                </div>

                <div className="flex items-center gap-3">
                    <PillButton
                        href="/dashboard/planning"
                        variant="secondary"
                        icon={
                            <Calendar
                                size={14}
                                className="text-indigo-600 dark:text-indigo-400"
                            />
                        }
                    >
                        Planning Hebdo
                    </PillButton>
                    <PillButton
                        href="/dashboard/chantiers"
                        variant="primary"
                        icon={<Plus size={14} />}
                    >
                        Nouveau Projet
                    </PillButton>
                </div>
            </div>

            {/* DASHBOARD CONTENT */}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-6 pb-6 pr-0.5">
                {/* TOP ROW BENTO GRID */}
                <div className={`grid grid-cols-1 ${canViewFinancials ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-6`}>
                    {/* CARD 1: Chantiers Actifs */}
                    <div className="relative overflow-hidden bg-white/95 dark:bg-[#131B2A] backdrop-blur-md rounded-[28px] p-6 shadow-[0_12px_35px_rgba(0,0,0,0.03)] dark:shadow-none border border-slate-200/70 dark:border-slate-800 hover:shadow-lg transition-all">
                        <div className="flex items-center justify-between mb-4">
                            <span className="text-xs font-bold text-slate-400 dark:text-slate-500 tracking-wider uppercase">
                                Chantiers Actifs
                            </span>
                            <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-full border border-emerald-100 dark:border-emerald-900/50">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                Production
                            </span>
                        </div>

                        <div className="flex items-end justify-between mt-2">
                            <div>
                                <span className="text-5xl font-black text-slate-900 dark:text-white tracking-tight tabular-nums">
                                    {pad2(totalChantiers)}
                                </span>
                                <p className="text-xs text-slate-400 dark:text-slate-500 font-medium mt-1">
                                    {totalChantiers > 1 ? 'Chantiers suivis' : 'Chantier suivi'}
                                </p>
                            </div>

                            <div className="text-right space-y-1 text-xs">
                                <div className="flex items-center justify-end gap-1.5 text-slate-600 dark:text-slate-300">
                                    <span className="text-xs text-slate-400 dark:text-slate-500">
                                        En cours
                                    </span>
                                    <span className="font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-[#0E1524] border border-transparent dark:border-slate-800 px-2 py-0.5 rounded-md tabular-nums">
                                        {pad2(ongoingCount)}
                                    </span>
                                </div>
                                <div className="flex items-center justify-end gap-1.5 text-slate-600 dark:text-slate-300">
                                    <span className="text-xs text-slate-400 dark:text-slate-500">
                                        En étude
                                    </span>
                                    <span className="font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-[#0E1524] border border-transparent dark:border-slate-800 px-2 py-0.5 rounded-md tabular-nums">
                                        {pad2(etudeCount)}
                                    </span>
                                </div>
                                <div className="flex items-center justify-end gap-1.5 text-slate-600 dark:text-slate-300">
                                    <span className="text-xs text-slate-400 dark:text-slate-500">
                                        Terminés
                                    </span>
                                    <span className="font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-[#0E1524] border border-transparent dark:border-slate-800 px-2 py-0.5 rounded-md tabular-nums">
                                        {pad2(termineCount)}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs">
                            <span className="text-slate-400 dark:text-slate-500 truncate max-w-[200px]">
                                {chantierPreviewNames}
                            </span>
                            <Link
                                href="/dashboard/chantiers"
                                className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline flex items-center gap-0.5 shrink-0"
                            >
                                Voir chantiers <ChevronRight size={13} />
                            </Link>
                        </div>
                    </div>

                    {/* CARD 2: Production & Trésorerie (Masqué pour les rôles terrain) */}
                    {canViewFinancials && (
                    <div className="relative overflow-hidden bg-white/95 dark:bg-[#131B2A] backdrop-blur-md rounded-[28px] p-6 shadow-[0_12px_35px_rgba(0,0,0,0.03)] dark:shadow-none border border-slate-200/70 dark:border-slate-800 hover:shadow-lg transition-all flex flex-col justify-between">
                        <div>
                            <div className="flex items-center justify-between mb-4">
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-500 tracking-wider uppercase">
                                    Production & Trésorerie
                                </span>
                                <span className="flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-0.5 rounded-full border border-indigo-100 dark:border-indigo-900/50">
                                    <TrendingUp size={12} />
                                    {trendLabel}
                                </span>
                            </div>

                            <div className="grid grid-cols-2 items-center gap-4 mt-2">
                                <div>
                                    <p className="text-2xl font-black text-slate-900 dark:text-white tracking-tight tabular-nums">
                                        {formatCurrency(revenueCurrent)}
                                    </p>
                                    <p className="text-xs text-slate-400 dark:text-slate-500 font-medium mt-0.5">
                                        Encaissé ce mois (HT)
                                    </p>
                                </div>

                                <div className="text-right">
                                    <p className="text-2xl font-black text-slate-900 dark:text-white tracking-tight tabular-nums">
                                        {formatCurrency(totalMarcheVote)}
                                    </p>
                                    <p className="text-xs text-slate-400 dark:text-slate-500 font-medium mt-0.5">
                                        Devis signés (HT)
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs">
                            <span className="text-slate-400 dark:text-slate-500 truncate max-w-[200px]">
                                {latestPaidFacture
                                    ? `Dernier règlement : ${latestPaidFacture.reference}`
                                    : `${paidFactures.length} facture(s) encaissée(s)`}
                            </span>
                            <Link
                                href="/dashboard/factures"
                                className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline flex items-center gap-0.5 shrink-0"
                            >
                                Voir factures <ChevronRight size={13} />
                            </Link>
                        </div>
                    </div>
                    )}

                    {/* CARD 3: Portefeuille Devis (Masqué pour les rôles terrain) */}
                    {canViewFinancials && (
                    <div className="relative overflow-hidden bg-white/95 dark:bg-[#131B2A] backdrop-blur-md rounded-[28px] p-6 shadow-[0_12px_35px_rgba(0,0,0,0.03)] dark:shadow-none border border-slate-200/70 dark:border-slate-800 hover:shadow-lg transition-all flex flex-col justify-between">
                        <div>
                            <div className="flex items-center justify-between mb-4">
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-500 tracking-wider uppercase">
                                    Portefeuille Devis
                                </span>
                                <span className="flex items-center gap-1 text-xs font-semibold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 px-2.5 py-0.5 rounded-full border border-purple-100 dark:border-purple-900/50">
                                    {allDevis.length} au total
                                </span>
                            </div>

                            <div className="flex items-end justify-between mt-2 gap-3">
                                <div>
                                    <span className="text-3xl font-black text-slate-900 dark:text-white tracking-tight tabular-nums">
                                        {formatCurrency(pendingQuotesAmount)}
                                    </span>
                                    <p className="text-xs text-slate-400 dark:text-slate-500 font-medium mt-1">
                                        {pendingQuotesCount}{' '}
                                        {pendingQuotesCount > 1
                                            ? 'devis en attente'
                                            : 'devis en attente'}
                                    </p>
                                </div>

                                <div className="text-right space-y-1 text-xs min-w-0">
                                    {topPendingQuotes.length > 0 ? (
                                        topPendingQuotes.map((q) => (
                                            <Link
                                                key={q.id}
                                                href={`/dashboard/devis/${q.id}/edit`}
                                                className="block text-xs text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 font-medium truncate max-w-[165px]"
                                            >
                                                {(q.chantiers as any)?.clients?.name ||
                                                    q.reference ||
                                                    'Devis'}{' '}
                                                :{' '}
                                                <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                                                    {formatCurrency(Number(q.total_ht) || 0)}
                                                </span>
                                            </Link>
                                        ))
                                    ) : (
                                        <span className="text-xs text-slate-400 dark:text-slate-500">
                                            Aucun devis en attente
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs">
                            <span className="text-slate-400 dark:text-slate-500">
                                Taux de signature : {conversionRate}%
                            </span>
                            <Link
                                href="/dashboard/devis"
                                className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline flex items-center gap-0.5"
                            >
                                Voir devis <ChevronRight size={13} />
                            </Link>
                        </div>
                    </div>
                    )}
                    {/* CARD 3bis: Études & Devis opérationnels (Pour Métreur & Conducteur de travaux sans accès trésorerie) */}
                    {!canViewFinancials && perms.canAccessDevis && (
                    <div className="relative overflow-hidden bg-white/95 dark:bg-[#131B2A] backdrop-blur-md rounded-[28px] p-6 shadow-[0_12px_35px_rgba(0,0,0,0.03)] dark:shadow-none border border-slate-200/70 dark:border-slate-800 hover:shadow-lg transition-all flex flex-col justify-between">
                        <div>
                            <div className="flex items-center justify-between mb-4">
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-500 tracking-wider uppercase">
                                    Études & Chiffrages (Devis)
                                </span>
                                <span className="flex items-center gap-1 text-xs font-semibold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 px-2.5 py-0.5 rounded-full border border-purple-100 dark:border-purple-900/50">
                                    {allDevis.length} au total
                                </span>
                            </div>

                            <div className="flex items-end justify-between mt-2">
                                <div>
                                    <span className="text-5xl font-black text-slate-900 dark:text-white tracking-tight tabular-nums">
                                        {pad2(allDevis.length)}
                                    </span>
                                    <p className="text-xs text-slate-400 dark:text-slate-500 font-medium mt-1">
                                        {allDevis.length > 1 ? 'Devis enregistrés' : 'Devis enregistré'}
                                    </p>
                                </div>

                                <div className="text-right space-y-1 text-xs">
                                    <div className="flex items-center justify-end gap-1.5 text-slate-600 dark:text-slate-300">
                                        <span className="text-xs text-slate-400 dark:text-slate-500">
                                            Brouillons
                                        </span>
                                        <span className="font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-[#0E1524] border border-transparent dark:border-slate-800 px-2 py-0.5 rounded-md tabular-nums">
                                            {pad2(draftQuotesCount)}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-end gap-1.5 text-slate-600 dark:text-slate-300">
                                        <span className="text-xs text-slate-400 dark:text-slate-500">
                                            En attente
                                        </span>
                                        <span className="font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-[#0E1524] border border-transparent dark:border-slate-800 px-2 py-0.5 rounded-md tabular-nums">
                                            {pad2(pendingQuotesCount)}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-end gap-1.5 text-slate-600 dark:text-slate-300">
                                        <span className="text-xs text-slate-400 dark:text-slate-500">
                                            Signés
                                        </span>
                                        <span className="font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/50 px-2 py-0.5 rounded-md tabular-nums">
                                            {pad2(signedQuotesList.length)}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs">
                            <span className="text-slate-400 dark:text-slate-500">
                                Taux de signature : {conversionRate}%
                            </span>
                            <Link
                                href="/dashboard/devis"
                                className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline flex items-center gap-0.5"
                            >
                                Ouvrir les devis <ChevronRight size={13} />
                            </Link>
                        </div>
                    </div>
                    )}

                    {/* CARD 3ter: Planning Semaine remonté en ligne 1 pour Chef de Chantier (évite tout trou visuel) */}
                    {!canViewFinancials && !perms.canAccessDevis && (
                    <div className="bg-white/95 dark:bg-[#131B2A] backdrop-blur-md rounded-[28px] p-6 shadow-[0_12px_35px_rgba(0,0,0,0.03)] dark:shadow-none border border-slate-200/70 dark:border-slate-800 hover:shadow-lg transition-all flex flex-col justify-between">
                        <div>
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-500 tracking-wider uppercase">
                                    Planning Semaine
                                </span>
                                <span className="text-xs font-bold text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-0.5 rounded-full border border-indigo-200 dark:border-indigo-900/50">
                                    {weekInterventions.length}{' '}
                                    {weekInterventions.length > 1 ? 'Interventions' : 'Intervention'}
                                </span>
                            </div>
                            <div className="flex items-center gap-4 mt-2">
                                <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-black text-xl tabular-nums">
                                    {pad2(weekInterventions.length)}
                                </div>
                                <div className="min-w-0">
                                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                        {displayName} & Équipes
                                    </p>
                                    <p className="text-xs text-slate-400 dark:text-slate-500 truncate">
                                        Du {monday.toLocaleDateString('fr-FR')} au {sunday.toLocaleDateString('fr-FR')}
                                    </p>
                                </div>
                            </div>
                        </div>
                        <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex justify-end text-xs">
                            <Link
                                href="/dashboard/planning"
                                className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline flex items-center gap-0.5"
                            >
                                Ouvrir le planning <ChevronRight size={13} />
                            </Link>
                        </div>
                    </div>
                    )}
                </div>

                {/* BOTTOM ROW BENTO GRID (100% DONNÉES RÉELLES) */}
                {(canViewFinancials || perms.canAccessDevis) && (
                <div className={`grid grid-cols-1 ${canViewFinancials ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-6`}>
                    {/* CARD 4: Factures à encaisser (Masqué pour les rôles terrain) */}
                    {canViewFinancials && (
                    <div className="bg-white/95 dark:bg-[#131B2A] backdrop-blur-md rounded-[28px] p-6 shadow-[0_12px_35px_rgba(0,0,0,0.03)] dark:shadow-none border border-slate-200/70 dark:border-slate-800 hover:shadow-lg transition-all flex flex-col justify-between">
                        <div>
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-500 tracking-wider uppercase">
                                    À Encaisser
                                </span>
                                <span className="text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-0.5 rounded-full border border-amber-200 dark:border-amber-900/50">
                                    {unpaidFactures.length}{' '}
                                    {unpaidFactures.length > 1 ? 'Factures' : 'Facture'}
                                </span>
                            </div>

                            <p className="text-3xl font-black text-slate-900 dark:text-white tracking-tight tabular-nums">
                                {formatCurrency(unpaidAmount)}
                            </p>
                            <p className="text-xs text-slate-400 dark:text-slate-500 font-medium mt-1">
                                Factures en attente ou en retard (HT)
                            </p>

                            <div className="mt-4 space-y-2 text-xs">
                                {topUnpaidFactures.length > 0 ? (
                                    topUnpaidFactures.map((f) => (
                                        <Link
                                            key={f.id}
                                            href={`/dashboard/factures/${f.id}/edit`}
                                            className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-[#0E1524] border border-slate-100 dark:border-slate-800/80 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors gap-2"
                                        >
                                            <div className="min-w-0">
                                                <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                                    {f.reference || 'Facture'}
                                                </p>
                                                <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                                                    {(f.chantiers as any)?.clients?.name ||
                                                        (f.chantiers as any)?.name ||
                                                        'Client'}
                                                </p>
                                            </div>
                                            <span className="font-bold text-slate-900 dark:text-white font-mono tabular-nums shrink-0">
                                                {formatCurrency(Number(f.total_ht) || 0)}
                                            </span>
                                        </Link>
                                    ))
                                ) : (
                                    <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-xs">
                                        Aucune facture impayée pour le moment.
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                    )}

                    {/* CARD 5: Planning de la semaine (réel) */}
                    <div className="bg-white/95 dark:bg-[#131B2A] backdrop-blur-md rounded-[28px] p-6 shadow-[0_12px_35px_rgba(0,0,0,0.03)] dark:shadow-none border border-slate-200/70 dark:border-slate-800 hover:shadow-lg transition-all flex flex-col justify-between">
                        <div>
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-500 tracking-wider uppercase">
                                    Planning Semaine
                                </span>
                                <span className="text-xs font-bold text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-0.5 rounded-full border border-indigo-200 dark:border-indigo-900/50">
                                    {weekInterventions.length}{' '}
                                    {weekInterventions.length > 1
                                        ? 'Interventions'
                                        : 'Intervention'}
                                </span>
                            </div>

                            <div className="flex items-center gap-4">
                                <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-black text-xl tabular-nums">
                                    {pad2(weekInterventions.length)}
                                </div>
                                <div className="min-w-0">
                                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                        {displayName} & Équipes
                                    </p>
                                    <p className="text-xs text-slate-400 dark:text-slate-500 truncate">
                                        Du {monday.toLocaleDateString('fr-FR')} au{' '}
                                        {sunday.toLocaleDateString('fr-FR')}
                                    </p>
                                </div>
                            </div>

                            <div className="mt-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                                {weekInterventionsPreview.length > 0 ? (
                                    weekInterventionsPreview.map((inter: any) => (
                                        <div
                                            key={inter.id}
                                            className="flex items-center justify-between py-1.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800/80 gap-2"
                                        >
                                            <span className="flex items-center gap-1.5 truncate">
                                                <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
                                                <span className="truncate">
                                                    {inter.title || inter.chantier_name}
                                                </span>
                                            </span>
                                            <span className="text-xs font-medium text-slate-400 shrink-0 capitalize">
                                                {inter.status || 'Planifié'}
                                            </span>
                                        </div>
                                    ))
                                ) : (
                                    <p className="text-xs text-slate-400 dark:text-slate-500 pt-2">
                                        Aucune intervention planifiée cette semaine.
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex justify-end text-xs">
                            <Link
                                href="/dashboard/planning"
                                className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline flex items-center gap-0.5"
                            >
                                Ouvrir le planning <ChevronRight size={13} />
                            </Link>
                        </div>
                    </div>

                    {/* CARD 6: Clients & Bibliothèque BTP (remplace les fausses données échafaudages) */}
                    <div className="bg-white/95 dark:bg-[#131B2A] backdrop-blur-md rounded-[28px] p-6 shadow-[0_12px_35px_rgba(0,0,0,0.03)] dark:shadow-none border border-slate-200/70 dark:border-slate-800 hover:shadow-lg transition-all flex flex-col justify-between">
                        <div>
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-500 tracking-wider uppercase">
                                    Base Clients & Catalogue
                                </span>
                                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-[#0E1524] px-2.5 py-0.5 rounded-full border border-transparent dark:border-slate-800">
                                    Temps réel
                                </span>
                            </div>

                            <div className="mt-3 grid grid-cols-2 gap-3">
                                <Link
                                    href="/dashboard/clients"
                                    className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0E1524] border border-slate-100 dark:border-slate-800/80 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
                                >
                                    <div className="flex items-center gap-1.5 text-slate-400 text-xs font-medium">
                                        <Users size={13} className="text-indigo-500" />
                                        Clients
                                    </div>
                                    <p className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                                        {clientsCount}
                                    </p>
                                    <p className="text-[10px] text-slate-400 mt-0.5">
                                        Contacts enregistrés
                                    </p>
                                </Link>

                                <Link
                                    href="/dashboard/articles"
                                    className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0E1524] border border-slate-100 dark:border-slate-800/80 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
                                >
                                    <div className="flex items-center gap-1.5 text-slate-400 text-xs font-medium">
                                        <Package size={13} className="text-emerald-500" />
                                        Articles
                                    </div>
                                    <p className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                                        {articlesCount}
                                    </p>
                                    <p className="text-[10px] text-slate-400 mt-0.5">
                                        {lowStockCount > 0
                                            ? `${lowStockCount} alerte(s) stock`
                                            : 'Catalogue BTP prêt'}
                                    </p>
                                </Link>
                            </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs">
                            <Link
                                href="/dashboard/clients"
                                className="text-slate-500 hover:text-slate-900 dark:hover:text-white font-medium"
                            >
                                Gérer les clients
                            </Link>
                            <Link
                                href="/dashboard/articles"
                                className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline flex items-center gap-0.5"
                            >
                                Bibliothèque <ChevronRight size={13} />
                            </Link>
                        </div>
                    </div>
                </div>
                )}

                {/* MAIN CONTENT GRID (Active Automations & Recent Activity) */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 pt-2">
                    <div className="lg:col-span-2">
                        <ActiveAutomations />
                    </div>

                    <div className="rounded-[28px] border border-slate-200/70 dark:border-slate-800 bg-white/95 dark:bg-[#131B2A] p-6 shadow-[0_12px_35px_rgba(0,0,0,0.03)] dark:shadow-none backdrop-blur-md h-fit">
                        <h2 className="mb-4 text-sm font-bold text-slate-900 dark:text-white tracking-wider uppercase">
                            Activité Récente
                        </h2>

                        {activities.length > 0 ? (
                            <div className="space-y-3">
                                {activities.map((activity) => (
                                    <Link
                                        key={`${activity.type}-${activity.id}`}
                                        href={activity.href}
                                        className="flex items-center justify-between rounded-2xl bg-slate-50/80 dark:bg-[#0E1524] border border-slate-100 dark:border-slate-800/80 p-3.5 transition-all hover:bg-slate-100/80 dark:hover:bg-[#162032] gap-2"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div
                                                className={`rounded-xl p-2.5 shrink-0 ${
                                                    activity.type === 'facture'
                                                        ? 'bg-emerald-100/70 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                                                        : 'bg-indigo-100/70 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-400'
                                                }`}
                                            >
                                                {activity.type === 'facture' ? (
                                                    <FileCheck size={18} />
                                                ) : (
                                                    <FileText size={18} />
                                                )}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="font-bold text-slate-800 dark:text-slate-200 text-xs truncate">
                                                    {activity.type === 'facture'
                                                        ? 'Facture'
                                                        : 'Devis'}{' '}
                                                    {activity.reference}
                                                </p>
                                                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5 truncate">
                                                    {activity.clientName}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            {canViewFinancials && (
                                                <p className="font-mono font-bold text-slate-900 dark:text-white text-xs tabular-nums">
                                                    {formatCurrency(activity.amount)}
                                                </p>
                                            )}
                                            <p className="text-[10px] text-slate-400 dark:text-slate-500">
                                                {activity.date.toLocaleDateString('fr-FR')}
                                            </p>
                                        </div>
                                    </Link>
                                ))}
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E1524] py-12">
                                <p className="text-xs text-slate-400 dark:text-slate-500">
                                    Aucune activité récente pour le moment.
                                </p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}
