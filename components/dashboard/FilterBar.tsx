'use client'

import { Search, Filter, X, Calendar, User, ArrowUpDown, RotateCcw } from 'lucide-react'
import CustomSelect from '@/components/ui/CustomSelect'
import { DATE_RANGE_OPTIONS } from '@/lib/searchUtils'

interface FilterOption {
    label: string
    value: string
}

interface FilterBarProps {
    onSearchChange: (value: string) => void
    onStatusChange?: (value: string) => void
    onDateRangeChange?: (value: string) => void
    statusOptions?: FilterOption[]
    searchValue: string
    statusValue?: string
    dateRangeValue?: string
    placeholder?: string
    authorValue?: string
    onAuthorChange?: (value: string) => void
    authorOptions?: FilterOption[]
    sortValue?: string
    onSortChange?: (value: string) => void
    sortOptions?: FilterOption[]
    extraFilters?: React.ReactNode
    resultsSummary?: React.ReactNode
    hasActiveFilters?: boolean
    onResetFilters?: () => void
    children?: React.ReactNode
}

export default function FilterBar({
    onSearchChange,
    onStatusChange,
    onDateRangeChange,
    statusOptions,
    searchValue,
    statusValue = 'all',
    dateRangeValue = 'all',
    placeholder = 'Rechercher...',
    authorValue,
    onAuthorChange,
    authorOptions,
    sortValue,
    onSortChange,
    sortOptions,
    extraFilters,
    resultsSummary,
    hasActiveFilters = false,
    onResetFilters,
    children,
}: FilterBarProps) {
    return (
        <div className="space-y-2.5">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
                {/* Search Input */}
                <div className="relative w-full xl:max-w-md">
                    <Search
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                        size={17}
                    />
                    <input
                        type="text"
                        placeholder={placeholder}
                        value={searchValue}
                        onChange={(e) => onSearchChange(e.target.value)}
                        className="w-full rounded-2xl bg-white border border-slate-200/90 pl-10 pr-9 py-2 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all dark:bg-[#131B2A] dark:border-slate-800 dark:text-white dark:placeholder-slate-500 dark:focus:border-indigo-500"
                    />
                    {searchValue && (
                        <button
                            type="button"
                            onClick={() => onSearchChange('')}
                            title="Effacer la recherche"
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-white transition-colors"
                        >
                            <X size={16} />
                        </button>
                    )}
                </div>

                {/* Filters Group */}
                <div className="flex items-center gap-2 flex-wrap">
                    {/* Status Filter */}
                    {onStatusChange && statusOptions && (
                        <CustomSelect
                            value={statusValue}
                            onChange={onStatusChange}
                            options={[
                                { label: 'Tous les statuts', value: 'all' },
                                ...statusOptions,
                            ]}
                            icon={<Filter size={14} className="text-slate-400 shrink-0" />}
                        />
                    )}

                    {/* Extra domain-specific filters (Client, Type, Montant, Catégorie...) */}
                    {extraFilters}

                    {/* Author Filter (Optional) */}
                    {onAuthorChange && authorOptions && (
                        <CustomSelect
                            value={authorValue || 'all'}
                            onChange={onAuthorChange}
                            options={[
                                { label: 'Tous les collaborateurs', value: 'all' },
                                ...authorOptions,
                            ]}
                            icon={<User size={14} className="text-slate-400 shrink-0" />}
                        />
                    )}

                    {/* Date Filter */}
                    {onDateRangeChange && (
                        <CustomSelect
                            value={dateRangeValue}
                            onChange={onDateRangeChange}
                            options={DATE_RANGE_OPTIONS}
                            icon={<Calendar size={14} className="text-slate-400 shrink-0" />}
                        />
                    )}

                    {/* Sort Select */}
                    {onSortChange && sortOptions && (
                        <CustomSelect
                            value={sortValue || sortOptions[0]?.value || 'recent'}
                            onChange={onSortChange}
                            options={sortOptions}
                            icon={<ArrowUpDown size={14} className="text-slate-400 shrink-0" />}
                        />
                    )}
                </div>

                {/* Extra Actions (Children: ViewToggle, Corbeille...) */}
                <div className="xl:ml-auto shrink-0">{children}</div>
            </div>

            {/* Active filters summary & reset bar */}
            {(resultsSummary || (hasActiveFilters && onResetFilters)) && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
                    <div className="text-slate-500 dark:text-slate-400 font-medium">
                        {resultsSummary}
                    </div>
                    {hasActiveFilters && onResetFilters && (
                        <button
                            type="button"
                            onClick={onResetFilters}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 transition-colors"
                        >
                            <RotateCcw size={12} />
                            Réinitialiser les filtres
                        </button>
                    )}
                </div>
            )}
        </div>
    )
}
