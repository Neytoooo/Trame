'use client'

import { MapPin, Calendar, ArrowRight, Search, HardHat, Eye } from 'lucide-react'
import Link from 'next/link'
import StatusBadge from '@/components/ui/StatusBadge'
import ViewToggle from '@/components/ui/ViewToggle'
import { DataTableShell, TABLE_STYLES } from '@/components/ui/DataTable'
import { usePersistentViewMode } from '@/hooks/usePersistentViewMode'
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll'
import { fetchChantiersAction } from '@/app/actions/chantiers'
import { useEffect, useRef } from 'react'

export default function ChantiersListClient({ initialChantiers }: { initialChantiers: any[] }) {
    const [viewMode, setViewMode] = usePersistentViewMode('view-mode-chantiers', 'grid')

    const {
        data: chantiers,
        hasMore,
        isLoading,
        loadMore,
        searchQuery,
        setSearchQuery,
    } = useInfiniteScroll({
        fetchAction: fetchChantiersAction,
        initialData: initialChantiers,
        limit: 10,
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
    }, [hasMore, isLoading, loadMore, viewMode])

    const getChantierProgress = (chantier: any) => {
        const nodes = chantier.chantier_nodes || []
        const relevantNodes = nodes.filter(
            (n: any) => n.type !== 'start' && n.action_type !== 'play'
        )
        const totalNodes = relevantNodes.length
        const doneNodes = relevantNodes.filter((n: any) => n.status === 'done').length
        const progress = totalNodes > 0 ? Math.round((doneNodes / totalNodes) * 100) : 0
        return { progress, hasAutomation: totalNodes > 0 }
    }

    return (
        <div className="h-full flex flex-col overflow-hidden">
            {/* Toolbar (Search + ViewToggle) */}
            <div className="shrink-0 pb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                    <Search
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                        size={17}
                    />
                    <input
                        type="text"
                        placeholder="Rechercher un chantier..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B2A] py-2.5 pl-10 pr-4 text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:border-indigo-500 focus:outline-none shadow-xs transition-all"
                    />
                </div>
                <ViewToggle viewMode={viewMode} onChange={setViewMode} />
            </div>

            {/* Content (Scrollable) */}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pb-6 space-y-6">
                {(!chantiers || chantiers.length === 0) && !isLoading ? (
                    <div className="flex flex-col items-center justify-center rounded-[22px] border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B2A] py-14 text-slate-400 dark:text-slate-500 text-sm">
                        <HardHat size={28} className="mb-2 opacity-40" />
                        <p className="font-semibold text-slate-700 dark:text-slate-300">
                            Aucun chantier trouvé
                        </p>
                    </div>
                ) : viewMode === 'list' ? (
                    <DataTableShell>
                        <table className={TABLE_STYLES.table}>
                            <thead className={TABLE_STYLES.thead}>
                                <tr>
                                    <th className={TABLE_STYLES.th}>Chantier</th>
                                    <th className={TABLE_STYLES.th}>Client</th>
                                    <th className={TABLE_STYLES.th}>Localisation</th>
                                    <th className={TABLE_STYLES.th}>Date début</th>
                                    <th className={TABLE_STYLES.th}>Avancement</th>
                                    <th className={`${TABLE_STYLES.th} text-right`}>Statut</th>
                                    <th className={`${TABLE_STYLES.th} text-right`}>Actions</th>
                                </tr>
                            </thead>
                            <tbody className={TABLE_STYLES.tbody}>
                                {chantiers.map((chantier: any) => {
                                    const { progress, hasAutomation } = getChantierProgress(chantier)
                                    return (
                                        <tr key={chantier.id} className={TABLE_STYLES.tr}>
                                            <td className={TABLE_STYLES.td}>
                                                <Link
                                                    href={`/dashboard/chantiers/${chantier.id}`}
                                                    className="flex items-center gap-3"
                                                >
                                                    <div
                                                        className={`${TABLE_STYLES.iconBadge} bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border-indigo-100 dark:border-indigo-900/50`}
                                                    >
                                                        <HardHat size={16} />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="font-bold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors truncate max-w-[260px]">
                                                            {chantier.name}
                                                        </p>
                                                    </div>
                                                </Link>
                                            </td>
                                            <td className={`${TABLE_STYLES.td} font-medium text-slate-800 dark:text-slate-200`}>
                                                {chantier.clients?.name || 'Client non défini'}
                                            </td>
                                            <td className={TABLE_STYLES.td}>
                                                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                                                    <MapPin size={13} className="shrink-0 opacity-70" />
                                                    <span className="truncate max-w-[180px]">
                                                        {chantier.address_line1 || '—'}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className={`${TABLE_STYLES.td} text-xs text-slate-500 dark:text-slate-400 font-mono`}>
                                                {chantier.date_debut
                                                    ? new Date(chantier.date_debut).toLocaleDateString('fr-FR')
                                                    : '—'}
                                            </td>
                                            <td className={TABLE_STYLES.td}>
                                                {hasAutomation ? (
                                                    <div className="flex items-center gap-2.5 min-w-[120px]">
                                                        <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                                            <div
                                                                className={`h-full rounded-full ${
                                                                    progress === 100
                                                                        ? 'bg-emerald-500'
                                                                        : 'bg-gradient-to-r from-blue-600 to-indigo-600'
                                                                }`}
                                                                style={{ width: `${progress}%` }}
                                                            />
                                                        </div>
                                                        <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300 w-9 text-right">
                                                            {progress}%
                                                        </span>
                                                    </div>
                                                ) : (
                                                    <span className="text-xs text-slate-400">—</span>
                                                )}
                                            </td>
                                            <td className={`${TABLE_STYLES.td} text-right`}>
                                                <StatusBadge status={chantier.status || 'etude'} />
                                            </td>
                                            <td className={`${TABLE_STYLES.td} text-right`}>
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <Link
                                                        href={`/dashboard/chantiers/${chantier.id}`}
                                                        className={`${TABLE_STYLES.actionBtn} text-slate-600 dark:text-slate-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 hover:text-indigo-600 dark:hover:text-indigo-400`}
                                                        title="Ouvrir le chantier"
                                                    >
                                                        <Eye size={15} />
                                                    </Link>
                                                </div>
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </DataTableShell>
                ) : (
                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                        {chantiers?.map((chantier: any) => {
                            const { progress, hasAutomation } = getChantierProgress(chantier)

                            return (
                                <Link
                                    key={chantier.id}
                                    href={`/dashboard/chantiers/${chantier.id}`}
                                    className="group relative overflow-hidden rounded-[22px] border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-6 shadow-[0_6px_24px_rgba(15,23,42,0.04)] dark:shadow-none transition-all hover:border-indigo-400 dark:hover:border-indigo-500 hover:shadow-md flex flex-col justify-between"
                                >
                                    <div>
                                        <div className="mb-4 flex justify-between items-start">
                                            <StatusBadge status={chantier.status || 'etude'} />
                                            <div className="h-8 w-8 rounded-full bg-slate-50 dark:bg-[#0E1524] border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-400 group-hover:bg-indigo-600 group-hover:text-white group-hover:border-indigo-600 transition-colors">
                                                <ArrowRight size={15} />
                                            </div>
                                        </div>

                                        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors leading-snug">
                                            {chantier.name}
                                        </h3>
                                        <p className="text-xs text-slate-400 dark:text-slate-500 mb-6 font-medium">
                                            Client :{' '}
                                            <span className="text-slate-700 dark:text-slate-300 font-semibold">
                                                {chantier.clients?.name}
                                            </span>
                                        </p>
                                    </div>

                                    <div>
                                        {hasAutomation && (
                                            <div className="mb-5">
                                                <div className="flex justify-between text-xs mb-1.5 font-medium">
                                                    <span className="text-slate-500 dark:text-slate-400">
                                                        Automatisation
                                                    </span>
                                                    <span
                                                        className={`font-bold ${
                                                            progress === 100
                                                                ? 'text-emerald-600 dark:text-emerald-400'
                                                                : 'text-indigo-600 dark:text-indigo-400'
                                                        }`}
                                                    >
                                                        {progress}%
                                                    </span>
                                                </div>
                                                <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                                    <div
                                                        className={`h-full rounded-full transition-all duration-500 ${
                                                            progress === 100
                                                                ? 'bg-emerald-500'
                                                                : 'bg-gradient-to-r from-blue-600 to-indigo-600'
                                                        }`}
                                                        style={{ width: `${progress}%` }}
                                                    />
                                                </div>
                                            </div>
                                        )}

                                        <div className="flex items-center gap-4 border-t border-slate-100 dark:border-slate-800/80 pt-4 text-xs text-slate-400 dark:text-slate-500 font-medium">
                                            <div className="flex items-center gap-1.5">
                                                <MapPin size={13} />
                                                <span className="truncate max-w-[140px] text-slate-600 dark:text-slate-300">
                                                    {chantier.address_line1 || 'Non renseigné'}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <Calendar size={13} />
                                                <span className="text-slate-600 dark:text-slate-300">
                                                    {chantier.date_debut || '--/--/----'}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </Link>
                            )
                        })}
                    </div>
                )}

                {(hasMore || isLoading) && (
                    <div ref={loadMoreRef} className="h-10 w-full flex items-center justify-center p-4">
                        {isLoading && (
                            <div className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
                        )}
                    </div>
                )}
            </div>
        </div>
    )
}
