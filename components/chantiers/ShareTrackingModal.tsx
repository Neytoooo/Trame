'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
    X,
    Share2,
    Copy,
    Check,
    ExternalLink,
    RefreshCw,
    Eye,
    Lock,
    Globe,
    Loader2,
} from 'lucide-react'
import { toggleChantierShare } from '@/app/actions/workflowEngine'
import { getActionMeta, type WorkflowNode } from '@/lib/workflow/types'

type ShareTrackingModalProps = {
    isOpen: boolean
    onClose: () => void
    chantierId: string
    initialEnabled: boolean
    initialToken: string | null
    nodes: WorkflowNode[]
    onShareChanged: (enabled: boolean, token: string | null) => void
}

export default function ShareTrackingModal({
    isOpen,
    onClose,
    chantierId,
    initialEnabled,
    initialToken,
    nodes,
    onShareChanged,
}: ShareTrackingModalProps) {
    const [enabled, setEnabled] = useState(initialEnabled)
    const [token, setToken] = useState<string | null>(initialToken)
    const [loading, setLoading] = useState(false)
    const [copied, setCopied] = useState(false)

    const shareUrl =
        enabled && token && typeof window !== 'undefined'
            ? `${window.location.origin}/suivi/${chantierId}?token=${token}`
            : ''

    const visibleMilestones = nodes.filter((n) => {
        const meta = getActionMeta(n.action_type)
        const isVisible =
            typeof n.data?.client_visible === 'boolean'
                ? n.data.client_visible
                : meta.defaultClientVisible
        return isVisible && !n.data?.branch_skipped
    })

    const handleToggle = async (nextEnabled: boolean, regenerate = false) => {
        setLoading(true)
        const res = await toggleChantierShare(chantierId, nextEnabled, regenerate)
        if (res.success) {
            setEnabled(Boolean(res.enabled))
            setToken(res.token || null)
            onShareChanged(Boolean(res.enabled), res.token || null)
        }
        setLoading(false)
    }

    const handleCopy = () => {
        if (!shareUrl) return
        navigator.clipboard.writeText(shareUrl)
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
                        className="bg-white dark:bg-[#141720] border border-gray-200 dark:border-white/10 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
                    >
                        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-white/10">
                            <div className="flex items-center gap-3">
                                <div className="p-2 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400">
                                    <Share2 size={18} />
                                </div>
                                <div>
                                    <h2 className="text-base font-bold text-gray-900 dark:text-white">
                                        Portail de Suivi Client
                                    </h2>
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                        Partagez une frise d&apos;avancement en lecture seule
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={onClose}
                                className="p-2 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="p-6 space-y-5">
                            {/* Activation Switch */}
                            <div className="flex items-center justify-between p-4 rounded-xl bg-gray-50 dark:bg-white/[0.04] border border-gray-200 dark:border-white/10">
                                <div className="flex items-center gap-3">
                                    {enabled ? (
                                        <Globe className="text-emerald-500 shrink-0" size={20} />
                                    ) : (
                                        <Lock className="text-gray-400 shrink-0" size={20} />
                                    )}
                                    <div>
                                        <p className="text-sm font-semibold text-gray-900 dark:text-white">
                                            {enabled ? 'Suivi client activé' : 'Suivi client désactivé'}
                                        </p>
                                        <p className="text-xs text-gray-500 dark:text-gray-400">
                                            Seules les personnes munies du lien sécurisé peuvent voir la frise.
                                        </p>
                                    </div>
                                </div>
                                <button
                                    disabled={loading}
                                    onClick={() => handleToggle(!enabled)}
                                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                                        enabled ? 'bg-emerald-600' : 'bg-gray-300 dark:bg-gray-700'
                                    }`}
                                >
                                    <span
                                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                                            enabled ? 'translate-x-5' : 'translate-x-0'
                                        }`}
                                    />
                                </button>
                            </div>

                            {/* Share URL Box */}
                            {enabled && shareUrl && (
                                <div className="space-y-2.5">
                                    <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                                        Lien sécurisé client
                                    </label>
                                    <div className="flex items-center gap-2">
                                        <input
                                            readOnly
                                            value={shareUrl}
                                            className="flex-1 bg-gray-100 dark:bg-black/40 border border-gray-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-gray-800 dark:text-gray-200"
                                        />
                                        <button
                                            onClick={handleCopy}
                                            className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
                                        >
                                            {copied ? <Check size={14} /> : <Copy size={14} />}
                                            {copied ? 'Copié' : 'Copier'}
                                        </button>
                                    </div>
                                    <div className="flex items-center justify-between pt-1">
                                        <a
                                            href={shareUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                                        >
                                            <ExternalLink size={13} />
                                            Prévisualiser le portail client
                                        </a>
                                        <button
                                            disabled={loading}
                                            onClick={() => handleToggle(true, true)}
                                            className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-900 dark:hover:text-white"
                                        >
                                            {loading ? (
                                                <Loader2 size={12} className="animate-spin" />
                                            ) : (
                                                <RefreshCw size={12} />
                                            )}
                                            Régénérer le lien
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* Preview of visible milestones */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                                        <Eye size={13} />
                                        Étapes exposées au client ({visibleMilestones.length})
                                    </span>
                                    <span className="text-[11px] text-gray-400">
                                        Modifiable dans ⚙️ de chaque bloc
                                    </span>
                                </div>
                                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                                    {visibleMilestones.map((m) => (
                                        <div
                                            key={m.id}
                                            className="flex items-center justify-between px-3 py-2 rounded-lg bg-gray-50 dark:bg-white/[0.03] border border-gray-200/70 dark:border-white/5 text-xs"
                                        >
                                            <span className="font-medium text-gray-800 dark:text-gray-200 truncate">
                                                {m.label}
                                            </span>
                                            <span
                                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                    m.status === 'done'
                                                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                                        : m.status === 'waiting'
                                                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                                                        : 'bg-gray-200 dark:bg-white/10 text-gray-600 dark:text-gray-400'
                                                }`}
                                            >
                                                {m.status === 'done'
                                                    ? 'Terminé'
                                                    : m.status === 'waiting'
                                                    ? 'En cours'
                                                    : 'À venir'}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    )
}
