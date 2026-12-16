'use client'

import { useState, useRef, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { FileText, Edit, User, MapPin, Calendar, Trash2, Printer, Building2, Euro, Sparkles, RotateCcw, Copy } from 'lucide-react'
import { useRouter } from 'next/navigation'
import FilterBar from '@/components/dashboard/FilterBar'
import CustomSelect from '@/components/ui/CustomSelect'
import ViewToggle from '@/components/ui/ViewToggle'
import { usePersistentViewMode } from '@/hooks/usePersistentViewMode'
import StatusBadge from '@/components/ui/StatusBadge'
import { DataTableShell, TABLE_STYLES } from '@/components/ui/DataTable'
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll'
import { fetchDevisAction, duplicateDevis } from '@/app/actions/devis'
import UserAvatarBadge, { getAuthorInfo } from '@/components/ui/UserAvatarBadge'
import { INITIAL_TEAM_MEMBERS } from '@/lib/teamData'
import DevisPdfExportModal from '@/components/devis/DevisPdfExportModal'
import { generateCustomDevisPDF } from '@/utils/generatePdf'
import { DevisPdfColumnConfig } from '@/types/pdfExport'
import { createClient } from '@/utils/supabase/client'
import { useConfirm } from '@/components/ui/ConfirmProvider'
import {
    AMOUNT_RANGE_OPTIONS,
    isWithinDateRange,
    matchesAmountRange,
    matchesMultiWordQuery,
} from '@/lib/searchUtils'

const STATUS_TABS = [
    { label: 'Tous', value: 'all' },
    { label: 'Brouillon', value: 'brouillon' },
    { label: 'En attente', value: 'en_attente' },
    { label: 'Approbation', value: 'en_attente_approbation' },
    { label: 'Signé', value: 'signe' },
    { label: 'Validé', value: 'valide' },
    { label: 'Refusé', value: 'refuse' },
]

const SORT_OPTIONS = [
    { label: 'Plus récents', value: 'date_desc' },
    { label: 'Plus anciens', value: 'date_asc' },
    { label: 'Montant TTC décroissant', value: 'amount_desc' },
    { label: 'Montant TTC croissant', value: 'amount_asc' },
    { label: 'Référence A → Z', value: 'ref_asc' },
    { label: 'Client A → Z', value: 'client_asc' },
]

function getDevisTtc(devis: any): number {
    if (devis.total_ttc !== undefined && devis.total_ttc !== null && Number(devis.total_ttc) > 0) {
        return Number(devis.total_ttc)
    }
    return Number(devis.total_ht || 0) * 1.2
}

export default function DevisList({ initialDevis, linkedDevisIds = [] }: { initialDevis: any[], linkedDevisIds?: string[] }) {
    const confirm = useConfirm()
    const [viewMode, setViewMode] = usePersistentViewMode('view-mode-devis', 'grid')
    const [statusFilter, setStatusFilter] = useState('all')
    const [dateFilter, setDateFilter] = useState('all')
    const [authorFilter, setAuthorFilter] = useState('all')
    const [clientFilter, setClientFilter] = useState('all')
    const [amountFilter, setAmountFilter] = useState('all')
    const [onlyAutomated, setOnlyAutomated] = useState(false)
    const [sortBy, setSortBy] = useState('date_desc')
    const [selectedDevisForPdf, setSelectedDevisForPdf] = useState<any | null>(null)
    const [isPdfModalOpen, setIsPdfModalOpen] = useState(false)
    const router = useRouter()

    const {
        data: devisList,
        setData: setDevisList,
        hasMore,
        isLoading,
        loadMore,
        searchQuery,
        setSearchQuery
    } = useInfiniteScroll({
        fetchAction: fetchDevisAction,
        initialData: initialDevis,
        limit: 50
    })

    // Support direct ?q= link from global search
    useEffect(() => {
        if (typeof window === 'undefined') return
        const q = new URLSearchParams(window.location.search).get('q')
        if (q) setSearchQuery(q)
    }, [setSearchQuery])

    const loadMoreRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries[0].isIntersecting && hasMore && !isLoading) {
                    loadMore()
                }
            },
            { rootMargin: '100px' }
        )

        if (loadMoreRef.current) {
            observer.observe(loadMoreRef.current)
        }

        return () => observer.disconnect()
    }, [hasMore, isLoading, loadMore])

    const linkedIdsSet = useMemo(() => new Set(linkedDevisIds), [linkedDevisIds])

    const authorOptions = useMemo(
        () => INITIAL_TEAM_MEMBERS.map((m) => ({ label: `${m.prenom} ${m.nom}`, value: m.id })),
        []
    )

    const clientOptions = useMemo(() => {
        const map = new Map<string, string>()
        devisList.forEach((d: any) => {
            const client = d.chantiers?.clients
            if (client?.id && client?.name) {
                map.set(client.id, client.name)
            }
        })
        return Array.from(map.entries())
            .sort((a, b) => a[1].localeCompare(b[1], 'fr'))
            .map(([value, label]) => ({ value, label }))
    }, [devisList])

    // Filter everything EXCEPT status first so status tab counters stay accurate
    const baseFilteredDevis = useMemo(() => {
        return devisList.filter((devis: any) => {
            const ttc = getDevisTtc(devis)

            if (
                searchQuery.trim() &&
                !matchesMultiWordQuery(
                    [
                        devis.reference,
                        devis.name,
                        devis.status,
                        devis.notes,
                        devis.chantiers?.name,
                        devis.chantiers?.clients?.name,
                        ttc.toFixed(2),
                    ],
                    searchQuery
                )
            ) {
                return false
            }

            if (clientFilter !== 'all' && devis.chantiers?.clients?.id !== clientFilter) {
                return false
            }

            if (!matchesAmountRange(ttc, amountFilter)) return false

            if (!isWithinDateRange(devis.created_at, dateFilter)) return false

            if (authorFilter !== 'all') {
                const devisAuthor = devis.created_by || 'user-alexandre'
                if (devisAuthor !== authorFilter) return false
            }

            if (onlyAutomated && !linkedIdsSet.has(devis.id)) return false

            return true
        })
    }, [devisList, searchQuery, clientFilter, amountFilter, dateFilter, authorFilter, onlyAutomated, linkedIdsSet])

    const statusCounts = useMemo(() => {
        const counts: Record<string, number> = { all: baseFilteredDevis.length }
        baseFilteredDevis.forEach((d: any) => {
            const st = d.status || 'brouillon'
            counts[st] = (counts[st] || 0) + 1
        })
        return counts
    }, [baseFilteredDevis])

    const filteredDevis = useMemo(() => {
        const list =
            statusFilter === 'all'
                ? baseFilteredDevis
                : baseFilteredDevis.filter((d: any) => (d.status || 'brouillon') === statusFilter)

        return [...list].sort((a: any, b: any) => {
            switch (sortBy) {
                case 'date_asc':
                    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
                case 'amount_desc':
                    return getDevisTtc(b) - getDevisTtc(a)
                case 'amount_asc':
                    return getDevisTtc(a) - getDevisTtc(b)
                case 'ref_asc':
                    return (a.reference || '').localeCompare(b.reference || '', 'fr')
                case 'client_asc':
                    return (a.chantiers?.clients?.name || 'zzz').localeCompare(
                        b.chantiers?.clients?.name || 'zzz',
                        'fr'
                    )
                case 'date_desc':
                default:
                    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
            }
        })
    }, [baseFilteredDevis, statusFilter, sortBy])

    const totalFilteredTtc = useMemo(
        () => filteredDevis.reduce((acc, d) => acc + getDevisTtc(d), 0),
        [filteredDevis]
    )

    const hasActiveFilters =
        Boolean(searchQuery.trim()) ||
        statusFilter !== 'all' ||
        dateFilter !== 'all' ||
        authorFilter !== 'all' ||
        clientFilter !== 'all' ||
        amountFilter !== 'all' ||
        onlyAutomated ||
        sortBy !== 'date_desc'

    const resetFilters = () => {
        setSearchQuery('')
        setStatusFilter('all')
        setDateFilter('all')
        setAuthorFilter('all')
        setClientFilter('all')
        setAmountFilter('all')
        setOnlyAutomated(false)
        setSortBy('date_desc')
    }

    const handleOpenPdfModal = (devis: any) => {
        setSelectedDevisForPdf(devis)
        setIsPdfModalOpen(true)
    }

    const handleExportPdf = async (columnConfig: DevisPdfColumnConfig) => {
        if (!selectedDevisForPdf) return
        try {
            const supabase = createClient()
            const { data: items } = await supabase
                .from('devis_items')
                .select('*')
                .eq('devis_id', selectedDevisForPdf.id)
                .order('position', { ascending: true })

            const { data: settings } = await supabase
                .from('company_settings')
                .select('*')
                .maybeSingle()

            let client = selectedDevisForPdf.chantiers?.clients
            if (selectedDevisForPdf.chantiers?.client_id && (!client || !client.address)) {
                const { data: fullClient } = await supabase
                    .from('clients')
                    .select('*')
                    .eq('id', selectedDevisForPdf.chantiers.client_id)
                    .maybeSingle()
                if (fullClient) client = fullClient
            }

            const devisData = {
                ...selectedDevisForPdf,
                devis_items: items || selectedDevisForPdf.devis_items || [],
                chantiers: {
                    ...selectedDevisForPdf.chantiers,
                    clients: client || selectedDevisForPdf.chantiers?.clients
                }
            }
            await generateCustomDevisPDF(devisData, columnConfig, settings)
        } catch (err) {
            console.error("Erreur génération PDF:", err)
            alert("Une erreur est survenue lors de la génération du PDF.")
        } finally {
            setIsPdfModalOpen(false)
            setSelectedDevisForPdf(null)
        }
    }

    const handleDuplicate = async (id: string) => {
        const res = await duplicateDevis(id)
        if (res?.success && res.devisId) {
            router.push(`/dashboard/devis/${res.devisId}/edit`)
        } else {
            alert(res?.error || 'Erreur lors de la duplication')
        }
    }

    const handleDelete = async (id: string) => {
        const ok = await confirm({
            title: "Supprimer définitivement ce devis ?",
            message: "Êtes-vous sûr de vouloir supprimer ce devis ? Toutes ses prestations seront effacées et cette action est irréversible.",
            confirmText: "Oui, supprimer",
            cancelText: "Non, annuler",
            variant: "danger"
        })
        if (!ok) return

        setDevisList(prev => prev.filter(d => d.id !== id))

        const { deleteDevis } = await import('@/app/actions/devis')
        const res = await deleteDevis(id)

        if (!res?.success) {
            alert("Erreur lors de la suppression")
        }
    }

    const handleConvertToFacture = async (devisId: string) => {
        const ok = await confirm({
            title: "Transformer en facture ?",
            message: "Êtes-vous sûr de vouloir transformer ce devis en facture ? Une nouvelle facture sera automatiquement créée.",
            confirmText: "Oui, transformer",
            cancelText: "Non, annuler",
            variant: "info"
        })
        if (!ok) return

        const { convertDevisToFacture } = await import('@/app/actions/factures')
        const res = await convertDevisToFacture(devisId)

        if (res?.success && res.factureId) {
            router.push(`/dashboard/factures/${res.factureId}/edit`)
        } else {
            alert("Erreur lors de la conversion")
        }
    }

    return (
        <div className="h-full flex flex-col overflow-hidden">
            {/* FilterBar & Quick Status Tabs (Fixed) */}
            <div className="shrink-0 space-y-3 pb-4">
                <FilterBar
                    placeholder="Rechercher par référence, titre, client, chantier, montant..."
                    searchValue={searchQuery}
                    onSearchChange={setSearchQuery}
                    dateRangeValue={dateFilter}
                    onDateRangeChange={setDateFilter}
                    authorValue={authorFilter}
                    onAuthorChange={setAuthorFilter}
                    authorOptions={authorOptions}
                    sortValue={sortBy}
                    onSortChange={setSortBy}
                    sortOptions={SORT_OPTIONS}
                    hasActiveFilters={hasActiveFilters}
                    onResetFilters={resetFilters}
                    resultsSummary={
                        <span>
                            <strong className="text-slate-800 dark:text-white">{filteredDevis.length}</strong>{' '}
                            devis trouvé{filteredDevis.length > 1 ? 's' : ''}
                            {filteredDevis.length > 0 && (
                                <>
                                    {' '}· Total TTC :{' '}
                                    <strong className="text-indigo-600 dark:text-indigo-400 font-mono">
                                        {totalFilteredTtc.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                                    </strong>
                                </>
                            )}
                        </span>
                    }
                    extraFilters={
                        <>
                            {clientOptions.length > 0 && (
                                <CustomSelect
                                    value={clientFilter}
                                    onChange={setClientFilter}
                                    options={[{ label: 'Tous les clients', value: 'all' }, ...clientOptions]}
                                    icon={<Building2 size={14} className="text-slate-400 shrink-0" />}
                                />
                            )}
                            <CustomSelect
                                value={amountFilter}
                                onChange={setAmountFilter}
                                options={AMOUNT_RANGE_OPTIONS}
                                icon={<Euro size={14} className="text-slate-400 shrink-0" />}
                            />
                        </>
                    }
                >
                    <ViewToggle viewMode={viewMode} onChange={setViewMode} />
                </FilterBar>

                {/* Quick Status Pills */}
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                    {STATUS_TABS.map((tab) => {
                        const count = statusCounts[tab.value] || 0
                        const isActive = statusFilter === tab.value
                        return (
                            <button
                                key={tab.value}
                                type="button"
                                onClick={() => setStatusFilter(tab.value)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                                    isActive
                                        ? 'bg-indigo-600 text-white shadow-xs'
                                        : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50 dark:bg-[#131B2A] dark:text-slate-300 dark:border-slate-800 dark:hover:bg-[#1A2438]'
                                }`}
                            >
                                <span>{tab.label}</span>
                                <span
                                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                                        isActive
                                            ? 'bg-white/20 text-white'
                                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                    }`}
                                >
                                    {count}
                                </span>
                            </button>
                        )
                    })}

                    {linkedIdsSet.size > 0 && (
                        <button
                            type="button"
                            onClick={() => setOnlyAutomated((v) => !v)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                                onlyAutomated
                                    ? 'bg-violet-600 text-white shadow-xs'
                                    : 'bg-white text-violet-600 border border-violet-200/80 hover:bg-violet-50 dark:bg-[#131B2A] dark:text-violet-400 dark:border-violet-500/30 dark:hover:bg-violet-500/10'
                            }`}
                        >
                            <Sparkles size={12} />
                            Automatisés
                        </button>
                    )}
                </div>
            </div>

            {/* Scrollable Container (Only content scrolls) */}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pb-6 space-y-4">
                {filteredDevis.length === 0 && !isLoading ? (
                    <div className="flex flex-col items-center justify-center rounded-[22px] border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B2A] py-14 px-6 text-center">
                        <FileText size={30} className="mb-3 text-slate-300 dark:text-slate-600" />
                        <p className="font-bold text-slate-700 dark:text-slate-200 text-sm">
                            Aucun devis ne correspond à votre recherche
                        </p>
                        <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                            Essayez un autre mot-clé (client, chantier, référence) ou élargissez vos filtres.
                        </p>
                        {hasActiveFilters && (
                            <button
                                type="button"
                                onClick={resetFilters}
                                className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
                            >
                                <RotateCcw size={13} />
                                Réinitialiser tous les filtres
                            </button>
                        )}
                    </div>
                ) : viewMode === 'list' ? (
                    // TABLE VIEW (Unified KOTA DataTable)
                    <DataTableShell>
                        <table className={TABLE_STYLES.table}>
                            <thead className={TABLE_STYLES.thead}>
                                <tr>
                                    <th className={TABLE_STYLES.th}>Devis & Référence</th>
                                    <th className={TABLE_STYLES.th}>Client</th>
                                    <th className={TABLE_STYLES.th}>Chantier</th>
                                    <th className={TABLE_STYLES.th}>Créé par</th>
                                    <th className={TABLE_STYLES.th}>Date</th>
                                    <th className={`${TABLE_STYLES.th} text-right`}>Montant TTC</th>
                                    <th className={`${TABLE_STYLES.th} text-right`}>Statut</th>
                                    <th className={`${TABLE_STYLES.th} text-right`}>Actions</th>
                                </tr>
                            </thead>
                            <tbody className={TABLE_STYLES.tbody}>
                                {filteredDevis.map((devis) => (
                                    <tr key={devis.id} className={TABLE_STYLES.tr}>
                                        <td className={TABLE_STYLES.td}>
                                            <Link href={`/dashboard/devis/${devis.id}/edit`} className="flex items-center gap-3">
                                                <div className={`${TABLE_STYLES.iconBadge} bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border-indigo-100 dark:border-indigo-900/50`}>
                                                    <FileText size={16} />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="font-bold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors truncate max-w-[210px]">
                                                        {devis.name || devis.reference || 'Sans titre'}
                                                    </p>
                                                    {devis.reference && (
                                                        <span className={`${TABLE_STYLES.refPill} mt-0.5`}>{devis.reference}</span>
                                                    )}
                                                </div>
                                            </Link>
                                        </td>
                                        <td className={`${TABLE_STYLES.td} font-semibold text-slate-800 dark:text-slate-200`}>
                                            {devis.chantiers?.clients?.name || 'Inconnu'}
                                        </td>
                                        <td className={`${TABLE_STYLES.td} text-slate-500 dark:text-slate-400`}>
                                            <span className="truncate block max-w-[180px]">{devis.chantiers?.name || '—'}</span>
                                        </td>
                                        <td className={TABLE_STYLES.td}>
                                            <div className="flex items-center gap-2">
                                                <UserAvatarBadge createdById={devis.created_by} createdAt={devis.created_at} size="sm" />
                                                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 hidden xl:inline">
                                                    {getAuthorInfo(devis.created_by).name}
                                                </span>
                                            </div>
                                        </td>
                                        <td className={`${TABLE_STYLES.td} text-xs font-mono text-slate-500 dark:text-slate-400`}>
                                            {new Date(devis.created_at).toLocaleDateString('fr-FR')}
                                        </td>
                                        <td className={`${TABLE_STYLES.td} text-right`}>
                                            <span className={TABLE_STYLES.amount}>
                                                {getDevisTtc(devis) > 0
                                                    ? `${getDevisTtc(devis).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
                                                    : '—'}
                                            </span>
                                        </td>
                                        <td className={`${TABLE_STYLES.td} text-right`}>
                                            <div className="flex items-center justify-end gap-1.5">
                                                {linkedIdsSet.has(devis.id) && <StatusBadge status="automatise" />}
                                                <StatusBadge status={devis.status || 'brouillon'} />
                                            </div>
                                        </td>
                                        <td className={`${TABLE_STYLES.td} text-right`}>
                                            <div className="flex items-center justify-end gap-1">
                                                <button
                                                    onClick={() => handleOpenPdfModal(devis)}
                                                    className={`${TABLE_STYLES.actionBtn} text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white`}
                                                    title="Exporter PDF (personnaliser colonnes)"
                                                >
                                                    <Printer size={15} />
                                                </button>
                                                {devis.status !== 'brouillon' && (
                                                    <button
                                                        onClick={() => handleConvertToFacture(devis.id)}
                                                        className={`${TABLE_STYLES.actionBtn} text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40`}
                                                        title="Transformer en facture"
                                                    >
                                                        <FileText size={15} className="rotate-180" />
                                                    </button>
                                                )}
                                                <button
                                                    onClick={() => handleDuplicate(devis.id)}
                                                    className={`${TABLE_STYLES.actionBtn} text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400`}
                                                    title="Dupliquer ce devis"
                                                >
                                                    <Copy size={15} />
                                                </button>
                                                <Link
                                                    href={`/dashboard/devis/${devis.id}/edit`}
                                                    className={`${TABLE_STYLES.actionBtn} text-slate-500 dark:text-slate-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 hover:text-indigo-600 dark:hover:text-indigo-400`}
                                                    title="Ouvrir"
                                                >
                                                    <Edit size={15} />
                                                </Link>
                                                <button
                                                    onClick={() => handleDelete(devis.id)}
                                                    className={`${TABLE_STYLES.actionBtn} text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600`}
                                                    title="Supprimer"
                                                >
                                                    <Trash2 size={15} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </DataTableShell>
                ) : (
                    // GRID VIEW
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {filteredDevis.map((devis) => (
                            <div key={devis.id} className="group relative overflow-hidden rounded-[24px] border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] dark:shadow-none transition-all hover:border-indigo-400 dark:hover:border-indigo-500 hover:shadow-md">
                                {/* Header Card */}
                                <div className="flex items-start justify-between mb-4">
                                    <div>
                                        <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                                            <FileText size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                                            <span className="line-clamp-1">{devis.name || 'Sans Titre'}</span>
                                        </h3>
                                        {devis.reference && (
                                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono">
                                                {devis.reference}
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <UserAvatarBadge createdById={devis.created_by} createdAt={devis.created_at} size="sm" />
                                        {linkedIdsSet.has(devis.id) && <StatusBadge status="automatise" showIcon={true} />}
                                        <StatusBadge status={devis.status || 'brouillon'} />
                                    </div>
                                </div>

                                {/* Info Client & Chantier */}
                                <div className="space-y-3 mb-6">
                                    <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                                        <User size={14} className="text-slate-400 dark:text-slate-500 shrink-0" />
                                        <span className="truncate">{devis.chantiers?.clients?.name || 'Client inconnu'}</span>
                                    </div>
                                    <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                                        <MapPin size={14} className="text-slate-400 dark:text-slate-500 shrink-0" />
                                        <span className="truncate">{devis.chantiers?.name || 'Chantier inconnu'}</span>
                                    </div>
                                    <div className="flex items-center justify-between text-sm text-slate-500 dark:text-slate-400">
                                        <div className="flex items-center gap-2">
                                            <Calendar size={14} className="text-slate-400 dark:text-slate-500" />
                                            <span>{new Date(devis.created_at).toLocaleDateString('fr-FR')}</span>
                                        </div>
                                        <span className="text-xs text-slate-400 font-medium">
                                            Par {getAuthorInfo(devis.created_by).name.split(' ')[0]}
                                        </span>
                                    </div>
                                </div>

                                {/* Actions Footer */}
                                <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800/80">
                                    <span className="font-bold text-slate-900 dark:text-white">
                                        {getDevisTtc(devis) > 0
                                            ? `${getDevisTtc(devis).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
                                            : '-'}
                                    </span>

                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={() => handleOpenPdfModal(devis)}
                                            className="p-2 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-all"
                                            title="Exporter PDF (personnaliser colonnes)"
                                        >
                                            <Printer size={14} />
                                        </button>

                                        <button
                                            onClick={() => handleDuplicate(devis.id)}
                                            className="p-2 rounded-lg bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-400 transition-all"
                                            title="Dupliquer ce devis"
                                        >
                                            <Copy size={14} />
                                        </button>

                                        <button
                                            onClick={() => handleDelete(devis.id)}
                                            className="p-2 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-500 hover:text-white transition-all dark:bg-rose-500/10 dark:text-rose-400"
                                            title="Supprimer"
                                        >
                                            <Trash2 size={14} />
                                        </button>

                                        {devis.status !== 'brouillon' && (
                                            <button
                                                onClick={() => handleConvertToFacture(devis.id)}
                                                title="Transformer en facture"
                                                className="p-2 rounded-lg bg-purple-50 text-purple-600 hover:bg-purple-600 hover:text-white transition-all dark:bg-purple-600/10 dark:text-purple-400"
                                            >
                                                <FileText size={14} className="rotate-180" />
                                            </button>
                                        )}

                                        <Link
                                            href={`/dashboard/devis/${devis.id}/edit`}
                                            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-600 text-xs font-semibold hover:bg-indigo-600 hover:text-white transition-all dark:bg-indigo-600/20 dark:text-indigo-400"
                                        >
                                            <Edit size={14} />
                                            Ouvrir
                                        </Link>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* Sentinel for detecting bottom of list */}
                {(hasMore || isLoading) && (
                    <div ref={loadMoreRef} className="h-10 w-full flex items-center justify-center p-4 mt-6">
                        {isLoading && (
                            <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-600 border-t-transparent"></div>
                        )}
                    </div>
                )}
            </div>

            {/* Modal d'export PDF personnalisé */}
            {selectedDevisForPdf && (
                <DevisPdfExportModal
                    isOpen={isPdfModalOpen}
                    onClose={() => {
                        setIsPdfModalOpen(false)
                        setSelectedDevisForPdf(null)
                    }}
                    onGenerate={handleExportPdf}
                    devisReference={selectedDevisForPdf.reference || 'DEVIS'}
                    clientName={selectedDevisForPdf.chantiers?.clients?.name || 'Client'}
                />
            )}
        </div>
    )
}
