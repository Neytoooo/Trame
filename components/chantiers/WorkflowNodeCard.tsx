'use client'

import { memo, useState, useEffect } from 'react'
import Link from 'next/link'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import {
    Check,
    Clock,
    AlertTriangle,
    Settings,
    Trash2,
    ExternalLink,
    Eye,
    EyeOff,
    Play,
    RotateCcw,
    CheckCircle2,
    SkipForward,
    PackageCheck,
} from 'lucide-react'
import { ActionIcon } from './ActionIcon'
import { getActionMeta, type WorkflowNode } from '@/lib/workflow/types'

export type FlowNodeData = {
    node: WorkflowNode
    isNext: boolean
    isProcessing: boolean
    linkedDevis?: {
        id: string
        reference?: string | null
        name?: string | null
        total_ttc?: number | null
        status?: string | null
    } | null
    linkedFacture?: {
        id: string
        reference?: string | null
        total_ttc?: number | null
        status?: string | null
    } | null
    onToggleStatus: (node: WorkflowNode) => void
    onConfigure: (node: WorkflowNode) => void
    onRename: (nodeId: string, label: string) => void
    onDelete: (nodeId: string) => void
    onConfirmMaterial?: (nodeId: string) => void
}

function formatMoney(val?: number | null) {
    if (val === undefined || val === null || Number.isNaN(Number(val))) return null
    return `${Number(val).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })} €`
}

