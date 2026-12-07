'use client'

import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, FolderOpen, Loader2, Sparkles, AlertTriangle } from 'lucide-react'
import { getTemplates, loadTemplate } from '@/app/actions/templates'

interface TemplateListModalProps {
    isOpen: boolean
    onClose: () => void
    chantierId: string
    onLoaded?: () => void
}

export default function TemplateListModal({
    isOpen,
    onClose,
    chantierId,
    onLoaded,
}: TemplateListModalProps) {
    const [templates, setTemplates] = useState<any[]>([])
    const [loading, setLoading] = useState(true)
    const [activeId, setActiveId] = useState<string | null>(null)
    const [confirmId, setConfirmId] = useState<string | null>(null)
    const [importing, setImporting] = useState(false)
    const [seeding, setSeeding] = useState(false)
    const [errorMsg, setErrorMsg] = useState<string | null>(null)

    const refreshTemplates = useCallback(async () => {
        setLoading(true)
        const res = await getTemplates()
        if (res.data) setTemplates(res.data)
        setLoading(false)
    }, [])

    useEffect(() => {
        if (isOpen) {
            setConfirmId(null)
            setErrorMsg(null)
            refreshTemplates()
        }
    }, [isOpen, refreshTemplates])

    const handleSeedBuiltins = async () => {
        setSeeding(true)
        setErrorMsg(null)
        try {
            const res = await fetch('/api/seed-templates', { method: 'POST' })
            const json = await res.json()
            if (!res.ok) {
                setErrorMsg(json.error || 'Erreur lors de la création des modèles')
            } else {
                await refreshTemplates()
            }
        } catch {
            setErrorMsg('Impossible de joindre le serveur.')
        }
        setSeeding(false)
    }

    const handleImport = async (templateId: string) => {
        setImporting(true)
        setErrorMsg(null)
        const res = await loadTemplate(chantierId, templateId)

        if (res.success) {
            onLoaded?.()
            onClose()
        } else {
            setErrorMsg(res.error || 'Erreur lors du chargement du modèle')
        }
        setImporting(false)
        setConfirmId(null)
    }

    return (
        <AnimatePresence>
            {isOpen && (
                <div
                    className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                    onClick={onClose}
                >
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 10 }}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white dark:bg-[#141720] rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden border border-gray-200 dark:border-white/10 flex flex-col max-h-[82vh]"
                    >
                        <div className="flex justify-between items-center px-6 py-4 border-b border-gray-200 dark:border-white/10 shrink-0">
                            <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                                <FolderOpen className="w-5 h-5 text-blue-500" />
                                Charger un Modèle de Workflow
                            </h2>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={handleSeedBuiltins}
                                    disabled={seeding}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 transition-colors"
                                >
                                    {seeding ? (
                                        <Loader2 size={13} className="animate-spin" />
                                    ) : (
                                        <Sparkles size={13} />
                                    )}
                                    Modèles BTP V2
                                </button>
                                <button
                                    onClick={onClose}
                                    className="p-2 hover:bg-gray-100 dark:hover:bg-white/10 rounded-lg transition-colors"
                                >
                                    <X className="w-5 h-5 text-gray-500" />
                                </button>
                            </div>
                        </div>

                        {errorMsg && (
                            <div className="mx-6 mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs">
                                {errorMsg}
                            </div>
                        )}

                        <div className="overflow-y-auto p-6 flex-1">
                            {loading ? (
                                <div className="flex justify-center py-12">
                                    <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
                                </div>
                            ) : templates.length === 0 ? (
                                <div className="text-center py-12 space-y-3">
                                    <p className="text-gray-500 text-sm">Aucun modèle sauvegardé.</p>
                                    <button
                                        onClick={handleSeedBuiltins}
                                        disabled={seeding}
                                        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
                                    >
                                        Installer les modèles BTP prêts à l&apos;emploi
                                    </button>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 gap-3">
                                    {templates.map((template) => (
                                        <div
                                            key={template.id}
                                            className={`p-4 rounded-xl border cursor-pointer transition-all ${
                                                activeId === template.id
                                                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-500/10'
                                                    : 'border-gray-200 dark:border-white/10 hover:border-blue-300 hover:bg-gray-50 dark:hover:bg-white/5'
                                            }`}
                                            onClick={() => {
                                                setActiveId(template.id)
                                                setConfirmId(null)
                                            }}
                                        >
                                            <div className="flex justify-between items-start gap-4">
                                                <div className="min-w-0">
                                                    <h3 className="font-semibold text-gray-900 dark:text-white">
                                                        {template.name}
                                                    </h3>
                                                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                                        {template.description || 'Pas de description'}
                                                    </p>
                                                    <div className="flex gap-2 mt-2">
                                                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-white/10 text-gray-600 dark:text-gray-300 font-medium">
                                                            {template.nodes?.length || 0} étapes
                                                        </span>
                                                        {template.is_public && (
                                                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 font-medium">
                                                                Standard BTP
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>

                                                {activeId === template.id && confirmId !== template.id && (
                                                    <button
                                                        onClick={(e) => {
                                                            e.stopPropagation()
                                                            setConfirmId(template.id)
                                                        }}
                                                        className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold shrink-0"
                                                    >
                                                        Charger
                                                    </button>
                                                )}
                                            </div>

                                            {confirmId === template.id && (
                                                <div
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="mt-3 pt-3 border-t border-blue-200 dark:border-blue-500/20 flex items-center justify-between gap-3"
                                                >
                                                    <span className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                                                        <AlertTriangle size={14} />
                                                        Remplace le graphe actuel de ce chantier.
                                                    </span>
                                                    <div className="flex items-center gap-2 shrink-0">
                                                        <button
                                                            onClick={() => setConfirmId(null)}
                                                            className="px-3 py-1.5 rounded-lg text-xs text-gray-600 dark:text-gray-400 hover:bg-gray-200/70 dark:hover:bg-white/10"
                                                        >
                                                            Annuler
                                                        </button>
                                                        <button
                                                            disabled={importing}
                                                            onClick={() => handleImport(template.id)}
                                                            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white flex items-center gap-1.5"
                                                        >
                                                            {importing && (
                                                                <Loader2 size={12} className="animate-spin" />
                                                            )}
                                                            Confirmer le remplacement
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    )
}
