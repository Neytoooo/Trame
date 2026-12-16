'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import { createClient } from '@/utils/supabase/client'
import { Package, Hammer, Truck, Layers, Box, Edit, Trash2, Tag, Ruler, Euro, RotateCcw } from 'lucide-react'
import { usePersistentViewMode } from '@/hooks/usePersistentViewMode'
import ViewToggle from '@/components/ui/ViewToggle'
import TradeBadge from '@/components/ui/TradeBadge'
import { DataTableShell, TABLE_STYLES } from '@/components/ui/DataTable'
import { useRouter } from 'next/navigation'
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll'
import { fetchArticlesAction, deleteArticleAction } from '@/app/actions/articles'
import { useConfirm } from '@/components/ui/ConfirmProvider'
import ArticleModal from '@/components/dashboard/ArticleModal'
import FilterBar from '@/components/dashboard/FilterBar'
import CustomSelect from '@/components/ui/CustomSelect'
import {
    ARTICLE_PRICE_RANGE_OPTIONS,
    matchesArticlePriceRange,
    matchesMultiWordQuery,
    normalizeSearchText,
} from '@/lib/searchUtils'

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

const CATEGORY_OPTIONS = [
    { label: 'Toutes les catégories', value: 'all' },
    { label: 'Ouvrage', value: 'ouvrage' },
    { label: 'Fourniture', value: 'fourniture' },
    { label: "Main d'œuvre", value: 'main_doeuvre' },
    { label: 'Engin', value: 'engin' },
]

const SORT_OPTIONS = [
    { label: 'Plus récents', value: 'recent' },
    { label: 'Nom A → Z', value: 'name_asc' },
    { label: 'Référence A → Z', value: 'ref_asc' },
    { label: 'Prix HT croissant', value: 'price_asc' },
    { label: 'Prix HT décroissant', value: 'price_desc' },
]

function articleMatchesMetier(article: any, metier: string): boolean {
    if (metier === 'TOUS') return true
    const needle = normalizeSearchText(metier)
    const haystack = normalizeSearchText(`${article.supplier || ''} ${article.name || ''} ${article.reference || ''}`)
    return haystack.includes(needle)
}