function WorkflowNodeCardComponent({ data, selected }: NodeProps) {
    const flowData = data as unknown as FlowNodeData
    const {
        node,
        isNext,
        isProcessing,
        linkedDevis,
        linkedFacture,
        onToggleStatus,
        onConfigure,
        onRename,
        onDelete,
        onConfirmMaterial,
    } = flowData

    const [isEditing, setIsEditing] = useState(false)
    const [labelDraft, setLabelDraft] = useState(node.label)

    // Keep local label synced when renamed remotely via Realtime
    useEffect(() => {
        if (!isEditing) {
            setLabelDraft(node.label)
        }
    }, [node.label, isEditing])

    const meta = getActionMeta(node.action_type)
    const isSkipped = Boolean(node.data?.branch_skipped)
    const isDone = node.status === 'done'
    const isWaiting = node.status === 'waiting'
    const isError = node.status === 'error'
    const isCondition = node.action_type === 'condition'
    const isPlay = node.action_type === 'play'
    const clientVisible =
        typeof node.data?.client_visible === 'boolean'
            ? node.data.client_visible
            : meta.defaultClientVisible

    const commitRename = () => {
        setIsEditing(false)
        const trimmed = labelDraft.trim()
        if (trimmed && trimmed !== node.label) {
            onRename(node.id, trimmed)
        } else {
            setLabelDraft(node.label)
        }
    }

    // Border & glow ring state
    const borderClass = selected
        ? 'border-blue-500 ring-2 ring-blue-500/30 shadow-xl'
        : isError
        ? 'border-red-500/70 ring-1 ring-red-500/30'
        : isDone
        ? 'border-emerald-500/60 dark:border-emerald-500/50'
        : isWaiting || isNext
        ? 'border-amber-500/70 dark:border-amber-400/60 shadow-amber-500/10'
        : 'border-gray-200 dark:border-white/10'

    // Build contextual live badge line
    const renderContextPill = () => {
        if (isSkipped) {
            return (
                <div className="flex items-center gap-1.5 text-[11px] text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-white/5 rounded-lg px-2 py-1">
                    <SkipForward size={12} />
                    <span>Branche non retenue</span>
                </div>
            )
        }

        if (node.action_type === 'quote' && linkedDevis) {
            return (
                <div className="flex items-center justify-between gap-2 text-[11px] bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-500/20 rounded-lg px-2 py-1">
                    <span className="truncate font-medium">
                        {linkedDevis.reference || 'Devis'} {formatMoney(linkedDevis.total_ttc) ? `· ${formatMoney(linkedDevis.total_ttc)}` : ''}
                    </span>
                    <Link
                        href={`/dashboard/devis/${linkedDevis.id}/edit`}
                        onClick={(e) => e.stopPropagation()}
                        className="shrink-0 hover:text-blue-900 dark:hover:text-white"
                        title="Ouvrir le devis"
                    >
                        <ExternalLink size={12} />
                    </Link>
                </div>
            )
        }

        if (node.action_type === 'invoice' && linkedFacture) {
            return (
                <div className="flex items-center justify-between gap-2 text-[11px] bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-500/20 rounded-lg px-2 py-1">
                    <span className="truncate font-medium">
                        {linkedFacture.reference || 'Facture'} {formatMoney(linkedFacture.total_ttc) ? `· ${formatMoney(linkedFacture.total_ttc)}` : ''}
                    </span>
                    <Link
                        href={`/dashboard/factures/${linkedFacture.id}/edit`}
                        onClick={(e) => e.stopPropagation()}
                        className="shrink-0 hover:text-emerald-900 dark:hover:text-white"
                        title="Ouvrir la facture"
                    >
                        <ExternalLink size={12} />
                    </Link>
                </div>
            )
        }

        if (node.action_type === 'condition') {
            const fieldLabel =
                node.data?.condition_field === 'devis_total_ht'
                    ? 'Devis HT'
                    : node.data?.condition_field === 'stock_ok'
                    ? 'Stock OK'
                    : node.data?.condition_field === 'facture_payee'
                    ? 'Facture payée'
                    : 'Devis TTC'
            const op = node.data?.condition_operator || '>'
            const val = node.data?.condition_value ?? 5000
            const isBool =
                node.data?.condition_field === 'stock_ok' ||
                node.data?.condition_field === 'facture_payee'
            const expr = isBool ? `${fieldLabel} ?` : `${fieldLabel} ${op} ${val} €`
            const res = node.data?.condition_result

            return (
                <div className="flex items-center justify-between gap-2 text-[11px] bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-500/20 rounded-lg px-2 py-1">
                    <span className="truncate font-medium">{expr}</span>
                    {typeof res === 'boolean' && (
                        <span
                            className={`shrink-0 px-1.5 py-0.5 rounded font-bold text-[10px] ${
                                res
                                    ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                            }`}
                        >
                            {res ? 'OUI' : 'NON'}
                        </span>
                    )}
                </div>
            )
        }

        if (node.action_type === 'delay') {
            const days = Number(node.data?.delay_days ?? 0)
            const hours = Number(node.data?.delay_hours ?? 0)
            const until = node.data?.delay_until
            return (
                <div className="flex items-center justify-between gap-2 text-[11px] bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-500/20 rounded-lg px-2 py-1">
                    <span className="truncate">
                        Attente : {days > 0 ? `${days}j` : ''}{hours > 0 ? ` ${hours}h` : days === 0 ? '0h' : ''}
                    </span>
                    {until && !isDone && (
                        <span className="shrink-0 text-[10px] opacity-80">
                            → {new Date(until).toLocaleDateString('fr-FR')}
                        </span>
                    )}
                </div>
            )
        }

        if (node.action_type === 'material_order') {
            const missing = node.data?.missing_items || []
            if (missing.length > 0 && !node.data?.order_confirmed) {
                return (
                    <div className="space-y-1.5">
                        <div className="text-[11px] bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-500/25 rounded-lg px-2 py-1">
                            <span className="font-semibold">{missing.length} article(s) manquant(s)</span>
                        </div>
                        {onConfirmMaterial && (
                            <button
                                onClick={(e) => {
                                    e.stopPropagation()
                                    onConfirmMaterial(node.id)
                                }}
                                className="nodrag w-full flex items-center justify-center gap-1.5 text-[11px] font-semibold py-1 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
                            >
                                <PackageCheck size={12} />
                                Confirmer commande
                            </button>
                        )}
                    </div>
                )
            }
            if (isDone) {
                return (
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 rounded-lg px-2 py-1">
                        {node.data?.order_confirmed ? 'Commande validée ✓' : 'Stock disponible ✓'}
                    </div>
                )
            }
        }

        if (
            (node.action_type === 'email' ||
                node.action_type === 'calendar' ||
                node.action_type === 'slack' ||
                node.action_type === 'trello') &&
            (node.data?.execution_status || node.data?.execution_error)
        ) {
            if (node.data?.execution_status === 'failed') {
                return (
                    <div
                        className="text-[11px] bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/20 rounded-lg px-2 py-1 truncate"
                        title={node.data?.execution_error || ''}
                    >
                        Erreur : {node.data?.execution_error || 'Échec'}
                    </div>
                )
            }
            return (
                <div className="text-[11px] bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-300 rounded-lg px-2 py-1 truncate">
                    {node.data?.execution_status === 'simulated' ? 'Simulé (clé API absente)' : 'Exécuté automatiquement ✓'}
                </div>
            )
        }

        return null
    }

    const contextPill = renderContextPill()

    return (
        <div
            className={`group relative w-[256px] rounded-2xl border bg-white dark:bg-[#141720] shadow-lg transition-colors duration-150 ${borderClass} ${
                isSkipped ? 'opacity-50 grayscale-[40%]' : ''
            }`}
        >
            {/* Accent bar */}
            <div
                className="h-1.5 w-full rounded-t-2xl"
                style={{ backgroundColor: isSkipped ? '#64748b' : meta.accentHex }}
            />

            {/* Target Handle (Left) — except for Lancement root */}
            {!isPlay && (
                <Handle
                    type="target"
                    position={Position.Left}
                    className="!w-3 !h-3 !bg-white dark:!bg-slate-900 !border-2 !border-blue-500 hover:!scale-125 transition-transform"
                />
            )}

            {/* Source Handle(s) (Right) */}
            {isCondition ? (
                <>
                    <Handle
                        id="true"
                        type="source"
                        position={Position.Right}
                        style={{ top: '34%' }}
                        className="!w-3.5 !h-3.5 !bg-emerald-500 !border-2 !border-white dark:!border-slate-900 hover:!scale-125 transition-transform"
                    />
                    <span
                        className="pointer-events-none absolute -right-1 top-[34%] -translate-y-1/2 translate-x-full pl-1.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 select-none"
                    >
                        OUI
                    </span>
                    <Handle
                        id="false"
                        type="source"
                        position={Position.Right}
                        style={{ top: '72%' }}
                        className="!w-3.5 !h-3.5 !bg-rose-500 !border-2 !border-white dark:!border-slate-900 hover:!scale-125 transition-transform"
                    />
                    <span
                        className="pointer-events-none absolute -right-1 top-[72%] -translate-y-1/2 translate-x-full pl-1.5 text-[10px] font-bold text-rose-600 dark:text-rose-400 select-none"
                    >
                        NON
                    </span>
                </>
            ) : (
                <Handle
                    type="source"
                    position={Position.Right}
                    className="!w-3 !h-3 !bg-blue-500 !border-2 !border-white dark:!border-slate-900 hover:!scale-125 transition-transform"
                />
            )}

            {/* Body */}
            <div className="p-3.5 space-y-2.5">
                {/* Header Row: Icon + Title + Status */}
                <div className="flex items-start gap-2.5">
                    <div
                        className={`shrink-0 flex h-9 w-9 items-center justify-center rounded-xl text-white shadow-sm ${meta.iconBgClass}`}
                    >
                        <ActionIcon actionType={node.action_type} size={18} />
                    </div>

                    <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
                                {meta.shortLabel}
                            </span>
                            {/* Status pill */}
                            {isProcessing ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-600 dark:text-blue-400">
                                    <span className="h-2 w-2 rounded-full bg-blue-500 animate-ping" />
                                    Sync
                                </span>
                            ) : isDone ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                                    <Check size={10} strokeWidth={3} />
                                    Fait
                                </span>
                            ) : isError ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-1.5 py-0.5 text-[10px] font-bold text-red-600 dark:text-red-400">
                                    <AlertTriangle size={10} />
                                    Erreur
                                </span>
                            ) : isWaiting ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                                    <Clock size={10} />
                                    Attente
                                </span>
                            ) : isNext ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400">
                                    <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse" />
                                    Actif
                                </span>
                            ) : null}
                        </div>

                        {isEditing ? (
                            <input
                                autoFocus
                                value={labelDraft}
                                onChange={(e) => setLabelDraft(e.target.value)}
                                onBlur={commitRename}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitRename()
                                    if (e.key === 'Escape') {
                                        setLabelDraft(node.label)
                                        setIsEditing(false)
                                    }
                                }}
                                onClick={(e) => e.stopPropagation()}
                                className="nodrag mt-0.5 w-full rounded bg-gray-100 dark:bg-white/10 px-1.5 py-0.5 text-sm font-bold text-gray-900 dark:text-white outline-none ring-1 ring-blue-500"
                            />
                        ) : (
                            <h3
                                onDoubleClick={(e) => {
                                    e.stopPropagation()
                                    setIsEditing(true)
                                }}
                                title="Double-cliquer pour renommer"
                                className="mt-0.5 truncate text-sm font-bold text-gray-900 dark:text-white cursor-text"
                            >
                                {node.label}
                            </h3>
                        )}
                    </div>
                </div>

                {/* Live business context pill */}
                {contextPill}

                {/* Footer action bar */}
                <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-white/5">
                    <button
                        onClick={(e) => {
                            e.stopPropagation()
                            onToggleStatus(node)
                        }}
                        className={`nodrag inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                            isPlay
                                ? isDone
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-red-500/15 hover:text-red-600'
                                    : 'bg-emerald-600 text-white hover:bg-emerald-500 shadow-sm'
                                : isDone
                                ? 'bg-gray-100 dark:bg-white/10 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-white/15'
                                : 'bg-blue-600/10 text-blue-700 dark:text-blue-400 hover:bg-blue-600 hover:text-white'
                        }`}
                    >
                        {isPlay ? (
                            isDone ? (
                                <>
                                    <RotateCcw size={12} /> Réinitialiser
                                </>
                            ) : (
                                <>
                                    <Play size={12} /> Lancer
                                </>
                            )
                        ) : isDone ? (
                            <>
                                <RotateCcw size={12} /> Rouvrir
                            </>
                        ) : (
                            <>
                                <CheckCircle2 size={12} /> Valider
                            </>
                        )}
                    </button>

                    <div className="flex items-center gap-1">
                        <span
                            title={
                                clientVisible
                                    ? 'Visible sur le portail client'
                                    : 'Étape interne (masquée au client)'
                            }
                            className={`p-1 rounded-md ${
                                clientVisible
                                    ? 'text-blue-500/80 dark:text-blue-400/80'
                                    : 'text-gray-300 dark:text-gray-600'
                            }`}
                        >
                            {clientVisible ? <Eye size={13} /> : <EyeOff size={13} />}
                        </span>
                        <button
                            onClick={(e) => {
                                e.stopPropagation()
                                onConfigure(node)
                            }}
                            title="Configurer cette étape"
                            className="nodrag p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors"
                        >
                            <Settings size={14} />
                        </button>
                        <button
                            onClick={(e) => {
                                e.stopPropagation()
                                onDelete(node.id)
                            }}
                            title="Supprimer l'étape"
                            className="nodrag p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:text-red-400 dark:hover:bg-red-500/10 transition-colors"
                        >
                            <Trash2 size={14} />
                        </button>
                    </div>
                </div>
            </div>
        </div>
    )
}

export default memo(WorkflowNodeCardComponent)
