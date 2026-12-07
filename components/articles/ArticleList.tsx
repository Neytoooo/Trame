'use client'

import { useState, useEffect, useRef } from 'react'
import { createClient } from '@/utils/supabase/client'
import { Search, Package, Hammer, Truck, Layers, Box, Edit, Trash2 } from 'lucide-react'
import { usePersistentViewMode } from '@/hooks/usePersistentViewMode'
import ViewToggle from '@/components/ui/ViewToggle'
import TradeBadge from '@/components/ui/TradeBadge'
import { DataTableShell, TABLE_STYLES } from '@/components/ui/DataTable'
import { useRouter } from 'next/navigation'
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll'
import { fetchArticlesAction, deleteArticleAction } from '@/app/actions/articles'
import { useConfirm } from '@/components/ui/ConfirmProvider'
import ArticleModal from '@/components/dashboard/ArticleModal'

interface ArticleListProps {
    initialArticles: any[]
}

const METIERS = [
    'TOUS',
    'RAVALEMENT',
    'ÉCHAFAUDAGE',
    'PRÉPARATION',
    'COUVERTURE',
    'MENUISERIE',
    'ÉLECTRICITÉ',
    'PLOMBERIE',
    'PEINTURE',
]

export default function ArticleList({ initialArticles }: ArticleListProps) {
    const router = useRouter()
    const confirm = useConfirm()
    const [viewMode, setViewMode] = usePersistentViewMode('view-mode-articles', 'list')
    const [selectedMetier, setSelectedMetier] = useState('TOUS')
    const [editingArticle, setEditingArticle] = useState<any | null>(null)
    const loadMoreRef = useRef<HTMLDivElement>(null)

    const {
        data: articles,
        setData: setArticles,
        hasMore,
        isLoading,
        loadMore,
        searchQuery,
        setSearchQuery,
    } = useInfiniteScroll({
        fetchAction: fetchArticlesAction,
        initialData: initialArticles,
        limit: 20,
    })

    // Realtime subscription on articles
    useEffect(() => {
        const supabase = createClient()
        const channel = supabase
            .channel('realtime-articles-library')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'articles' }, (payload) => {
                if (payload.eventType === 'INSERT') {
                    setArticles((prev) =>
                        prev.some((a: any) => a.id === payload.new.id) ? prev : [payload.new, ...prev]
                    )
                } else if (payload.eventType === 'UPDATE') {
                    setArticles((prev) =>
                        prev.map((a: any) => (a.id === payload.new.id ? payload.new : a))
                    )
                } else if (payload.eventType === 'DELETE') {
                    setArticles((prev) => prev.filter((a: any) => a.id !== payload.old.id))
                }
                router.refresh()
            })
            .subscribe()

        return () => {
            supabase.removeChannel(channel)
        }
    }, [router, setArticles])

    // Infinite scroll IntersectionObserver
    useEffect(() => {
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries[0].isIntersecting && hasMore && !isLoading) {
                    loadMore()
                }
            },
            { rootMargin: '120px' }
        )

        if (loadMoreRef.current) {
            observer.observe(loadMoreRef.current)
        }

        return () => observer.disconnect()
    }, [hasMore, isLoading, loadMore, viewMode])

    const getCategoryMeta = (category: string) => {
        switch (category) {
            case 'main_doeuvre':
                return {
                    icon: <Hammer size={15} />,
                    badgeClass:
                        'bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 border-purple-100 dark:border-purple-900/50',
                }
            case 'engin':
                return {
                    icon: <Truck size={15} />,
                    badgeClass:
                        'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border-amber-100 dark:border-amber-900/50',
                }
            case 'ouvrage':
                return {
                    icon: <Layers size={15} />,
                    badgeClass:
                        'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-900/50',
                }
            case 'fourniture':
                return {
                    icon: <Package size={15} />,
                    badgeClass:
                        'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border-indigo-100 dark:border-indigo-900/50',
                }
            default:
                return {
                    icon: <Box size={15} />,
                    badgeClass:
                        'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700',
                }
        }
    }

    const handleDelete = async (id: string) => {
        const isConfirmed = await confirm({
            title: 'Supprimer cet article ?',
            message: "Cette action est irréversible. L'article sera retiré de la bibliothèque.",
            confirmText: 'Oui, supprimer',
            cancelText: 'Annuler',
            variant: 'danger',
        })
        if (!isConfirmed) return

        setArticles((prev) => prev.filter((a: any) => a.id !== id))
        const res = await deleteArticleAction(id)
        if (!res?.success) {
            alert(res?.error || 'Erreur lors de la suppression')
            router.refresh()
        }
    }

    const filteredArticles = articles.filter((a: any) => {
        if (selectedMetier === 'TOUS') return true
        const matchSupplier = a.supplier?.toUpperCase().includes(selectedMetier)
        const matchName = a.name?.toUpperCase().includes(selectedMetier)
        return matchSupplier || matchName
    })

    const fmtEur = (val: number) =>
        `${val.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

    return (
        <div className="h-full flex flex-col overflow-hidden">
            {/* Barre de recherche et toggle vue (Fixed) */}
            <div className="flex flex-col md:flex-row gap-3 justify-between items-start md:items-center rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#131B2A] mb-3 shrink-0">
                <div className="relative flex-1 w-full md:max-w-md">
                    <Search
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                        size={17}
                    />
                    <input
                        type="text"
                        placeholder="Rechercher référence, ouvrage, prestation (ex: RAV D2, Échafaudage...)"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-slate-800 dark:bg-[#0E1524] dark:text-white dark:placeholder-slate-500"
                    />
                </div>
                <ViewToggle viewMode={viewMode} onChange={setViewMode} />
            </div>

            {/* Onglets Filtres Métier BTP */}
            <div className="flex items-center gap-2 overflow-x-auto pb-3 shrink-0 no-scrollbar">
                {METIERS.map((m) => (
                    <button
                        key={m}
                        onClick={() => setSelectedMetier(m)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                            selectedMetier === m
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50 dark:bg-[#131B2A] dark:text-slate-300 dark:border-slate-800 dark:hover:bg-[#1A2438]'
                        }`}
                    >
                        {m}
                    </button>
                ))}
            </div>

            {/* Contenu scrollable — identique à Devis, Factures, Clients, Chantiers */}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pb-6 space-y-4">
                {filteredArticles.length === 0 && !isLoading ? (
                    <div className="flex flex-col items-center justify-center rounded-[22px] border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B2A] py-14 text-slate-400 dark:text-slate-500 text-sm">
                        <Package size={28} className="mb-2 opacity-40" />
                        <p className="font-semibold text-slate-700 dark:text-slate-300">
                            Aucun article trouvé pour ce filtre
                        </p>
                    </div>
                ) : viewMode === 'list' ? (
                    <DataTableShell>
                        <table className={TABLE_STYLES.table}>
                            <thead className={TABLE_STYLES.thead}>
                                <tr>
                                    <th className={TABLE_STYLES.th}>Article & Référence</th>
                                    <th className={TABLE_STYLES.th}>Famille / Métier</th>
                                    <th className={`${TABLE_STYLES.th} text-center`}>Unité</th>
                                    <th className={`${TABLE_STYLES.th} text-right`}>P.V. HT</th>
                                    <th className={`${TABLE_STYLES.th} text-right text-indigo-600 dark:text-indigo-400`}>
                                        TTC 10%
                                    </th>
                                    <th className={`${TABLE_STYLES.th} text-right`}>TTC 20%</th>
                                    <th className={`${TABLE_STYLES.th} text-right`}>Déboursé</th>
                                    <th className={`${TABLE_STYLES.th} text-right`}>Actions</th>
                                </tr>
                            </thead>
                            <tbody className={TABLE_STYLES.tbody}>
                                {filteredArticles.map((article: any) => {
                                    const nameParts = (article.name || '').split('\n')
                                    const designation = nameParts[0] || 'Sans nom'
                                    const complement = nameParts[1] || ''
                                    const priceHT = Number(article.price_ht) || 0
                                    const ttc10 = priceHT * 1.1
                                    const ttc20 = priceHT * 1.2
                                    const costHT = Number(article.cost_ht) || 0
                                    const cat = getCategoryMeta(article.category)

                                    return (
                                        <tr key={article.id} className={TABLE_STYLES.tr}>
                                            <td className={TABLE_STYLES.td}>
                                                <div className="flex items-center gap-3">
                                                    <div className={`${TABLE_STYLES.iconBadge} ${cat.badgeClass}`}>
                                                        {cat.icon}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="font-bold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors truncate max-w-[320px]">
                                                            {designation}
                                                        </p>
                                                        <div className="flex items-center gap-2 mt-0.5">
                                                            <span className={TABLE_STYLES.refPill}>
                                                                {article.reference || 'REF-N/A'}
                                                            </span>
                                                            {complement && (
                                                                <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate max-w-[180px]">
                                                                    {complement}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className={TABLE_STYLES.td}>
                                                <TradeBadge trade={article.supplier || article.category} />
                                            </td>
                                            <td className={`${TABLE_STYLES.td} text-center font-mono text-xs text-slate-500 dark:text-slate-400`}>
                                                {article.unit || 'u'}
                                            </td>
                                            <td className={`${TABLE_STYLES.td} text-right`}>
                                                <span className={TABLE_STYLES.amount}>{fmtEur(priceHT)}</span>
                                            </td>
                                            <td className={`${TABLE_STYLES.td} text-right`}>
                                                <span className="font-mono font-bold text-[13px] text-indigo-600 dark:text-indigo-400 tabular-nums">
                                                    {fmtEur(ttc10)}
                                                </span>
                                            </td>
                                            <td className={`${TABLE_STYLES.td} text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums`}>
                                                {fmtEur(ttc20)}
                                            </td>
                                            <td className={`${TABLE_STYLES.td} text-right font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums`}>
                                                {fmtEur(costHT)}
                                            </td>
                                            <td className={`${TABLE_STYLES.td} text-right`}>
                                                <div className="flex items-center justify-end gap-1">
                                                    <button
                                                        onClick={() => setEditingArticle(article)}
                                                        className={`${TABLE_STYLES.actionBtn} text-slate-500 dark:text-slate-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 hover:text-indigo-600 dark:hover:text-indigo-400`}
                                                        title="Modifier l'article"
                                                    >
                                                        <Edit size={15} />
                                                    </button>
                                                    <button
                                                        onClick={() => handleDelete(article.id)}
                                                        className={`${TABLE_STYLES.actionBtn} text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600`}
                                                        title="Supprimer l'article"
                                                    >
                                                        <Trash2 size={15} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </DataTableShell>
                ) : (
                    // GRID VIEW (Unified Bento Cards)
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {filteredArticles.map((article: any) => {
                            const nameParts = (article.name || '').split('\n')
                            const designation = nameParts[0] || 'Sans nom'
                            const complement = nameParts[1] || ''
                            const priceHT = Number(article.price_ht) || 0
                            const costHT = Number(article.cost_ht) || 0
                            const cat = getCategoryMeta(article.category)

                            return (
                                <div
                                    key={article.id}
                                    className="group relative overflow-hidden rounded-[22px] border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-5 shadow-[0_6px_24px_rgba(15,23,42,0.04)] dark:shadow-none transition-all hover:border-indigo-400 dark:hover:border-indigo-500 hover:shadow-md flex flex-col justify-between"
                                >
                                    <div>
                                        <div className="flex items-start justify-between gap-3 mb-3">
                                            <div className={`${TABLE_STYLES.iconBadge} ${cat.badgeClass}`}>
                                                {cat.icon}
                                            </div>
                                            <TradeBadge trade={article.supplier || article.category} />
                                        </div>

                                        <h3 className="font-bold text-slate-900 dark:text-white text-sm leading-snug line-clamp-2 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                                            {designation}
                                        </h3>
                                        {complement && (
                                            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 line-clamp-1">
                                                {complement}
                                            </p>
                                        )}
                                        <div className="mt-2.5">
                                            <span className={TABLE_STYLES.refPill}>
                                                {article.reference || 'REF-N/A'}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-100 dark:border-slate-800/80">
                                        <div>
                                            <span className="font-mono font-black text-base text-slate-900 dark:text-white">
                                                {fmtEur(priceHT)}
                                            </span>
                                            <span className="text-xs text-slate-400 ml-1">
                                                / {article.unit || 'u'}
                                            </span>
                                            <span className="block text-[10px] font-mono text-slate-400 mt-0.5">
                                                Déboursé : {fmtEur(costHT)}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-1">
                                            <button
                                                onClick={() => setEditingArticle(article)}
                                                className={`${TABLE_STYLES.actionBtn} text-slate-500 dark:text-slate-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 hover:text-indigo-600 dark:hover:text-indigo-400`}
                                                title="Modifier"
                                            >
                                                <Edit size={15} />
                                            </button>
                                            <button
                                                onClick={() => handleDelete(article.id)}
                                                className={`${TABLE_STYLES.actionBtn} text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600`}
                                                title="Supprimer"
                                            >
                                                <Trash2 size={15} />
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                )}

                {/* Sentinel Infinite Scroll */}
                {(hasMore || isLoading) && (
                    <div ref={loadMoreRef} className="h-10 w-full flex items-center justify-center p-4">
                        {isLoading && (
                            <div className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
                        )}
                    </div>
                )}
            </div>

            {/* Modal de Modification d'Article */}
            {editingArticle && (
                <ArticleModal
                    isOpen={!!editingArticle}
                    onClose={() => setEditingArticle(null)}
                    articleToEdit={editingArticle}
                />
            )}
        </div>
    )
}
