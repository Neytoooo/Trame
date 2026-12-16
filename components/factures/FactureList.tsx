'use client'

import { useState, useRef, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { FileCheck, Eye, User, MapPin, Calendar, Download, Mail, Trash2, RotateCcw, AlertTriangle, Building2, Euro, Tag, FileSpreadsheet, FileCode2 } from 'lucide-react'
import { generateFacturePDF } from '@/utils/generatePdf'
import { sendFactureEmail } from '@/app/actions/email'
import { deleteFacture, deleteFacturePermanently, restoreFacture, fetchFacturesAction, createAvoirFacture } from '@/app/actions/factures'
import { downloadFacturesCSV, downloadFacturesFEC } from '@/lib/accountingExport'
import FilterBar from '@/components/dashboard/FilterBar'
import CustomSelect from '@/components/ui/CustomSelect'
import ViewToggle from '@/components/ui/ViewToggle'
import { usePersistentViewMode } from '@/hooks/usePersistentViewMode'
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll'
import StatusBadge from '@/components/ui/StatusBadge'
import { DataTableShell, TABLE_STYLES } from '@/components/ui/DataTable'
import { useConfirm } from '@/components/ui/ConfirmProvider'
import {
    AMOUNT_RANGE_OPTIONS,
    isWithinDateRange,
    matchesAmountRange,
    matchesMultiWordQuery,
    normalizeSearchText,
} from '@/lib/searchUtils'

const STATUS_TABS = [
    { label: 'Toutes', value: 'all' },
    { label: 'En attente', value: 'en_attente' },
    { label: 'Payée', value: 'payee' },
    { label: 'En retard', value: 'retard' },
]

const TYPE_OPTIONS = [
    { label: 'Tous les types', value: 'all' },
    { label: 'Standard', value: 'standard' },
    { label: 'Acompte', value: 'acompte' },
    { label: 'Situation', value: 'situation' },
    { label: 'Solde', value: 'solde' },
    { label: 'Avoir', value: 'avoir' },
]

const SORT_OPTIONS = [
    { label: 'Plus récentes', value: 'date_desc' },
    { label: 'Plus anciennes', value: 'date_asc' },
    { label: 'Montant TTC décroissant', value: 'amount_desc' },
    { label: 'Montant TTC croissant', value: 'amount_asc' },
    { label: 'Référence A → Z', value: 'ref_asc' },
    { label: 'Client A → Z', value: 'client_asc' },
]

export default function FactureList({ initialFactures, companySettings }: { initialFactures: any[], companySettings: any }) {
    const confirm = useConfirm()
    const [viewMode, setViewMode] = usePersistentViewMode('view-mode-factures', 'grid')
    const [statusFilter, setStatusFilter] = useState('all')
    const [typeFilter, setTypeFilter] = useState('all')
    const [clientFilter, setClientFilter] = useState('all')
    const [amountFilter, setAmountFilter] = useState('all')
    const [dateFilter, setDateFilter] = useState('all')
    const [sortBy, setSortBy] = useState('date_desc')
    const [showHistory, setShowHistory] = useState(false)
    const [isProcessing, setIsProcessing] = useState<string | null>(null)

    const {
        data: facturesList,
        setData: setFacturesList,
        hasMore,
        isLoading,
        loadMore,
        searchQuery,
        setSearchQuery
    } = useInfiniteScroll({
        fetchAction: fetchFacturesAction,
        initialData: initialFactures,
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

    const trashCount = useMemo(
        () => facturesList.filter((f: any) => Boolean(f.deleted_at)).length,
        [facturesList]
    )

    const clientOptions = useMemo(() => {
        const map = new Map<string, string>()
        facturesList.forEach((f: any) => {
            const client = f.chantiers?.clients
            if (client?.id && client?.name) {
                map.set(client.id, client.name)
            }
        })
        return Array.from(map.entries())
            .sort((a, b) => a[1].localeCompare(b[1], 'fr'))
            .map(([value, label]) => ({ value, label }))
    }, [facturesList])

    // Filter everything EXCEPT status so status tab counts remain live
    const baseFilteredFactures = useMemo(() => {
        return facturesList.filter((facture: any) => {
            if ((showHistory && !facture.deleted_at) || (!showHistory && facture.deleted_at)) return false

            if (
                searchQuery.trim() &&
                !matchesMultiWordQuery(
                    [
                        facture.reference,
                        facture.type,
                        facture.status,
                        facture.chantiers?.name,
                        facture.chantiers?.clients?.name,
                        facture.chantiers?.clients === null ? 'client supprime' : '',
                        facture.total_ttc ? Number(facture.total_ttc).toFixed(2) : '',
                    ],
                    searchQuery
                )
            ) {
                return false
            }

            if (typeFilter !== 'all') {
                const fType = normalizeSearchText(facture.type || 'standard')
                if (fType !== typeFilter) return false
            }

            if (clientFilter !== 'all' && facture.chantiers?.clients?.id !== clientFilter) {
                return false
            }

            if (!matchesAmountRange(Number(facture.total_ttc || 0), amountFilter)) return false

            if (!isWithinDateRange(facture.date_emission || facture.created_at, dateFilter)) return false

            return true
        })
    }, [facturesList, showHistory, searchQuery, typeFilter, clientFilter, amountFilter, dateFilter])

    const statusCounts = useMemo(() => {
        const counts: Record<string, number> = { all: baseFilteredFactures.length }
        baseFilteredFactures.forEach((f: any) => {
            const st = f.status || 'en_attente'
            counts[st] = (counts[st] || 0) + 1
        })
        return counts
    }, [baseFilteredFactures])

    const filteredFactures = useMemo(() => {
        const list =
            statusFilter === 'all'
                ? baseFilteredFactures
                : baseFilteredFactures.filter((f: any) => (f.status || 'en_attente') === statusFilter)

        return [...list].sort((a: any, b: any) => {
            const dateA = new Date(a.date_emission || a.created_at).getTime()
            const dateB = new Date(b.date_emission || b.created_at).getTime()
            switch (sortBy) {
                case 'date_asc':
                    return dateA - dateB
                case 'amount_desc':
                    return Number(b.total_ttc || 0) - Number(a.total_ttc || 0)
                case 'amount_asc':
                    return Number(a.total_ttc || 0) - Number(b.total_ttc || 0)
                case 'ref_asc':
                    return (a.reference || '').localeCompare(b.reference || '', 'fr')
                case 'client_asc':
                    return (a.chantiers?.clients?.name || 'zzz').localeCompare(
                        b.chantiers?.clients?.name || 'zzz',
                        'fr'
                    )
                case 'date_desc':
                default:
                    return dateB - dateA
            }
        })
    }, [baseFilteredFactures, statusFilter, sortBy])

    const totalFilteredTtc = useMemo(
        () => filteredFactures.reduce((acc, f) => acc + (Number(f.total_ttc) || 0), 0),
        [filteredFactures]
    )

    const hasActiveFilters =
        Boolean(searchQuery.trim()) ||
        statusFilter !== 'all' ||
        typeFilter !== 'all' ||
        clientFilter !== 'all' ||
        amountFilter !== 'all' ||
        dateFilter !== 'all' ||
        sortBy !== 'date_desc'

    const resetFilters = () => {
        setSearchQuery('')
        setStatusFilter('all')
        setTypeFilter('all')
        setClientFilter('all')
        setAmountFilter('all')
        setDateFilter('all')
        setSortBy('date_desc')
    }

    const handleCreateAvoir = async (facture: any) => {
        const ok = await confirm({
            title: "Cr\u00e9er une facture d'avoir ?",
            message: `Conform\u00e9ment \u00e0 la loi, une facture \u00e9mise ne peut pas \u00eatre supprim\u00e9e. Voulez-vous cr\u00e9er un avoir d'annulation pour ${facture.reference || 'cette facture'} ?`,
            confirmText: "Cr\u00e9er l'avoir",
            cancelText: 'Annuler',
            variant: 'info',
        })
        if (!ok) return
        setIsProcessing(facture.id)
        const res = await createAvoirFacture(facture.id)
        setIsProcessing(null)
        if (res?.success && res.avoirId) {
            window.location.href = `/dashboard/factures/${res.avoirId}/edit`
        } else {
            alert(res?.error || "Erreur lors de la cr\u00e9ation de l'avoir")
        }
    }

    const handleDelete = async (id: string, permanent: boolean = false) => {
        const ok = await confirm(permanent ? {
            title: "Supprimer définitivement cette facture ?",
            message: "Êtes-vous sûr de vouloir supprimer DÉFINITIVEMENT cette facture ? Toutes les données associées seront effacées et cette action est irréversible.",
            confirmText: "Oui, supprimer définitivement",
            cancelText: "Non, annuler",
            variant: "danger"
        } : {
            title: "Mettre la facture à la corbeille ?",
            message: "Êtes-vous sûr de vouloir déplacer cette facture dans la corbeille ? Vous pourrez la restaurer ultérieurement si nécessaire.",
            confirmText: "Oui, déplacer",
            cancelText: "Non, annuler",
            variant: "warning"
        })
        if (!ok) return

        setIsProcessing(id)
        const res = permanent ? await deleteFacturePermanently(id) : await deleteFacture(id)

        if (res.success) {
            if (permanent) {
                setFacturesList(prev => prev.filter(f => f.id !== id))
            } else {
                setFacturesList(prev => prev.map(f => f.id === id ? { ...f, deleted_at: new Date().toISOString() } : f))
            }
        } else {
            alert("Erreur : " + res.error)
        }
        setIsProcessing(null)
    }

    const handleRestore = async (id: string) => {
        setIsProcessing(id)
        const res = await restoreFacture(id)
        if (res.success) {
            setFacturesList(prev => prev.map(f => f.id === id ? { ...f, deleted_at: null } : f))
        } else {
            alert("Erreur : " + res.error)
        }
        setIsProcessing(null)
    }

    return (
        <div className="h-full flex flex-col overflow-hidden">
            {/* FilterBar, Quick Status Pills & Corbeille (Fixed) */}
            <div className="shrink-0 space-y-3 pb-4">
                <FilterBar
                    placeholder="Rechercher par référence, client, chantier, type, montant..."
                    searchValue={searchQuery}
                    onSearchChange={setSearchQuery}
                    dateRangeValue={dateFilter}
                    onDateRangeChange={setDateFilter}
                    sortValue={sortBy}
                    onSortChange={setSortBy}
                    sortOptions={SORT_OPTIONS}
                    hasActiveFilters={hasActiveFilters}
                    onResetFilters={resetFilters}
                    resultsSummary={
                        <span>
                            <strong className="text-slate-800 dark:text-white">{filteredFactures.length}</strong>{' '}
                            facture{filteredFactures.length > 1 ? 's' : ''} trouvée{filteredFactures.length > 1 ? 's' : ''}
                            {filteredFactures.length > 0 && (
                                <>
                                    {' '}· Total TTC :{' '}
                                    <strong className="text-emerald-600 dark:text-emerald-400 font-mono">
                                        {totalFilteredTtc.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                                    </strong>
                                </>
                            )}
                        </span>
                    }
                    extraFilters={
                        <>
                            <CustomSelect
                                value={typeFilter}
                                onChange={setTypeFilter}
                                options={TYPE_OPTIONS}
                                icon={<Tag size={14} className="text-slate-400 shrink-0" />}
                            />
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
                    <div className="flex items-center gap-2">
                        <ViewToggle viewMode={viewMode} onChange={setViewMode} />
                        <button
                            type="button"
                            onClick={() => setShowHistory(!showHistory)}
                            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all border text-xs font-semibold ${showHistory ? 'bg-amber-100 border-amber-200 text-amber-700 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-400' : 'bg-white border-slate-200/90 text-slate-600 hover:bg-slate-50 dark:bg-[#131B2A] dark:border-slate-800 dark:text-slate-300 dark:hover:bg-[#1A2438]'}`}
                        >
                            <Trash2 size={15} />
                            <span>{showHistory ? 'Actives' : 'Corbeille'}</span>
                            {trashCount > 0 && !showHistory && (
                                <span className="px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400 text-[10px] font-bold">
                                    {trashCount}
                                </span>
                            )}
                        </button>
                    </div>
                </FilterBar>

                {/* Quick Status Pills + Export Comptable (CSV / FEC) */}
                <div className="flex flex-wrap items-center justify-between gap-2">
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
                </div>

                {!showHistory && filteredFactures.length > 0 && (
                    <div className="flex items-center gap-1.5 shrink-0">
                        <span
                            title="Chaque facture PDF téléchargée ou envoyée par email embarque automatiquement le fichier factur-x.xml conforme EN 16931 (réforme 2026-2027)"
                            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-900/50"
                        >
                            <FileCode2 size={12} />
                            Factur-X EN 16931
                        </span>
                        <button
                            type="button"
                            onClick={() => downloadFacturesCSV(filteredFactures)}
                            title="Exporter le journal des factures au format CSV (Excel)"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-[#131B2A] text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800 hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                        >
                            <FileSpreadsheet size={13} />
                            <span>Export CSV</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => downloadFacturesFEC(filteredFactures, companySettings?.siret || '')}
                            title="Exporter le Fichier des \u00c9critures Comptables (FEC norm\u00e9 DGFiP)"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-[#131B2A] text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800 hover:border-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                        >
                            <FileCode2 size={13} />
                            <span>Export FEC</span>
                        </button>
                    </div>
                )}
                </div>

                {/* Banner Corbeille */}
                {showHistory && (
                    <div className="flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-amber-800 dark:bg-amber-950/40 dark:border-amber-900/50 dark:text-amber-300 text-xs font-medium">
                        <AlertTriangle size={16} className="shrink-0" />
                        <p>Vous visualisez les factures supprimées. Elles seront effacées définitivement après 30 jours.</p>
                    </div>
                )}
            </div>

            {/* Scrollable Container (Only content scrolls) */}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pb-6 space-y-4">
                {filteredFactures.length === 0 && !isLoading ? (
                    <div className="flex flex-col items-center justify-center rounded-[22px] border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B2A] py-14 px-6 text-center">
                        <FileCheck size={30} className="mb-3 text-slate-300 dark:text-slate-600" />
                        <p className="font-bold text-slate-700 dark:text-slate-200 text-sm">
                            {showHistory ? 'La corbeille est vide.' : 'Aucune facture trouvée avec ces filtres'}
                        </p>
                        {!showHistory && (
                            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                                Essayez un nom de client, un chantier, une référence ou réinitialisez les filtres.
                            </p>
                        )}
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
                                    <th className={TABLE_STYLES.th}>Référence</th>
                                    <th className={TABLE_STYLES.th}>Client</th>
                                    <th className={TABLE_STYLES.th}>Chantier</th>
                                    <th className={TABLE_STYLES.th}>Date d&apos;émission</th>
                                    <th className={`${TABLE_STYLES.th} text-right`}>Montant TTC</th>
                                    <th className={`${TABLE_STYLES.th} text-right`}>Statut</th>
                                    <th className={`${TABLE_STYLES.th} text-right`}>Actions</th>
                                </tr>
                            </thead>
                            <tbody className={TABLE_STYLES.tbody}>
                                {filteredFactures.map((facture) => (
                                    <tr key={facture.id} className={`${TABLE_STYLES.tr} ${facture.deleted_at ? 'opacity-50' : ''}`}>
                                        <td className={TABLE_STYLES.td}>
                                            <Link href={`/dashboard/factures/${facture.id}/edit`} className="flex items-center gap-3">
                                                <div className={`${TABLE_STYLES.iconBadge} ${facture.deleted_at ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700' : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-900/50'}`}>
                                                    <FileCheck size={16} />
                                                </div>
                                                <div className="flex flex-col gap-0.5">
                                                    <span className={TABLE_STYLES.refPill}>{facture.reference || 'Sans Ref'}</span>
                                                    {facture.type && facture.type !== 'standard' && (
                                                        <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 dark:text-slate-500">
                                                            {facture.type}
                                                        </span>
                                                    )}
                                                </div>
                                            </Link>
                                        </td>
                                        <td className={`${TABLE_STYLES.td} font-semibold text-slate-800 dark:text-slate-200`}>
                                            <div className="flex items-center gap-2">
                                                <User size={14} className="text-slate-400 dark:text-slate-500 shrink-0" />
                                                <span>{facture.chantiers?.clients?.name || 'Client supprimé'}</span>
                                            </div>
                                        </td>
                                        <td className={`${TABLE_STYLES.td} text-slate-500 dark:text-slate-400`}>
                                            <span className="truncate block max-w-[180px]">{facture.chantiers?.name || '—'}</span>
                                        </td>
                                        <td className={`${TABLE_STYLES.td} text-xs font-mono text-slate-500 dark:text-slate-400`}>
                                            {new Date(facture.date_emission).toLocaleDateString('fr-FR')}
                                        </td>
                                        <td className={`${TABLE_STYLES.td} text-right`}>
                                            <span className={TABLE_STYLES.amount}>
                                                {facture.total_ttc ? `${Number(facture.total_ttc).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €` : '—'}
                                            </span>
                                        </td>
                                        <td className={`${TABLE_STYLES.td} text-right`}>
                                            <StatusBadge status={facture.status || 'en_attente'} />
                                        </td>
                                        <td className={`${TABLE_STYLES.td} text-right`}>
                                            <div className="flex items-center justify-end gap-1">
                                                {facture.deleted_at ? (
                                                    <>
                                                        <button
                                                            onClick={() => handleRestore(facture.id)}
                                                            className={`${TABLE_STYLES.actionBtn} text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10`}
                                                            title="Restaurer"
                                                        >
                                                            <RotateCcw size={15} />
                                                        </button>
                                                        <button
                                                            onClick={() => handleDelete(facture.id, true)}
                                                            className={`${TABLE_STYLES.actionBtn} text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10`}
                                                            title="Supprimer définitivement"
                                                        >
                                                            <Trash2 size={15} />
                                                        </button>
                                                    </>
                                                ) : (
                                                    <>
                                                        <button
                                                            onClick={async () => {
                                                                try {
                                                                    await generateFacturePDF(facture, companySettings)
                                                                } catch (e: any) {
                                                                    console.error("Erreur PDF:", e)
                                                                    alert("Erreur lors de la génération du PDF")
                                                                }
                                                            }}
                                                            className={`${TABLE_STYLES.actionBtn} text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-500/10`}
                                                            title="Télécharger PDF Factur-X (XML EN 16931 intégré)"
                                                        >
                                                            <Download size={15} />
                                                        </button>
                                                        <button
                                                            onClick={async () => {
                                                                const client = facture.chantiers?.clients
                                                                let email = client?.billing_email || client?.email
                                                                if (!email) {
                                                                    const manualEmail = prompt("Aucun email trouvé pour ce client. Saisissez l'email :")
                                                                    if (!manualEmail) return
                                                                    email = manualEmail
                                                                } else {
                                                                    const ok = await confirm({
                                                                        title: "Envoyer la facture par email ?",
                                                                        message: `Êtes-vous sûr de vouloir envoyer cette facture par email à l'adresse suivante :\n${email} ?`,
                                                                        confirmText: "Oui, envoyer",
                                                                        cancelText: "Non, annuler",
                                                                        variant: "info"
                                                                    })
                                                                    if (!ok) return
                                                                }
                                                                const pdfBase64 = (await generateFacturePDF(facture, companySettings, true)) as string
                                                                // @ts-ignore
                                                                const res = await sendFactureEmail(facture, email, pdfBase64)
                                                                if (res?.success) {
                                                                    alert(res.simulated ? "Email simulé (voir console) !" : "Email envoyé !")
                                                                } else {
                                                                    alert("Erreur : " + res?.error)
                                                                }
                                                            }}
                                                            className={`${TABLE_STYLES.actionBtn} text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-500/10`}
                                                            title="Envoyer par email"
                                                        >
                                                            <Mail size={15} />
                                                        </button>
                                                        <Link
                                                            href={`/dashboard/factures/${facture.id}/edit`}
                                                            className={`${TABLE_STYLES.actionBtn} text-slate-500 dark:text-slate-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 hover:text-indigo-600 dark:hover:text-indigo-400`}
                                                            title="Ouvrir"
                                                        >
                                                            <Eye size={15} />
                                                        </Link>
                                                        {facture.status === 'brouillon' ? (
                                                            <button
                                                                onClick={() => handleDelete(facture.id)}
                                                                className={`${TABLE_STYLES.actionBtn} text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600`}
                                                                title="Supprimer le brouillon"
                                                            >
                                                                <Trash2 size={15} />
                                                            </button>
                                                        ) : facture.type !== 'avoir' ? (
                                                            <button
                                                                onClick={() => handleCreateAvoir(facture)}
                                                                disabled={isProcessing === facture.id}
                                                                className={`${TABLE_STYLES.actionBtn} text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600`}
                                                                title="Facture émise verrouillée : créer un avoir d'annulation"
                                                            >
                                                                <RotateCcw size={15} />
                                                            </button>
                                                        ) : null}
                                                    </>
                                                )}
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
                        {filteredFactures.map((facture) => (
                            <div key={facture.id} className={`group relative overflow-hidden rounded-[24px] border p-5 transition-all ${facture.deleted_at ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/60' : 'bg-white dark:bg-[#131B2A] border-slate-200/90 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 hover:shadow-md dark:shadow-none shadow-[0_2px_12px_rgba(0,0,0,0.03)]'}`}>
                                {/* Header Card */}
                                <div className="flex items-start justify-between mb-4">
                                    <div>
                                        <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                                            <FileCheck size={16} className={facture.deleted_at ? "text-slate-400 dark:text-slate-500" : "text-indigo-600 dark:text-indigo-400"} />
                                            {facture.reference || 'Sans Ref'}
                                        </h3>
                                        {facture.type && facture.type !== 'standard' && (
                                            <span className="inline-block mt-1 text-[10px] uppercase tracking-wider font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/10 px-2 py-0.5 rounded-md">
                                                {facture.type}
                                            </span>
                                        )}
                                    </div>
                                    <StatusBadge status={facture.status || 'en_attente'} />
                                </div>

                                {/* Info Client & Chantier */}
                                <div className="space-y-2.5 mb-6 text-xs font-medium">
                                    <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                                        <User size={13} className="text-slate-400 dark:text-slate-500 shrink-0" />
                                        <span className={facture.chantiers?.clients ? "font-semibold truncate" : "text-rose-500 italic"}>
                                            {facture.chantiers?.clients?.name || 'Client supprimé'}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                                        <MapPin size={13} className="text-slate-400 dark:text-slate-500 shrink-0" />
                                        <span className="truncate">{facture.chantiers?.name || 'Chantier inconnu'}</span>
                                    </div>
                                    <div className="flex items-center gap-2 text-slate-400 dark:text-slate-500">
                                        <Calendar size={13} />
                                        <span>Émise le : {new Date(facture.date_emission).toLocaleDateString('fr-FR')}</span>
                                    </div>
                                </div>

                                {/* Actions Footer */}
                                <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800/80">
                                    <span className="font-black text-slate-900 dark:text-white text-lg">
                                        {facture.total_ttc ? `${Number(facture.total_ttc).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €` : '-'}
                                    </span>

                                    <div className="flex items-center gap-2">
                                        {facture.deleted_at ? (
                                            <>
                                                <button
                                                    onClick={() => handleRestore(facture.id)}
                                                    disabled={isProcessing === facture.id}
                                                    className="p-2 rounded-lg bg-green-100 text-green-600 hover:bg-green-200 transition-all dark:bg-green-500/10 dark:text-green-400 dark:hover:bg-green-500"
                                                    title="Restaurer"
                                                >
                                                    <RotateCcw size={16} />
                                                </button>
                                                <button
                                                    onClick={() => handleDelete(facture.id, true)}
                                                    disabled={isProcessing === facture.id}
                                                    className="p-2 rounded-lg bg-red-100 text-red-600 hover:bg-red-200 transition-all dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500"
                                                    title="Supprimer définitivement"
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            </>
                                        ) : (
                                            <>
                                                <button
                                                    onClick={async () => {
                                                        try {
                                                            await generateFacturePDF(facture, companySettings)
                                                        } catch (e: any) {
                                                            console.error("Erreur PDF:", e)
                                                            alert("Erreur lors de la génération du PDF")
                                                        }
                                                    }}
                                                    className="p-2 rounded-lg bg-blue-100 text-blue-600 hover:bg-blue-200 transition-all dark:bg-blue-500/10 dark:text-blue-400 dark:hover:bg-blue-500 hover:text-white"
                                                    title="Télécharger PDF Factur-X (XML EN 16931 intégré)"
                                                >
                                                    <Download size={14} />
                                                </button>
                                                <button
                                                    onClick={async () => {
                                                        const client = facture.chantiers?.clients
                                                        let email = client?.billing_email || client?.email
                                                        if (!email) {
                                                            const manualEmail = prompt("Aucun email trouvé pour ce client. Saisissez l'email :")
                                                            if (!manualEmail) return
                                                            email = manualEmail
                                                        } else {
                                                            const ok = await confirm({
                                                                title: "Envoyer la facture par email ?",
                                                                message: `Êtes-vous sûr de vouloir envoyer cette facture par email à l'adresse suivante :\n${email} ?`,
                                                                confirmText: "Oui, envoyer",
                                                                cancelText: "Non, annuler",
                                                                variant: "info"
                                                            })
                                                            if (!ok) return
                                                        }
                                                        const pdfBase64 = (await generateFacturePDF(facture, companySettings, true)) as string
                                                        // @ts-ignore
                                                        const res = await sendFactureEmail(facture, email, pdfBase64)
                                                        if (res?.success) {
                                                            alert(res.simulated ? "Email simulé (voir console) !" : "Email envoyé !")
                                                        } else {
                                                            alert("Erreur : " + res?.error)
                                                        }
                                                    }}
                                                    className="p-2 rounded-lg bg-orange-100 text-orange-600 hover:bg-orange-200 transition-all dark:bg-orange-500/10 dark:text-orange-400 dark:hover:bg-orange-500 hover:text-white"
                                                    title="Envoyer par email"
                                                >
                                                    <Mail size={14} />
                                                </button>
                                                <Link
                                                    href={`/dashboard/factures/${facture.id}/edit`}
                                                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-purple-100 text-purple-600 text-xs font-semibold hover:bg-purple-200 transition-all dark:bg-purple-600/10 dark:text-purple-400 dark:hover:bg-purple-600 hover:text-white"
                                                >
                                                    <Eye size={14} />
                                                    Voir
                                                </Link>
                                                {facture.status === 'brouillon' ? (
                                                    <button
                                                        onClick={() => handleDelete(facture.id)}
                                                        disabled={isProcessing === facture.id}
                                                        className="p-2 rounded-lg bg-red-100 text-red-600 hover:bg-red-200 transition-all dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500 hover:text-white"
                                                        title="Supprimer le brouillon"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                ) : facture.type !== 'avoir' ? (
                                                    <button
                                                        onClick={() => handleCreateAvoir(facture)}
                                                        disabled={isProcessing === facture.id}
                                                        className="p-2 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-500 hover:text-white transition-all dark:bg-rose-500/10 dark:text-rose-400"
                                                        title="Facture émise verrouillée : créer un avoir"
                                                    >
                                                        <RotateCcw size={14} />
                                                    </button>
                                                ) : null}
                                            </>
                                        )}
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
        </div>
    )
}