export default function ArticleList({ initialArticles }: ArticleListProps) {
    const router = useRouter()
    const confirm = useConfirm()
    const [viewMode, setViewMode] = usePersistentViewMode('view-mode-articles', 'list')
    const [selectedMetier, setSelectedMetier] = useState('TOUS')
    const [categoryFilter, setCategoryFilter] = useState('all')
    const [unitFilter, setUnitFilter] = useState('all')
    const [priceFilter, setPriceFilter] = useState('all')
    const [sortBy, setSortBy] = useState('recent')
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
        limit: 50,
    })

    // Support direct ?q= link from global search
    useEffect(() => {
        if (typeof window === 'undefined') return
        const q = new URLSearchParams(window.location.search).get('q')
        if (q) setSearchQuery(q)
    }, [setSearchQuery])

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

    const unitOptions = useMemo(() => {
        const units = new Set<string>()
        articles.forEach((a: any) => {
            if (a.unit && String(a.unit).trim()) {
                units.add(String(a.unit).trim())
            }
        })
        return Array.from(units)
            .sort((a, b) => a.localeCompare(b, 'fr'))
            .map((u) => ({ label: `Unité : ${u}`, value: u }))
    }, [articles])

    // Filter everything EXCEPT métier first so métier tabs display accurate counts
    const baseFilteredArticles = useMemo(() => {
        return articles.filter((a: any) => {
            if (
                searchQuery.trim() &&
                !matchesMultiWordQuery(
                    [a.name, a.reference, a.supplier, a.category, a.unit, a.price_ht],
                    searchQuery
                )
            ) {
                return false
            }

            if (categoryFilter !== 'all' && a.category !== categoryFilter) return false

            if (unitFilter !== 'all' && (a.unit || '').trim() !== unitFilter) return false

            if (!matchesArticlePriceRange(Number(a.price_ht || 0), priceFilter)) return false

            return true
        })
    }, [articles, searchQuery, categoryFilter, unitFilter, priceFilter])

    const metierCounts = useMemo(() => {
        const counts: Record<string, number> = {}
        METIERS.forEach((m) => {
            counts[m] =
                m === 'TOUS'
                    ? baseFilteredArticles.length
                    : baseFilteredArticles.filter((a: any) => articleMatchesMetier(a, m)).length
        })
        return counts
    }, [baseFilteredArticles])

    const filteredArticles = useMemo(() => {
        const list =
            selectedMetier === 'TOUS'
                ? baseFilteredArticles
                : baseFilteredArticles.filter((a: any) => articleMatchesMetier(a, selectedMetier))

        if (sortBy === 'recent') return list

        return [...list].sort((a: any, b: any) => {
            switch (sortBy) {
                case 'name_asc':
                    return (a.name || '').localeCompare(b.name || '', 'fr')
                case 'ref_asc':
                    return (a.reference || 'zzz').localeCompare(b.reference || 'zzz', 'fr')
                case 'price_asc':
                    return (Number(a.price_ht) || 0) - (Number(b.price_ht) || 0)
                case 'price_desc':
                    return (Number(b.price_ht) || 0) - (Number(a.price_ht) || 0)
                default:
                    return 0
            }
        })
    }, [baseFilteredArticles, selectedMetier, sortBy])

    const hasActiveFilters =
        Boolean(searchQuery.trim()) ||
        selectedMetier !== 'TOUS' ||
        categoryFilter !== 'all' ||
        unitFilter !== 'all' ||
        priceFilter !== 'all' ||
        sortBy !== 'recent'

    const resetFilters = () => {
        setSearchQuery('')
        setSelectedMetier('TOUS')
        setCategoryFilter('all')
        setUnitFilter('all')
        setPriceFilter('all')
        setSortBy('recent')
    }

    const fmtEur = (val: number) =>
        `${val.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

    return (
        <div className="h-full flex flex-col overflow-hidden">
            {/* Barre de recherche, filtres et toggle vue (Fixed) */}
            <div className="shrink-0 space-y-3 pb-3">
                <FilterBar
                    placeholder="Rechercher référence, ouvrage, prestation, métier (ex: RAV D2, échafaudage...)"
                    searchValue={searchQuery}
                    onSearchChange={setSearchQuery}
                    sortValue={sortBy}
                    onSortChange={setSortBy}
                    sortOptions={SORT_OPTIONS}
                    hasActiveFilters={hasActiveFilters}
                    onResetFilters={resetFilters}
                    resultsSummary={
                        <span>
                            <strong className="text-slate-800 dark:text-white">{filteredArticles.length}</strong>{' '}
                            article{filteredArticles.length > 1 ? 's' : ''} trouvé{filteredArticles.length > 1 ? 's' : ''}
                            {selectedMetier !== 'TOUS' && (
                                <span className="ml-1 text-indigo-600 dark:text-indigo-400">
                                    · {selectedMetier}
                                </span>
                            )}
                        </span>
                    }
                    extraFilters={
                        <>
                            <CustomSelect
                                value={categoryFilter}
                                onChange={setCategoryFilter}
                                options={CATEGORY_OPTIONS}
                                icon={<Tag size={14} className="text-slate-400 shrink-0" />}
                            />
                            {unitOptions.length > 0 && (
                                <CustomSelect
                                    value={unitFilter}
                                    onChange={setUnitFilter}
                                    options={[{ label: 'Toutes les unités', value: 'all' }, ...unitOptions]}
                                    icon={<Ruler size={14} className="text-slate-400 shrink-0" />}
                                />
                            )}
                            <CustomSelect
                                value={priceFilter}
                                onChange={setPriceFilter}
                                options={ARTICLE_PRICE_RANGE_OPTIONS}
                                icon={<Euro size={14} className="text-slate-400 shrink-0" />}
                            />
                        </>
                    }
                >
                    <ViewToggle viewMode={viewMode} onChange={setViewMode} />
                </FilterBar>

                {/* Onglets Filtres Métier BTP avec compteurs en direct */}
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                    {METIERS.map((m) => {
                        const count = metierCounts[m] || 0
                        const isActive = selectedMetier === m
                        return (
                            <button
                                key={m}
                                type="button"
                                onClick={() => setSelectedMetier(m)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                                    isActive
                                        ? 'bg-indigo-600 text-white shadow-xs'
                                        : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50 dark:bg-[#131B2A] dark:text-slate-300 dark:border-slate-800 dark:hover:bg-[#1A2438]'
                                }`}
                            >
                                <span>{m}</span>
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
            </div>

            {/* Contenu scrollable */}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pb-6 space-y-4">
                {filteredArticles.length === 0 && !isLoading ? (
                    <div className="flex flex-col items-center justify-center rounded-[22px] border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B2A] py-14 px-6 text-center text-slate-400 dark:text-slate-500 text-sm">
                        <Package size={28} className="mb-2 opacity-40" />
                        <p className="font-bold text-slate-700 dark:text-slate-200">
                            Aucun article trouvé pour ce filtre
                        </p>
                        <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                            Essayez un autre mot-clé, code référence ou réinitialisez les filtres.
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
