'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import {
    X,
    Save,
    Mail,
    Calendar,
    GitBranch,
    Timer,
    Eye,
    RotateCcw,
    ExternalLink,
    Webhook,
    FastForward,
    Sparkles,
    Loader2,
    PlusCircle,
} from 'lucide-react'
import { ActionIcon } from './ActionIcon'
import {
    getActionMeta,
    type ConditionField,
    type ConditionOperator,
    type WorkflowNode,
    type WorkflowNodeData,
} from '@/lib/workflow/types'
import { EMAIL_VARIABLES } from '@/lib/workflow/templateVars'

function formatDocStatus(status?: string | null): string {
    switch (status) {
        case 'brouillon':
            return 'Brouillon'
        case 'en_attente':
            return 'En attente'
        case 'en_attente_approbation':
            return "En attente d'approbation"
        case 'signe':
            return 'Signé'
        case 'valide':
        case 'approuve':
            return 'Validé'
        case 'refuse':
            return 'Refusé'
        case 'payee':
        case 'paye':
            return 'Payée'
        default:
            return status || 'Inconnu'
    }
}

type NodeDataModalProps = {
    isOpen: boolean
    onClose: () => void
    node: WorkflowNode | null
    devisList?: any[]
    facturesList?: any[]
    onSave: (nodeId: string, data: WorkflowNodeData) => void
    onResetExecution?: (nodeId: string) => void
    onGenerateTestDevis?: () => Promise<string | null>
}

