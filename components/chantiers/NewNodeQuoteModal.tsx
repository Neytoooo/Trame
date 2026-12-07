'use client'

import { useState, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, FileText, Loader2 } from 'lucide-react'
import { createClient } from '@/utils/supabase/client'

interface NewNodeQuoteModalProps {
    isOpen: boolean
    onClose: () => void
    chantierId: string
    userId?: string
    onQuoteCreated: (quoteId: string, quoteTitle: string) => void
}

export default function NewNodeQuoteModal({
    isOpen,
    onClose,
    chantierId,
    userId,
    onQuoteCreated,
}: NewNodeQuoteModalProps) {
    const [title, setTitle] = useState('')
    const [loading, setLoading] = useState(false)
    const [errorMsg, setErrorMsg] = useState<string | null>(null)
    const supabase = useMemo(() => createClient(), [])

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!title.trim()) return

        setLoading(true)
        setErrorMsg(null)

        try {
            const ref = `DEV-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`

            const { data: newQuote, error } = await supabase
                .from('devis')
                .insert({
                    chantier_id: chantierId,
                    reference: ref,
                    name: title.trim(),
                    status: 'brouillon',
                    total_ht: 0,
                    ...(userId ? { created_by: userId } : {}),
                })
                .select()
                .single()

            if (error) throw error

            onQuoteCreated(newQuote.id, title.trim())
            setTitle('')
            onClose()
        } catch (error: any) {
            console.error('Error creating linked quote:', error)
            setErrorMsg(error?.message || 'Erreur lors de la création du devis')
        } finally {
            setLoading(false)
        }
    }

    return (
        <AnimatePresence>
            {isOpen && (
                <div
                    className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
                    onClick={onClose}
                >
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 10 }}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white dark:bg-[#141720] border border-gray-200 dark:border-white/10 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl"
                    >
                        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-white/10">
                            <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                                <FileText className="text-blue-500" size={18} />
                                Nouveau Devis lié à l&apos;étape
                            </h3>
                            <button
                                onClick={onClose}
                                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} className="p-6 space-y-5">
                            {errorMsg && (
                                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400">
                                    {errorMsg}
                                </div>
                            )}
                            <div>
                                <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
                                    Nom du devis
                                </label>
                                <input
                                    type="text"
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder="ex: Menuiserie Extérieure"
                                    className="w-full bg-gray-50 dark:bg-white/5 border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 transition-all"
                                    autoFocus
                                />
                                <p className="text-xs text-gray-500 mt-2">
                                    Ce devis sera automatiquement rattaché à ce bloc du workflow (vous pourrez aussi le changer dans ⚙️).
                                </p>
                            </div>

                            <div className="flex justify-end gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="px-4 py-2 text-sm font-medium text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors"
                                >
                                    Annuler
                                </button>
                                <button
                                    type="submit"
                                    disabled={!title.trim() || loading}
                                    className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-semibold shadow-lg shadow-blue-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                                >
                                    {loading && <Loader2 className="animate-spin" size={15} />}
                                    Créer et Lier
                                </button>
                            </div>
                        </form>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    )
}
