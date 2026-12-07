'use client'

import { useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import { FileCheck, Search, MoreVertical, Eye, User, MapPin, Calendar, Clock, Download, Mail, Trash2, RotateCcw, AlertTriangle } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { generateFacturePDF } from '@/utils/generatePdf'
import { sendFactureEmail } from '@/app/actions/email'
import { deleteFacture, deleteFacturePermanently, restoreFacture } from '@/app/actions/factures'
import FilterBar from '@/components/dashboard/FilterBar'
import ViewToggle from '@/components/ui/ViewToggle'
import { usePersistentViewMode } from '@/hooks/usePersistentViewMode'
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll'
import { fetchFacturesAction } from '@/app/actions/factures'
import StatusBadge from '@/components/ui/StatusBadge'
import { DataTableShell, TABLE_STYLES } from '@/components/ui/DataTable'
import { useConfirm } from '@/components/ui/ConfirmProvider'

export default function FactureList({ initialFactures, companySettings }: { initialFactures: any[], companySettings: any }) {
    const confirm = useConfirm()
    const [viewMode, setViewMode] = usePersistentViewMode('view-mode-factures', 'grid')
    const [statusFilter, setStatusFilter] = useState('all')
    const [dateFilter, setDateFilter] = useState('all')
    const [showHistory, setShowHistory] = useState(false)
    const [isProcessing, setIsProcessing] = useState<string | null>(null) // ID being processed
    const router = useRouter()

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
        limit: 10
    })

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

    // Helper for date filtering
    const isWithinDateRange = (dateString: string, range: string) => {
        if (range === 'all') return true
        const date = new Date(dateString)
        const now = new Date()

        if (range === 'this_month') {
            return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear()
        }
        if (range === 'last_month') {
            const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
            return date.getMonth() === lastMonth.getMonth() && date.getFullYear() === lastMonth.getFullYear()
        }
        if (range === 'last_3_months') {
            const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, 1)
            return date >= threeMonthsAgo
        }
        if (range === 'this_year') {
            return date.getFullYear() === now.getFullYear()
        }
        return true
    }

    const filteredFactures = facturesList.filter((facture: any) => {
        // 1. History Mode
        if ((showHistory && !facture.deleted_at) || (!showHistory && facture.deleted_at)) return false

        // 2. Search Term (Handled server-side, local checks for relation strings since search focuses on ref)
        // Let's do a fallback filter if they loaded more locally.
        const matchesSearch =
            facture.reference?.toLowerCase().includes(searchQuery.toLowerCase()) ||
            facture.chantiers?.clients?.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (facture.chantiers?.clients === null && "client supprimé".includes(searchQuery.toLowerCase()))
        
        if (!matchesSearch) return false

        // 3. Status Filter
        if (statusFilter !== 'all' && facture.status !== statusFilter) return false

        // 4. Date Filter
        if (!isWithinDateRange(facture.date_emission, dateFilter)) return false

        return true
    })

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
        let res
        if (permanent) {
            res = await deleteFacturePermanently(id)
        } else {
            res = await deleteFacture(id)
        }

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
            {/* FilterBar & Corbeille (Fixed) */}
            <div className="shrink-0 space-y-4 pb-4">
                <FilterBar
                    placeholder="Rechercher une facture..."
                    searchValue={searchQuery}
                    onSearchChange={setSearchQuery}
                    statusValue={statusFilter}
                    onStatusChange={setStatusFilter}
                    dateRangeValue={dateFilter}
                    onDateRangeChange={setDateFilter}
                    statusOptions={[
                        { label: 'En Attente', value: 'en_attente' },
                        { label: 'Payée', value: 'payee' },
                        { label: 'En Retard', value: 'retard' }
                    ]}
                >
                    <div className="flex items-center gap-2">
                        <ViewToggle viewMode={viewMode} onChange={setViewMode} />
                        <button
                            onClick={() => setShowHistory(!showHistory)}
                            className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all border text-xs font-semibold ${showHistory ? 'bg-amber-100 border-amber-200 text-amber-700 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-400' : 'bg-white border-slate-200/90 text-slate-600 hover:bg-slate-50 dark:bg-[#131B2A] dark:border-slate-800 dark:text-slate-300 dark:hover:bg-[#1A2438]'}`}
                        >
                            <Trash2 size={16} />
                            {showHistory ? 'Masquer' : 'Corbeille'}
                        </button>
                    </div>
                </FilterBar>

                {/* Banner Corbeille */}
                {showHistory && (
                    <div className="flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 p-4 text-amber-800 dark:bg-amber-950/40 dark:border-amber-900/50 dark:text-amber-300 text-xs font-medium">
                        <AlertTriangle size={18} />
                        <p>Vous visualisez les factures supprimées. Elles seront effacées définitivement après 30 jours.</p>
                    </div>
                )}
            </div>

            {/* Scrollable Container (Only content scrolls) */}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pb-6 space-y-4">
                {/* Grid / List via viewMode */}
                {viewMode === 'list' ? (
                    // TABLE VIEW (Unified KOTA DataTable)
                    <DataTableShell>
                        <table className={TABLE_STYLES.table}>
                            <thead className={TABLE_STYLES.thead}>
                                <tr>
                                    <th className={TABLE_STYLES.th}>Référence</th>
                                    <th className={TABLE_STYLES.th}>Client</th>
                                    <th className={TABLE_STYLES.th}>Chantier</th>
                                    <th className={TABLE_STYLES.th}>Date d'émission</th>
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
                                                <span className={TABLE_STYLES.refPill}>{facture.reference || 'Sans Ref'}</span>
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
                                                            title="Télécharger PDF"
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
                                                        <button
                                                            onClick={() => handleDelete(facture.id)}
                                                            className={`${TABLE_STYLES.actionBtn} text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600`}
                                                            title="Mettre à la corbeille"
                                                        >
                                                            <Trash2 size={15} />
                                                        </button>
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
                                </div>
                                <StatusBadge status={facture.status || 'en_attente'} />
                            </div>

                            {/* Info Client & Chantier */}
                            <div className="space-y-2.5 mb-6 text-xs font-medium">
                                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                                    <User size={13} className="text-slate-400 dark:text-slate-500" />
                                    <span className={facture.chantiers?.clients ? "font-semibold" : "text-rose-500 italic"}>
                                        {facture.chantiers?.clients?.name || 'Client supprimé'}
                                    </span>
                                </div>
                                <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                                    <MapPin size={13} className="text-slate-400 dark:text-slate-500" />
                                    <span className="truncate">{facture.chantiers?.name || 'Chantier inconnu'}</span>
                                </div>
                                <div className="flex items-center gap-2 text-slate-400 dark:text-slate-500">
                                    <Calendar size={13} />
                                    <span>Émise le : {new Date(facture.date_emission).toLocaleDateString()}</span>
                                </div>
                            </div>

                            {/* Actions Footer */}
                            <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800/80">
                                <span className="font-black text-slate-900 dark:text-white text-lg">
                                    {facture.total_ttc ? `${Number(facture.total_ttc).toFixed(2)} €` : '-'}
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
                                                title="Télécharger PDF"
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
                                            <button
                                                onClick={() => handleDelete(facture.id)}
                                                disabled={isProcessing === facture.id}
                                                className="p-2 rounded-lg bg-red-100 text-red-600 hover:bg-red-200 transition-all dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500 hover:text-white"
                                                title="Mettre à la corbeille"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
            
            {filteredFactures.length === 0 && (
                <div className="col-span-full py-12 text-center text-gray-500 dark:text-gray-400">
                    {showHistory ? "La corbeille est vide." : "Aucune facture trouvée avec ces filtres."}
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