export default function NodeDataModal({
    isOpen,
    onClose,
    node,
    devisList = [],
    facturesList = [],
    onSave,
    onResetExecution,
    onGenerateTestDevis,
}: NodeDataModalProps) {
    const [formData, setFormData] = useState<WorkflowNodeData>({})
    const [generatingTestDevis, setGeneratingTestDevis] = useState(false)

    useEffect(() => {
        if (node) {
            const meta = getActionMeta(node.action_type)
            setFormData({
                client_visible:
                    typeof node.data?.client_visible === 'boolean'
                        ? node.data.client_visible
                        : meta.defaultClientVisible,
                ...(node.data || {}),
            })
        }
    }, [node])

    const handleSave = () => {
        if (!node) return
        onSave(node.id, formData)
        onClose()
    }

    const handleGenerateTestDevis = async () => {
        if (!onGenerateTestDevis || generatingTestDevis) return
        setGeneratingTestDevis(true)
        try {
            const firstCreatedId = await onGenerateTestDevis()
            if (firstCreatedId) {
                setFormData((prev) => ({ ...prev, devis_id: firstCreatedId }))
            }
        } finally {
            setGeneratingTestDevis(false)
        }
    }

    const insertVariable = (field: 'custom_subject' | 'custom_body' | 'webhook_message', token: string) => {
        setFormData((prev) => ({
            ...prev,
            [field]: `${prev[field] || ''}${token}`,
        }))
    }

    const inputClass =
        'w-full bg-gray-50 dark:bg-white/5 border border-gray-300 dark:border-white/10 rounded-xl px-3 py-2 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 transition-colors'
    const selectClass =
        'w-full bg-gray-50 dark:bg-[#1a1f2e] border border-gray-300 dark:border-white/15 rounded-xl px-3 py-2 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 transition-colors cursor-pointer'
    const optionClass = 'bg-white dark:bg-[#141720] text-gray-900 dark:text-white'
    const labelClass = 'block text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1.5'

    const renderFields = () => {
        if (!node) return null

        switch (node.action_type) {
            case 'quote':
                return (
                    <div className="space-y-4">
                        <div>
                            <div className="flex items-center justify-between mb-1.5">
                                <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                                    Devis lié à cette étape ({devisList.length})
                                </label>
                            </div>
                            <select
                                value={formData.devis_id || ''}
                                onChange={(e) =>
                                    setFormData({ ...formData, devis_id: e.target.value || null })
                                }
                                className={selectClass}
                            >
                                <option value="" className={optionClass}>
                                    — Automatique (n&apos;importe quel devis validé du chantier) —
                                </option>
                                {devisList.map((d) => (
                                    <option key={d.id} value={d.id} className={optionClass}>
                                        {d.reference || 'Sans réf.'} {d.name ? `— ${d.name}` : ''} (
                                        {Number(d.total_ttc || 0).toFixed(2)} € TTC · {formatDocStatus(d.status)})
                                    </option>
                                ))}
                            </select>
                            {formData.devis_id && (
                                <Link
                                    href={`/dashboard/devis/${formData.devis_id}/edit`}
                                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline mt-2"
                                >
                                    <ExternalLink size={12} />
                                    Ouvrir ce devis dans l&apos;éditeur
                                </Link>
                            )}
                        </div>

                        {onGenerateTestDevis && (
                            <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 space-y-2.5">
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <p className="text-xs font-semibold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                                            <Sparkles size={13} className="text-blue-500" />
                                            Devis de test pour l&apos;automatisation
                                        </p>
                                        <p className="text-[11px] text-blue-700/80 dark:text-blue-300/80 mt-0.5 leading-relaxed">
                                            Crée 4 devis prêts à tester sur ce chantier : Petit (&lt; 5 000 €), Gros (&gt; 5 000 €), Déjà signé et Brouillon.
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleGenerateTestDevis}
                                    disabled={generatingTestDevis}
                                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white transition-colors shadow-sm"
                                >
                                    {generatingTestDevis ? (
                                        <>
                                            <Loader2 size={14} className="animate-spin" />
                                            Création des devis de test...
                                        </>
                                    ) : (
                                        <>
                                            <PlusCircle size={14} />
                                            Générer 4 devis de test sur ce chantier
                                        </>
                                    )}
                                </button>
                            </div>
                        )}

                        <div>
                            <label className={labelClass}>Notes internes</label>
                            <textarea
                                value={formData.notes || ''}
                                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                placeholder="Instructions ou rappels pour ce devis..."
                                className={`${inputClass} min-h-[80px]`}
                            />
                        </div>
                    </div>
                )

            case 'invoice':
                return (
                    <div className="space-y-4">
                        <div>
                            <label className={labelClass}>Facture liée à cette étape</label>
                            <select
                                value={formData.facture_id || ''}
                                onChange={(e) =>
                                    setFormData({ ...formData, facture_id: e.target.value || null })
                                }
                                className={selectClass}
                            >
                                <option value="" className={optionClass}>
                                    — Automatique (n&apos;importe quelle facture payée du chantier) —
                                </option>
                                {facturesList.map((f) => (
                                    <option key={f.id} value={f.id} className={optionClass}>
                                        {f.reference || 'Sans réf.'} ({f.type || 'standard'}) —{' '}
                                        {Number(f.total_ttc || 0).toFixed(2)} € · {formatDocStatus(f.status)}
                                    </option>
                                ))}
                            </select>
                            <p className="text-xs text-gray-500 mt-1">
                                Lier une facture précise évite qu&apos;un acompte payé ne valide l&apos;étape &quot;Facture Solde&quot;.
                            </p>
                            {formData.facture_id && (
                                <Link
                                    href={`/dashboard/factures/${formData.facture_id}/edit`}
                                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline mt-2"
                                >
                                    <ExternalLink size={12} />
                                    Ouvrir cette facture
                                </Link>
                            )}
                        </div>
                        <div>
                            <label className={labelClass}>Notes internes</label>
                            <textarea
                                value={formData.notes || ''}
                                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                placeholder="Détails de facturation (acompte 30%, solde...)"
                                className={`${inputClass} min-h-[80px]`}
                            />
                        </div>
                    </div>
                )

            case 'condition': {
                const field: ConditionField = formData.condition_field || 'devis_total_ttc'
                const operator: ConditionOperator = formData.condition_operator || '>'
                const isBooleanField = field === 'stock_ok' || field === 'facture_payee'

                return (
                    <div className="space-y-4">
                        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 flex gap-2.5">
                            <GitBranch size={16} className="shrink-0 mt-0.5" />
                            <div>
                                Reliez la poignée verte <strong>OUI</strong> et la poignée rouge <strong>NON</strong> à droite du bloc vers les branches correspondantes.
                            </div>
                        </div>

                        <div>
                            <label className={labelClass}>Critère à évaluer</label>
                            <select
                                value={field}
                                onChange={(e) =>
                                    setFormData({
                                        ...formData,
                                        condition_field: e.target.value as ConditionField,
                                    })
                                }
                                className={selectClass}
                            >
                                <option value="devis_total_ttc" className={optionClass}>Montant du Devis TTC (€)</option>
                                <option value="devis_total_ht" className={optionClass}>Montant du Devis HT (€)</option>
                                <option value="stock_ok" className={optionClass}>Stock matériaux suffisant (Oui/Non)</option>
                                <option value="facture_payee" className={optionClass}>Facture encaissée (Oui/Non)</option>
                            </select>
                        </div>

                        {!isBooleanField ? (
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className={labelClass}>Opérateur</label>
                                    <select
                                        value={operator}
                                        onChange={(e) =>
                                            setFormData({
                                                ...formData,
                                                condition_operator: e.target.value as ConditionOperator,
                                            })
                                        }
                                        className={selectClass}
                                    >
                                        <option value=">" className={optionClass}>Supérieur à (&gt;)</option>
                                        <option value=">=" className={optionClass}>Supérieur ou égal (≥)</option>
                                        <option value="<" className={optionClass}>Inférieur à (&lt;)</option>
                                        <option value="<=" className={optionClass}>Inférieur ou égal (≤)</option>
                                        <option value="==" className={optionClass}>Égal à (=)</option>
                                        <option value="!=" className={optionClass}>Différent de (≠)</option>
                                    </select>
                                </div>
                                <div>
                                    <label className={labelClass}>Seuil (€)</label>
                                    <input
                                        type="number"
                                        value={
                                            typeof formData.condition_value === 'boolean'
                                                ? 0
                                                : (formData.condition_value ?? 5000)
                                        }
                                        onChange={(e) =>
                                            setFormData({
                                                ...formData,
                                                condition_value: Number(e.target.value),
                                            })
                                        }
                                        className={inputClass}
                                    />
                                </div>
                            </div>
                        ) : (
                            <div>
                                <label className={labelClass}>Branche OUI déclenchée si</label>
                                <select
                                    value={operator === '!=' ? '!=' : '=='}
                                    onChange={(e) =>
                                        setFormData({
                                            ...formData,
                                            condition_operator: e.target.value as ConditionOperator,
                                            condition_value: true,
                                        })
                                    }
                                    className={selectClass}
                                >
                                    <option value="==" className={optionClass}>Est VRAI (Oui)</option>
                                    <option value="!=" className={optionClass}>Est FAUX (Non)</option>
                                </select>
                            </div>
                        )}
                    </div>
                )
            }

            case 'delay':
                return (
                    <div className="space-y-4">
                        <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/20 text-xs text-sky-800 dark:text-sky-300 flex gap-2.5">
                            <Timer size={16} className="shrink-0 mt-0.5" />
                            <div>
                                Une fois l&apos;étape précédente validée, le workflow patiente la durée configurée avant de débloquer la suite (idéal pour une relance devis ou demande d&apos;avis client).
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className={labelClass}>Jours d&apos;attente</label>
                                <input
                                    type="number"
                                    min={0}
                                    value={formData.delay_days ?? 3}
                                    onChange={(e) =>
                                        setFormData({
                                            ...formData,
                                            delay_days: Math.max(0, Number(e.target.value)),
                                        })
                                    }
                                    className={inputClass}
                                />
                            </div>
                            <div>
                                <label className={labelClass}>Heures supplémentaires</label>
                                <input
                                    type="number"
                                    min={0}
                                    max={23}
                                    value={formData.delay_hours ?? 0}
                                    onChange={(e) =>
                                        setFormData({
                                            ...formData,
                                            delay_hours: Math.max(0, Number(e.target.value)),
                                        })
                                    }
                                    className={inputClass}
                                />
                            </div>
                        </div>

                        {formData.delay_until && node.status === 'waiting' && (
                            <div className="flex items-center justify-between p-3 rounded-xl bg-gray-100 dark:bg-white/5 border border-gray-200 dark:border-white/10">
                                <span className="text-xs text-gray-600 dark:text-gray-300">
                                    Déblocage prévu :{' '}
                                    <strong>{new Date(formData.delay_until).toLocaleString('fr-FR')}</strong>
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setFormData({ ...formData, bypass_delay: true })}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold"
                                >
                                    <FastForward size={12} />
                                    Passer maintenant
                                </button>
                            </div>
                        )}
                    </div>
                )

            case 'email':
                return (
                    <div className="space-y-4">
                        <div>
                            <label className={labelClass}>Email Destinataire</label>
                            <div className="flex items-center bg-gray-50 dark:bg-white/5 border border-gray-300 dark:border-white/10 rounded-xl px-3 py-2">
                                <Mail size={15} className="text-gray-400 mr-2 shrink-0" />
                                <input
                                    type="email"
                                    value={formData.custom_email || ''}
                                    onChange={(e) =>
                                        setFormData({ ...formData, custom_email: e.target.value })
                                    }
                                    placeholder="Laisser vide pour utiliser l'email du client"
                                    className="bg-transparent border-none text-gray-900 dark:text-white text-sm w-full focus:outline-none placeholder-gray-400 dark:placeholder-gray-600"
                                />
                            </div>
                        </div>

                        <div>
                            <label className={labelClass}>Objet de l&apos;email</label>
                            <input
                                type="text"
                                value={formData.custom_subject || ''}
                                onChange={(e) =>
                                    setFormData({ ...formData, custom_subject: e.target.value })
                                }
                                placeholder="ex: Suivi chantier {{chantier.name}} — {{node.label}}"
                                className={inputClass}
                            />
                        </div>

                        <div>
                            <label className={labelClass}>Contenu du message</label>
                            <textarea
                                value={formData.custom_body || ''}
                                onChange={(e) =>
                                    setFormData({ ...formData, custom_body: e.target.value })
                                }
                                placeholder="Bonjour {{client.name}},&#10;&#10;Votre chantier {{chantier.name}} avance..."
                                className={`${inputClass} min-h-[110px]`}
                            />
                        </div>

                        <div>
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-2">
                                <Sparkles size={12} className="text-purple-500" />
                                Variables dynamiques (cliquer pour insérer dans le message)
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {EMAIL_VARIABLES.map((v) => (
                                    <button
                                        key={v.key}
                                        type="button"
                                        onClick={() => insertVariable('custom_body', v.key)}
                                        title={`Exemple : ${v.example}`}
                                        className="px-2 py-1 rounded-lg text-[11px] font-mono bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30 hover:bg-purple-100 dark:hover:bg-purple-500/25 transition-colors"
                                    >
                                        {v.key}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                )

            case 'calendar':
                return (
                    <div className="space-y-4">
                        <div className="p-3 rounded-xl bg-yellow-50 dark:bg-yellow-500/10 border border-yellow-200 dark:border-yellow-500/20 text-xs text-yellow-800 dark:text-yellow-300 flex items-center gap-2">
                            <Calendar size={15} className="shrink-0" />
                            <span>Envoie automatiquement une vraie invitation calendrier (.ics) par email.</span>
                        </div>
                        <div>
                            <label className={labelClass}>Titre de l&apos;événement</label>
                            <input
                                type="text"
                                value={formData.event_title || ''}
                                onChange={(e) =>
                                    setFormData({ ...formData, event_title: e.target.value })
                                }
                                placeholder="ex: RDV Chantier — Validation matériaux"
                                className={inputClass}
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className={labelClass}>Date</label>
                                <input
                                    type="date"
                                    value={formData.event_date || ''}
                                    onChange={(e) =>
                                        setFormData({ ...formData, event_date: e.target.value })
                                    }
                                    className={inputClass}
                                />
                            </div>
                            <div>
                                <label className={labelClass}>Heure</label>
                                <input
                                    type="time"
                                    value={formData.event_time || ''}
                                    onChange={(e) =>
                                        setFormData({ ...formData, event_time: e.target.value })
                                    }
                                    className={inputClass}
                                />
                            </div>
                        </div>
                        <div>
                            <label className={labelClass}>Lieu</label>
                            <input
                                type="text"
                                value={formData.event_location || ''}
                                onChange={(e) =>
                                    setFormData({ ...formData, event_location: e.target.value })
                                }
                                placeholder="Laisser vide pour utiliser l'adresse du chantier"
                                className={inputClass}
                            />
                        </div>
                        <div>
                            <label className={labelClass}>Destinataire (.ics)</label>
                            <input
                                type="email"
                                value={formData.custom_email || ''}
                                onChange={(e) =>
                                    setFormData({ ...formData, custom_email: e.target.value })
                                }
                                placeholder="Laisser vide pour utiliser l'email du client"
                                className={inputClass}
                            />
                        </div>
                        <div>
                            <label className={labelClass}>Description</label>
                            <textarea
                                value={formData.event_description || ''}
                                onChange={(e) =>
                                    setFormData({ ...formData, event_description: e.target.value })
                                }
                                placeholder="Ordre du jour ou remarques..."
                                className={`${inputClass} min-h-[75px]`}
                            />
                        </div>
                    </div>
                )

            case 'slack':
            case 'trello':
                return (
                    <div className="space-y-4">
                        <div>
                            <label className={labelClass}>URL Webhook (HTTPS)</label>
                            <div className="flex items-center bg-gray-50 dark:bg-white/5 border border-gray-300 dark:border-white/10 rounded-xl px-3 py-2">
                                <Webhook size={15} className="text-gray-400 mr-2 shrink-0" />
                                <input
                                    type="url"
                                    value={formData.webhook_url || ''}
                                    onChange={(e) =>
                                        setFormData({ ...formData, webhook_url: e.target.value })
                                    }
                                    placeholder="https://hooks.slack.com/services/..."
                                    className="bg-transparent border-none text-gray-900 dark:text-white text-sm w-full focus:outline-none"
                                />
                            </div>
                            <p className="text-xs text-gray-500 mt-1">
                                Compatible Slack, Discord, Teams, Make ou Zapier. Si vide, l&apos;étape reste manuelle.
                            </p>
                        </div>
                        <div>
                            <label className={labelClass}>Message envoyé</label>
                            <textarea
                                value={formData.webhook_message || ''}
                                onChange={(e) =>
                                    setFormData({ ...formData, webhook_message: e.target.value })
                                }
                                placeholder="[Trame] Chantier {{chantier.name}} — Étape {{node.label}} déclenchée."
                                className={`${inputClass} min-h-[90px]`}
                            />
                        </div>
                    </div>
                )

            case 'play':
                return (
                    <div className="p-4 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 rounded-xl">
                        <h4 className="text-emerald-700 dark:text-emerald-400 font-semibold text-sm mb-1">
                            Point de Lancement du Chantier
                        </h4>
                        <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                            Activer ce bloc démarre l&apos;évaluation automatique en cascade de toute la chaîne (devis, conditions Si/Sinon, vérifications de stock, délais et emails).
                        </p>
                    </div>
                )

            default:
                return (
                    <div className="space-y-4">
                        <div>
                            <label className={labelClass}>Notes / Description interne</label>
                            <textarea
                                value={formData.notes || ''}
                                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                placeholder="Ajouter des notes ou consignes terrain..."
                                className={`${inputClass} min-h-[100px]`}
                            />
                        </div>
                    </div>
                )
        }
    }

    const meta = node ? getActionMeta(node.action_type) : null

    return (
        <AnimatePresence>
            {isOpen && node && meta && (
                <div
                    className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                    onClick={onClose}
                >
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 10 }}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white dark:bg-[#141720] border border-gray-200 dark:border-white/10 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[88vh]"
                    >
                        {/* Header */}
                        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-white/10">
                            <div className="flex items-center gap-3 min-w-0">
                                <div
                                    className={`flex h-9 w-9 items-center justify-center rounded-xl text-white shrink-0 ${meta.iconBgClass}`}
                                >
                                    <ActionIcon actionType={node.action_type} size={18} />
                                </div>
                                <div className="min-w-0">
                                    <h2 className="text-base font-bold text-gray-900 dark:text-white truncate">
                                        {node.label}
                                    </h2>
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                        {meta.label}
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={onClose}
                                className="p-2 rounded-lg text-gray-400 hover:text-gray-900 hover:bg-gray-100 dark:hover:text-white dark:hover:bg-white/10 transition-colors"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {/* Content */}
                        <div className="p-6 overflow-y-auto space-y-5 custom-scrollbar">
                            {renderFields()}

                            {/* Execution reset bar if node was already executed */}
                            {node.data?.last_executed_at && onResetExecution && (
                                <div className="flex items-center justify-between p-3 rounded-xl bg-gray-100 dark:bg-white/5 border border-gray-200 dark:border-white/10">
                                    <div className="text-xs text-gray-600 dark:text-gray-300">
                                        Exécuté le{' '}
                                        <strong>
                                            {new Date(node.data.last_executed_at).toLocaleString('fr-FR')}
                                        </strong>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onResetExecution(node.id)
                                            onClose()
                                        }}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-xs font-semibold transition-colors"
                                    >
                                        <RotateCcw size={12} />
                                        Réinitialiser l&apos;envoi
                                    </button>
                                </div>
                            )}

                            {/* Universal Client Tracking Visibility toggle */}
                            <div className="pt-4 border-t border-gray-200 dark:border-white/10 flex items-center justify-between gap-4">
                                <div className="flex items-center gap-2.5">
                                    <Eye size={16} className="text-blue-500 shrink-0" />
                                    <div>
                                        <p className="text-sm font-medium text-gray-900 dark:text-white">
                                            Visible sur le portail client
                                        </p>
                                        <p className="text-xs text-gray-500 dark:text-gray-400">
                                            Afficher cette étape sur la frise de suivi partagée au client
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setFormData((prev) => ({
                                            ...prev,
                                            client_visible: !prev.client_visible,
                                        }))
                                    }
                                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                                        formData.client_visible
                                            ? 'bg-blue-600'
                                            : 'bg-gray-300 dark:bg-gray-700'
                                    }`}
                                >
                                    <span
                                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                                            formData.client_visible ? 'translate-x-5' : 'translate-x-0'
                                        }`}
                                    />
                                </button>
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="px-6 py-4 border-t border-gray-200 dark:border-white/10 flex justify-end gap-3 bg-gray-50 dark:bg-[#0f1118]">
                            <button
                                onClick={onClose}
                                className="px-4 py-2 rounded-xl text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-200/70 dark:hover:bg-white/5 transition-colors"
                            >
                                Annuler
                            </button>
                            <button
                                onClick={handleSave}
                                className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-500/20 transition-all active:scale-95"
                            >
                                <Save size={15} />
                                Enregistrer
                            </button>
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    )
}
