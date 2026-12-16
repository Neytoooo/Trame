'use client'

import { useState, useMemo } from 'react'
import { X, Search, Package, Hammer, Plus, Truck, Layers } from 'lucide-react'
import VirtualizedList from '@/components/ui/VirtualizedList'
import { BTP_PRESTATIONS_CATALOG } from '@/lib/btpCatalog'
import { matchesMultiWordQuery } from '@/lib/searchUtils'

// On définit le type Article pour TypeScript
type Article = {
    id: string
    name: string
    category: string
    price_ht: number
    unit: string
    reference?: string
    supplier?: string
    tva?: number
    cost_ht?: number
}

const CATEGORY_PILLS = [
    { label: 'Tous', value: 'all' },
    { label: 'Ouvrages', value: 'ouvrage' },
    { label: 'Fournitures', value: 'fourniture' },
    { label: "Main d'œuvre", value: 'main_doeuvre' },
    { label: 'Engins', value: 'engin' },
]

export default function ArticleSelector({
    isOpen,
    onClose,
    articles,
    onSelect
}: {
    isOpen: boolean
    onClose: () => void
    articles: Article[]
    onSelect: (article: Article) => void
}) {
    const [search, setSearch] = useState('')
    const [categoryFilter, setCategoryFilter] = useState('all')

    // Si articles est vide, utiliser le catalogue BTP pro par défaut
    const pool = useMemo(
        () =>
            articles && articles.length > 0
                ? articles
                : BTP_PRESTATIONS_CATALOG.map((a, idx) => ({
                      id: `btp_cat_${idx}`,
                      name: `${a.name}\n${a.complement}`,
                      category: a.category,
                      unit: a.unit,
                      price_ht: a.price_ht,
                      reference: a.reference,
                      supplier: `${a.metier} - ${a.famille}`,
                      tva: a.tva,
                      cost_ht: a.cost_ht,
                  })),
        [articles]
    )

    // Filtrage multi-mots insensible aux accents + catégorie
    const filteredArticles = useMemo(
        () =>
            pool.filter((a) => {
                if (categoryFilter !== 'all' && a.category !== categoryFilter) return false
                return matchesMultiWordQuery(
                    [a.name, a.reference, a.supplier, a.category, a.unit, a.price_ht],
                    search
                )
            }),
        [pool, search, categoryFilter]
    )

    const handleSelect = (article: Article) => {
        onSelect(article)
        onClose()
    }

    if (!isOpen) return null

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

            {/* Fenêtre */}
            <div className="relative flex h-[620px] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-gray-900 shadow-2xl animate-in zoom-in-95 duration-200">

                {/* Header avec Recherche et Filtres */}
                <div className="border-b border-white/10 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                            <h3 className="text-lg font-semibold text-white">Sélectionner un ouvrage</h3>
                            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-white/10 text-gray-300">
                                {filteredArticles.length} résultat{filteredArticles.length > 1 ? 's' : ''}
                            </span>
                        </div>
                        <button onClick={onClose}><X className="text-gray-400 hover:text-white" /></button>
                    </div>
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                        <input
                            type="text"
                            placeholder="Rechercher par nom, référence, métier, unité (ex: échafaudage, RAV D2, m²)..."
                            autoFocus
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="w-full rounded-xl border border-white/10 bg-white/5 py-2 pl-10 pr-9 text-sm text-white placeholder-gray-500 focus:border-blue-500 focus:outline-none"
                        />
                        {search && (
                            <button
                                type="button"
                                onClick={() => setSearch('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                            >
                                <X size={15} />
                            </button>
                        )}
                    </div>
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        {CATEGORY_PILLS.map((cat) => (
                            <button
                                key={cat.value}
                                type="button"
                                onClick={() => setCategoryFilter(cat.value)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                                    categoryFilter === cat.value
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white'
                                }`}
                            >
                                {cat.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Liste des articles */}
                <div className="flex-1 min-h-0 bg-gray-900">
                    {filteredArticles.length === 0 ? (
                        <div className="py-10 text-center text-gray-500 space-y-2">
                            <p className="text-sm font-medium text-gray-400">Aucun article trouvé.</p>
                            {(search || categoryFilter !== 'all') && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSearch('')
                                        setCategoryFilter('all')
                                    }}
                                    className="text-xs font-semibold text-blue-400 hover:underline"
                                >
                                    Réinitialiser la recherche
                                </button>
                            )}
                        </div>
                    ) : (
                        <VirtualizedList
                            items={filteredArticles}
                            renderItem={(article: Article) => (
                                <div className="px-2 py-1" key={article.id}>
                                    <button
                                        onClick={() => handleSelect(article)}
                                        className="group flex w-full items-center justify-between rounded-lg p-3 text-left hover:bg-blue-600/10 hover:border-blue-500/20 border border-transparent transition-all h-full"
                                    >
                                        <div className="flex items-center gap-3 min-w-0 flex-1 pr-4">
                                            <div className={`flex h-8 w-8 items-center justify-center rounded-lg shrink-0 ${
                                                article.category === 'main_doeuvre'
                                                    ? 'bg-purple-500/20 text-purple-400'
                                                    : article.category === 'engin'
                                                      ? 'bg-amber-500/20 text-amber-400'
                                                      : article.category === 'ouvrage'
                                                        ? 'bg-emerald-500/20 text-emerald-400'
                                                        : 'bg-blue-500/20 text-blue-400'
                                            }`}>
                                                {article.category === 'main_doeuvre' ? (
                                                    <Hammer size={16} />
                                                ) : article.category === 'engin' ? (
                                                    <Truck size={16} />
                                                ) : article.category === 'ouvrage' ? (
                                                    <Layers size={16} />
                                                ) : (
                                                    <Package size={16} />
                                                )}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2">
                                                    {article.reference && (
                                                        <span className="text-[11px] font-mono font-semibold text-blue-400 bg-blue-500/10 px-1.5 py-0.5 rounded shrink-0">
                                                            {article.reference}
                                                        </span>
                                                    )}
                                                    <p className="font-medium text-gray-200 group-hover:text-blue-100 truncate">
                                                        {article.name.split('\n')[0]}
                                                    </p>
                                                </div>
                                                {article.name.includes('\n') && (
                                                    <p className="text-xs text-gray-400 group-hover:text-gray-300 truncate italic">
                                                        {article.name.split('\n')[1]}
                                                    </p>
                                                )}
                                                <p className="text-xs text-gray-500 group-hover:text-blue-200/50">
                                                    Unité : {article.unit}
                                                    {article.supplier ? ` · ${article.supplier}` : ''}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-4 shrink-0">
                                            <span className="font-bold text-emerald-400">{article.price_ht} €</span>
                                            <Plus className="text-gray-600 group-hover:text-blue-400" size={18} />
                                        </div>
                                    </button>
                                </div>
                            )}
                        />
                    )}
                </div>
            </div>
        </div>
    )
}
