'use client'

import React from 'react'

/**
 * Shared KOTA UI-2 Data Table design tokens.
 * Ensures every list view across the application (Devis, Factures, Clients,
 * Chantiers, Bibliothèque, Équipe, Utilisateurs) shares identical geometry,
 * header typography, row density, hover highlights, numeric alignment, and action buttons.
 */
export const TABLE_STYLES = {
    shell:
        'overflow-hidden rounded-[22px] border border-slate-200/80 dark:border-slate-800/90 bg-white dark:bg-[#131B2A] shadow-[0_6px_24px_rgba(15,23,42,0.04)] dark:shadow-[0_6px_24px_rgba(0,0,0,0.22)]',
    accentLine:
        'h-[2px] w-full bg-gradient-to-r from-indigo-500/50 via-blue-500/35 to-transparent',
    table: 'w-full text-left border-collapse',
    thead:
        'sticky top-0 z-10 bg-slate-50/95 dark:bg-[#0E1524]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800',
    th: 'px-5 py-3.5 text-[11px] font-bold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400 whitespace-nowrap select-none',
    tbody: 'divide-y divide-slate-100/90 dark:divide-slate-800/70',
    tr: 'group transition-colors duration-150 hover:bg-indigo-50/45 dark:hover:bg-[#192338]',
    td: 'px-5 py-3.5 align-middle text-[13px] text-slate-700 dark:text-slate-300',
    iconBadge:
        'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border shadow-2xs transition-transform duration-150 group-hover:scale-105',
    refPill:
        'inline-flex items-center px-2 py-0.5 rounded-lg font-mono text-[11px] font-semibold bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700/70',
    amount:
        'font-mono font-extrabold text-[13px] tracking-tight text-slate-900 dark:text-white tabular-nums',
    actionBtn:
        'inline-flex items-center justify-center w-8 h-8 rounded-xl border border-transparent transition-all duration-150 cursor-pointer',
} as const

export function DataTableShell({
    children,
    className = '',
    scrollX = true,
}: {
    children: React.ReactNode
    className?: string
    scrollX?: boolean
}) {
    return (
        <div className={`${TABLE_STYLES.shell} ${className}`}>
            <div className={TABLE_STYLES.accentLine} />
            {scrollX ? <div className="overflow-x-auto">{children}</div> : children}
        </div>
    )
}
