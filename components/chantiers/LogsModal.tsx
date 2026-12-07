'use client'

import { useState, useEffect, useMemo, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
    X,
    Copy,
    Terminal,
    Loader2,
    AlertCircle,
    Info,
    CheckCircle,
    RefreshCw,
} from 'lucide-react'
import { createClient } from '@/utils/supabase/client'

type Log = {
    id: string
    level: 'info' | 'error' | 'warning'
    message: string
    created_at: string
}

type LogsModalProps = {
    isOpen: boolean
    onClose: () => void
    chantierId: string
}

export default function LogsModal({ isOpen, onClose, chantierId }: LogsModalProps) {
    const supabase = useMemo(() => createClient(), [])
    const [logs, setLogs] = useState<Log[]>([])
    const [loading, setLoading] = useState(false)
    const [copied, setCopied] = useState(false)
    const [levelFilter, setLevelFilter] = useState<'all' | 'info' | 'warning' | 'error'>('all')

    const fetchLogs = useCallback(async () => {
        if (!chantierId) return
        setLoading(true)
        const { data } = await supabase
            .from('chantier_logs')
            .select('*')
            .eq('chantier_id', chantierId)
            .order('created_at', { ascending: false })
            .limit(80)

        if (data) setLogs(data as Log[])
        setLoading(false)
    }, [chantierId, supabase])

    useEffect(() => {
        if (!isOpen || !chantierId) return
        fetchLogs()

        const channel = supabase
            .channel(`logs_${chantierId}`)
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'chantier_logs',
                    filter: `chantier_id=eq.${chantierId}`,
                },
                (payload) => {
                    const entry = payload.new as Log
                    setLogs((prev) => [entry, ...prev].slice(0, 80))
                }
            )
            .subscribe()

        return () => {
            supabase.removeChannel(channel)
        }
    }, [isOpen, chantierId, fetchLogs, supabase])

    const filteredLogs = useMemo(() => {
        if (levelFilter === 'all') return logs
        return logs.filter((l) => l.level === levelFilter)
    }, [logs, levelFilter])

    const handleCopy = () => {
        const text = filteredLogs
            .map(
                (l) =>
                    `[${new Date(l.created_at).toLocaleString('fr-FR')}] [${l.level.toUpperCase()}] ${l.message}`
            )
            .join('\n')
        navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
    }

    return (
        <AnimatePresence>
            {isOpen && (
                <div
                    className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                    onClick={onClose}
                >
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 10 }}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white dark:bg-[#0f1118] border border-gray-200 dark:border-white/10 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col h-[620px]"
                    >
                        {/* Header */}
                        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-[#141720]">
                            <div className="flex items-center gap-3">
                                <div className="p-2 bg-amber-500/15 rounded-xl">
                                    <Terminal size={20} className="text-amber-600 dark:text-amber-400" />
                                </div>
                                <div>
                                    <h2 className="text-base font-bold text-gray-900 dark:text-white">
                                        Journal d&apos;automatisation
                                    </h2>
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                        Historique temps réel des exécutions du moteur
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={fetchLogs}
                                    title="Rafraîchir"
                                    className="p-2 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-200/70 dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors"
                                >
                                    <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                                </button>
                                <button
                                    onClick={handleCopy}
                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-gray-200/70 dark:bg-white/5 hover:bg-gray-200 dark:hover:bg-white/10 text-gray-700 dark:text-gray-300 transition-colors"
                                >
                                    {copied ? (
                                        <CheckCircle size={14} className="text-emerald-500" />
                                    ) : (
                                        <Copy size={14} />
                                    )}
                                    {copied ? 'Copié' : 'Copier'}
                                </button>
                                <button
                                    onClick={onClose}
                                    className="p-2 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Level filter bar */}
                        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-gray-200 dark:border-white/5 bg-white dark:bg-[#12151e]">
                            {(['all', 'info', 'warning', 'error'] as const).map((lvl) => (
                                <button
                                    key={lvl}
                                    onClick={() => setLevelFilter(lvl)}
                                    className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                                        levelFilter === lvl
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-gray-100 dark:bg-white/5 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-white/10'
                                    }`}
                                >
                                    {lvl === 'all'
                                        ? `Tous (${logs.length})`
                                        : lvl === 'info'
                                        ? 'Info'
                                        : lvl === 'warning'
                                        ? 'Alertes'
                                        : 'Erreurs'}
                                </button>
                            ))}
                        </div>

                        {/* Logs list */}
                        <div className="flex-1 overflow-y-auto p-4 space-y-2 font-mono text-xs bg-gray-50/70 dark:bg-black/40">
                            {loading && logs.length === 0 ? (
                                <div className="flex items-center justify-center h-full text-gray-500 gap-2">
                                    <Loader2 className="animate-spin" size={18} /> Chargement...
                                </div>
                            ) : filteredLogs.length === 0 ? (
                                <div className="flex flex-col items-center justify-center h-full text-gray-500 gap-2">
                                    <Info size={28} />
                                    <p>Aucun événement enregistré pour ce filtre.</p>
                                </div>
                            ) : (
                                filteredLogs.map((log) => (
                                    <div
                                        key={log.id}
                                        className="flex gap-3 p-3 rounded-xl bg-white dark:bg-white/[0.04] border border-gray-200 dark:border-white/5"
                                    >
                                        <span className="text-gray-400 text-[11px] whitespace-nowrap pt-0.5">
                                            {new Date(log.created_at).toLocaleTimeString('fr-FR')}
                                        </span>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-1.5 mb-0.5">
                                                {log.level === 'error' && (
                                                    <AlertCircle size={13} className="text-red-500" />
                                                )}
                                                {log.level === 'warning' && (
                                                    <AlertCircle size={13} className="text-amber-500" />
                                                )}
                                                {log.level === 'info' && (
                                                    <Info size={13} className="text-blue-500" />
                                                )}
                                                <span
                                                    className={`text-[10px] font-bold uppercase tracking-wider ${
                                                        log.level === 'error'
                                                            ? 'text-red-500'
                                                            : log.level === 'warning'
                                                            ? 'text-amber-500'
                                                            : 'text-blue-500'
                                                    }`}
                                                >
                                                    {log.level}
                                                </span>
                                            </div>
                                            <p className="text-gray-800 dark:text-gray-200 break-words leading-relaxed">
                                                {log.message}
                                            </p>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    )
}
