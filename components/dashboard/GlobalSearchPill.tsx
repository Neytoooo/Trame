'use client'

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Search, X, FileText, FileCheck, Box, HardHat, Users, Loader2, ArrowRight } from 'lucide-react'
import {
    globalSearchAction,
    type GlobalSearchResponse,
    type GlobalSearchResultItem,
} from '@/app/actions/search'

const EMPTY_RESULTS: GlobalSearchResponse = {
    devis: [],
    factures: [],
    articles: [],
    chantiers: [],
    clients: [],
}

export default function GlobalSearchPill() {
    const router = useRouter()
    const [query, setQuery] = useState('')
    const [isOpen, setIsOpen] = useState(false)
    const [isLoading, setIsLoading] = useState(false)
    const [results, setResults] = useState<GlobalSearchResponse>(EMPTY_RESULTS)
    const containerRef = useRef<HTMLDivElement>(null)
    const inputRef = useRef<HTMLInputElement>(null)
    const reqIdRef = useRef(0)

    // Ctrl+K / Cmd+K shortcut + Escape to close
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault()
                inputRef.current?.focus()
                setIsOpen(true)
            } else if (e.key === 'Escape') {
                setIsOpen(false)
                inputRef.current?.blur()
            }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [])

    // Click outside to close
    useEffect(() => {
        const onClickOutside = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setIsOpen(false)
            }
        }
        document.addEventListener('mousedown', onClickOutside)
        return () => document.removeEventListener('mousedown', onClickOutside)
    }, [])

    // Debounced global search
    useEffect(() => {
        const trimmed = query.trim()
        if (trimmed.length < 2) {
            setResults(EMPTY_RESULTS)
            setIsLoading(false)
            return
        }

        const currentReq = ++reqIdRef.current
        setIsLoading(true)

        const timer = setTimeout(async () => {
            try {
                const res = await globalSearchAction(trimmed)
                if (reqIdRef.current === currentReq) {
                    setResults(res)
                }
            } catch (err) {
                console.error('Global search error:', err)
            } finally {
                if (reqIdRef.current === currentReq) {
                    setIsLoading(false)
                }
            }
        }, 220)

        return () => clearTimeout(timer)
    }, [query])

    const totalResults =
        results.devis.length +
        results.factures.length +
        results.articles.length +
        results.chantiers.length +
        results.clients.length

    const handleSelect = (href: string) => {
        setIsOpen(false)
        setQuery('')
        router.push(href)
    }

    const sections: Array<{
        key: keyof GlobalSearchResponse
        label: string
        icon: React.ReactNode
        viewAllHref: string
        badgeColor: string
    }> = [
        {
            key: 'devis',
            label: 'Devis',
            icon: <FileText size={13} />,
            viewAllHref: `/dashboard/devis?q=${encodeURIComponent(query.trim())}`,
            badgeColor: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/15',
        },
        {
            key: 'factures',
            label: 'Factures',
            icon: <FileCheck size={13} />,
            viewAllHref: `/dashboard/factures?q=${encodeURIComponent(query.trim())}`,
            badgeColor: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/15',
        },
        {
            key: 'articles',
            label: 'Bibliothèque',
            icon: <Box size={13} />,
            viewAllHref: `/dashboard/articles?q=${encodeURIComponent(query.trim())}`,
            badgeColor: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/15',
        },
        {
            key: 'chantiers',
            label: 'Chantiers',
            icon: <HardHat size={13} />,
            viewAllHref: '/dashboard/chantiers',
            badgeColor: 'text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-500/15',
        },
        {
            key: 'clients',
            label: 'Clients',
            icon: <Users size={13} />,
            viewAllHref: '/dashboard/clients',
            badgeColor: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-500/15',
        },
    ]

    return (
        <div className="relative hidden md:block" ref={containerRef}>
            <div
                className={`flex items-center gap-2 bg-white dark:bg-[#131B2A] border rounded-full px-3.5 py-1.5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] backdrop-blur-md text-xs transition-all ${
                    isOpen
                        ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                        : 'border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
            >
                {isLoading ? (
                    <Loader2 size={14} className="text-indigo-500 animate-spin shrink-0" />
                ) : (
                    <Search size={14} className="text-slate-400 dark:text-slate-500 shrink-0" />
                )}
                <input
                    ref={inputRef}
                    type="text"
                    placeholder="Recherche (Ctrl+K)..."
                    value={query}
                    onFocus={() => setIsOpen(true)}
                    onChange={(e) => {
                        setQuery(e.target.value)
                        setIsOpen(true)
                    }}
                    className="bg-transparent border-none outline-none text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 w-28 lg:w-36 focus:w-52 transition-all font-medium"
                />
                {query && (
                    <button
                        type="button"
                        onClick={() => {
                            setQuery('')
                            setResults(EMPTY_RESULTS)
                            inputRef.current?.focus()
                        }}
                        className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
                    >
                        <X size={13} />
                    </button>
                )}
            </div>

            {isOpen && query.trim().length >= 2 && (
                <div className="absolute right-0 mt-2 w-[420px] max-w-[92vw] rounded-2xl bg-white dark:bg-[#131B2A] border border-slate-200 dark:border-slate-800 shadow-2xl shadow-slate-900/15 dark:shadow-black/60 overflow-hidden z-[70] animate-in fade-in slide-in-from-top-1 duration-150">
                    <div className="max-h-[70vh] overflow-y-auto no-scrollbar divide-y divide-slate-100 dark:divide-slate-800/80">
                        {isLoading && totalResults === 0 ? (
                            <div className="p-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                                <Loader2 size={14} className="animate-spin text-indigo-500" />
                                Recherche dans Devis, Factures et Bibliothèque...
                            </div>
                        ) : totalResults === 0 ? (
                            <div className="p-6 text-center">
                                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                                    Aucun résultat pour « {query.trim()} »
                                </p>
                                <p className="text-[11px] text-slate-400 mt-1">
                                    Essayez une référence, un nom de client, un chantier ou un ouvrage.
                                </p>
                            </div>
                        ) : (
                            sections.map((section) => {
                                const items: GlobalSearchResultItem[] = results[section.key]
                                if (items.length === 0) return null

                                return (
                                    <div key={section.key} className="p-2">
                                        <div className="flex items-center justify-between px-2.5 py-1.5">
                                            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                                                {section.icon}
                                                {section.label} ({items.length})
                                            </span>
                                            <Link
                                                href={section.viewAllHref}
                                                onClick={() => setIsOpen(false)}
                                                className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                                            >
                                                Filtrer la liste
                                                <ArrowRight size={10} />
                                            </Link>
                                        </div>
                                        <div className="space-y-0.5">
                                            {items.map((item) => (
                                                <button
                                                    key={`${item.type}-${item.id}`}
                                                    type="button"
                                                    onClick={() => handleSelect(item.href)}
                                                    className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-[#1A2438] text-left transition-colors group"
                                                >
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        <span className={`p-1.5 rounded-lg shrink-0 ${section.badgeColor}`}>
                                                            {section.icon}
                                                        </span>
                                                        <div className="min-w-0">
                                                            <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                                                                {item.title}
                                                            </p>
                                                            {item.subtitle && (
                                                                <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                                                                    {item.subtitle}
                                                                </p>
                                                            )}
                                                        </div>
                                                    </div>
                                                    {item.meta && (
                                                        <span className="shrink-0 font-mono text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                                            {item.meta}
                                                        </span>
                                                    )}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )
                            })
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}
