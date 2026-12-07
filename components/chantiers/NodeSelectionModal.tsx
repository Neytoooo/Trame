'use client'

import { motion, AnimatePresence } from 'framer-motion'
import { X } from 'lucide-react'
import { ActionIcon } from './ActionIcon'
import { ACTION_CATALOG, type ActionCategory, type ActionType } from '@/lib/workflow/types'

type NodeSelectionModalProps = {
    isOpen: boolean
    onClose: () => void
    onSelect: (type: ActionType, label: string) => void
}

const CATEGORY_LABELS: { id: ActionCategory; title: string }[] = [
    { id: 'trigger', title: 'Déclencheur' },
    { id: 'documents', title: 'Documents & Finance' },
    { id: 'logic', title: 'Logique & Flux (V2)' },
    { id: 'field', title: 'Terrain & Chantier' },
    { id: 'automation', title: 'Automatisations & Notifications' },
]

export default function NodeSelectionModal({ isOpen, onClose, onSelect }: NodeSelectionModalProps) {
    return (
        <AnimatePresence>
            {isOpen && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                    onClick={onClose}
                >
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 10 }}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white dark:bg-[#141720] border border-gray-200 dark:border-white/10 rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[82vh]"
                    >
                        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-white/10 shrink-0">
                            <div>
                                <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                                    Ajouter une étape au workflow
                                </h2>
                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                    Choisissez un bloc métier, logique ou d&apos;automatisation
                                </p>
                            </div>
                            <button
                                onClick={onClose}
                                className="p-2 rounded-lg text-gray-400 hover:text-gray-900 hover:bg-gray-100 dark:hover:text-white dark:hover:bg-white/10 transition-colors"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="p-6 space-y-6 overflow-y-auto custom-scrollbar">
                            {CATEGORY_LABELS.map((cat) => {
                                const items = ACTION_CATALOG.filter((o) => o.category === cat.id)
                                if (items.length === 0) return null

                                return (
                                    <div key={cat.id}>
                                        <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-3">
                                            {cat.title}
                                        </h3>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                            {items.map((option) => (
                                                <button
                                                    key={option.id}
                                                    onClick={() => onSelect(option.id, option.label)}
                                                    className="group flex items-start gap-3.5 p-3.5 rounded-xl border border-gray-200 dark:border-white/10 hover:border-blue-500/50 bg-gray-50/70 dark:bg-white/[0.03] hover:bg-blue-50/50 dark:hover:bg-white/[0.07] transition-all text-left"
                                                >
                                                    <div
                                                        className={`p-2.5 rounded-xl ${option.iconBgClass} text-white shadow-sm group-hover:scale-105 transition-transform shrink-0`}
                                                    >
                                                        <ActionIcon actionType={option.id} size={20} />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <div className="font-semibold text-sm text-gray-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                                            {option.label}
                                                        </div>
                                                        <p className="text-xs text-gray-500 dark:text-gray-400 leading-snug mt-0.5">
                                                            {option.description}
                                                        </p>
                                                    </div>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    )
}
