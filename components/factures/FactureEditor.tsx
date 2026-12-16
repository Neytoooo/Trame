'use client'

import Link from 'next/link'
import { useState, useEffect, useRef, useMemo, Fragment, useCallback } from 'react'
import {
    ArrowLeft,
    Lock,
    FileText,
    FileDown,
    Eye,
    Maximize2,
    MoreHorizontal,
    ChevronDown,
    ChevronRight,
    PanelRightClose,
    PanelRightOpen,
    Loader2,
    Check,
    Mail,
    BellRing,
    RotateCcw,
    Wallet,
    Save,
    X,
    Send,
    Building2,
    Calendar,
    ExternalLink,
    CheckCircle2,
    AlertCircle,
    Image as ImageIcon,
    FileCode2,
} from 'lucide-react'
import {
    updateFactureMeta,
    saveSituationProgress,
    recordFacturePayment,
    createAvoirFacture,
} from '@/app/actions/factures'
import { sendFactureEmail, sendFactureReminderEmail } from '@/app/actions/email'
import {
    generateFacturePDF,
    generateFacturePDFPreview,
} from '@/utils/generatePdf'
import { downloadFacturXXml, validateFacturXReadiness } from '@/lib/facturX'
import {
    type FacturePayment,
    type PaymentMethod,
    PAYMENT_METHOD_LABELS,
    computePaidTotal,
} from '@/lib/facturePayments'
import { useConfirm } from '@/components/ui/ConfirmProvider'

type FactureItem = {
    id: string
    description: string
    quantity: number
    unit: string
    unit_price: number
    tva: number
    article_id?: string
    components?: { name: string; quantity: number; unit: string }[]
    progress_percentage?: number
    item_type?: string
    image_url?: string
    caption?: string
    details?: any
}

const formatEur = (val: number) =>
    new Intl.NumberFormat('fr-FR', {
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(val || 0)

export default function FactureEditor({
    initialItems,
    factureId,
    devisId = null,
    chantierId = null,
    initialReference,
    initialStatus,
    initialDateEcheance,
    initialType,
    initialSituationIndex,
    initialPayments = [],
    chantierName,
    client,
    dateEmission,
    initialCompanySettings = null,
}: {
    initialItems: FactureItem[]
    factureId: string
    devisId?: string | null
    chantierId?: string | null
    articles?: any[]
    initialReference: string
    initialStatus: string
    initialDateEcheance?: string
    initialType: string
    initialSituationIndex?: number
    initialPayments?: FacturePayment[]
    chantierName?: string
    client?: any
    dateEmission?: string
    initialCompanySettings?: any
}) {
    const confirm = useConfirm()

    const [items, setItems] = useState<FactureItem[]>(initialItems)
    const [status, setStatus] = useState(initialStatus || 'en_attente')
    const [dateEcheance, setDateEcheance] = useState(
        initialDateEcheance
            ? new Date(initialDateEcheance).toISOString().split('T')[0]
            : ''
    )
    const [payments, setPayments] = useState<FacturePayment[]>(initialPayments)
    const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set())
    const [progressDirty, setProgressDirty] = useState(false)
    const [saving, setSaving] = useState(false)
    const [feedback, setFeedback] = useState<{
        type: 'success' | 'error'
        text: string
    } | null>(null)

    // Panneau droit (Aperçu PDF / Règlements & Suivi) & Menus
    const [isSidePanelOpen, setIsSidePanelOpen] = useState(true)
    const [sideTab, setSideTab] = useState<'preview' | 'payments'>('preview')
    const [isActionsMenuOpen, setIsActionsMenuOpen] = useState(false)
    const [isFullscreenPreview, setIsFullscreenPreview] = useState(false)
    const actionsMenuRef = useRef<HTMLDivElement>(null)

    // Modale envoi email / relance
    const [emailModalMode, setEmailModalMode] = useState<'send' | 'reminder' | null>(
        null
    )
    const [targetEmail, setTargetEmail] = useState(
        client?.billing_email || client?.email || ''
    )
    const [sendingEmail, setSendingEmail] = useState(false)

    // Aperçu PDF double-buffer (zéro clignotement)
    const [previewSlots, setPreviewSlots] = useState<[string | null, string | null]>([
        null,
        null,
    ])
    const [activeSlot, setActiveSlot] = useState<0 | 1>(0)
    const [pdfPageCount, setPdfPageCount] = useState<number | null>(null)
    const [isPreviewLoading, setIsPreviewLoading] = useState(false)
    const previewSlotsRef = useRef<[string | null, string | null]>([null, null])
    const activeSlotRef = useRef<0 | 1>(0)
    const pendingSwapRef = useRef<{ slot: 0 | 1; url: string } | null>(null)
    const swapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const fallbackSwapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    previewSlotsRef.current = previewSlots
    activeSlotRef.current = activeSlot
    const activePreviewUrl =
        previewSlots[activeSlot] || previewSlots[0] || previewSlots[1]

    const isSituation = initialType === 'situation'
    const isAvoir = initialType === 'avoir'
    const isAcompte = initialType === 'acompte'
    const canEditSituationProgress = isSituation && status !== 'payee'

    // Sync props
    useEffect(() => {
        setItems(initialItems)
        setProgressDirty(false)
    }, [initialItems])

    useEffect(() => {
        setStatus(initialStatus || 'en_attente')
    }, [initialStatus])

    // Fermeture menu Actions extérieur / Échap
    useEffect(() => {
        if (!isActionsMenuOpen) return
        const handleOutside = (e: MouseEvent) => {
            if (
                actionsMenuRef.current &&
                !actionsMenuRef.current.contains(e.target as Node)
            ) {
                setIsActionsMenuOpen(false)
            }
        }
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setIsActionsMenuOpen(false)
        }
        document.addEventListener('mousedown', handleOutside)
        document.addEventListener('keydown', handleEsc)
        return () => {
            document.removeEventListener('mousedown', handleOutside)
            document.removeEventListener('keydown', handleEsc)
        }
    }, [isActionsMenuOpen])

    // Totaux calculés
    const { totalHT, totalTVA, totalTTC } = useMemo(() => {
        let ht = 0
        let tva = 0
        for (const item of items) {
            const isImage =
                item.item_type === 'image' ||
                item.details?.is_image === true ||
                Boolean(item.image_url || item.details?.image_url)
            const isSection =
                item.item_type === 'section' ||
                item.item_type === 'sub_section' ||
                (item.unit_price === 0 && (!item.unit || item.unit === ''))
            if (isImage || isSection) continue
            const progress = isSituation ? item.progress_percentage ?? 100 : 100
            const lineHT =
                (Number(item.quantity) || 0) *
                (Number(item.unit_price) || 0) *
                (progress / 100)
            ht += lineHT
            tva += lineHT * ((Number(item.tva) || 10) / 100)
        }
        return { totalHT: ht, totalTVA: tva, totalTTC: ht + tva }
    }, [items, isSituation])

    const totalPaid = useMemo(() => {
        if (status === 'payee' && payments.length === 0) return Math.max(0, totalTTC)
        return computePaidTotal(payments)
    }, [payments, status, totalTTC])

    const remainingTTC = Math.max(0, totalTTC - totalPaid)
    const paidPercent =
        totalTTC > 0 ? Math.min(100, Math.round((totalPaid / totalTTC) * 100)) : 0

    // Formulaire rapide de règlement
    const [payAmount, setPayAmount] = useState(() =>
        remainingTTC > 0 ? remainingTTC.toFixed(2) : ''
    )
    const [payDate, setPayDate] = useState(
        () => new Date().toISOString().split('T')[0]
    )
    const [payMethod, setPayMethod] = useState<PaymentMethod>('virement')
    const [payNote, setPayNote] = useState('')

    useEffect(() => {
        setPayAmount(remainingTTC > 0 ? remainingTTC.toFixed(2) : '')
    }, [remainingTTC])

    const showNotice = (type: 'success' | 'error', text: string) => {
        setFeedback({ type, text })
        setTimeout(() => setFeedback(null), 4000)
    }

    // Payload PDF partagé
    const buildFacturePdfPayload = useCallback(
        () => ({
            id: factureId,
            reference: initialReference,
            status,
            type: initialType,
            situation_index: initialSituationIndex,
            date_emission: dateEmission,
            date_echeance: dateEcheance || null,
            total_ht: totalHT,
            total_ttc: totalTTC,
            factures_items: items,
            chantiers: {
                name: chantierName,
                clients: client,
            },
        }),
        [
            factureId,
            initialReference,
            status,
            initialType,
            initialSituationIndex,
            dateEmission,
            dateEcheance,
            totalHT,
            totalTTC,
            items,
            chantierName,
            client,
        ]
    )

    // Bascule double-buffer sans clignotement
    const commitSlotSwap = useCallback((slotIndex: 0 | 1, loadedUrl: string) => {
        const pending = pendingSwapRef.current
        if (!pending || pending.slot !== slotIndex || pending.url !== loadedUrl) return
        if (swapTimerRef.current) clearTimeout(swapTimerRef.current)
        if (fallbackSwapTimerRef.current) clearTimeout(fallbackSwapTimerRef.current)
        swapTimerRef.current = setTimeout(() => {
            if (
                pendingSwapRef.current?.slot === slotIndex &&
                pendingSwapRef.current?.url === loadedUrl
            ) {
                pendingSwapRef.current = null
                setActiveSlot(slotIndex)
                setIsPreviewLoading(false)
            }
        }, 260)
    }, [])

    useEffect(() => {
        let cancelled = false
        setIsPreviewLoading(true)

        const timer = setTimeout(async () => {
            try {
                const { blobUrl, pageCount } = await generateFacturePDFPreview(
                    buildFacturePdfPayload(),
                    initialCompanySettings
                )
                if (cancelled) {
                    URL.revokeObjectURL(blobUrl)
                    return
                }
                setPdfPageCount(pageCount)

                const currentSlots = previewSlotsRef.current
                const isFirstRender = !currentSlots[0] && !currentSlots[1]
                if (isFirstRender) {
                    pendingSwapRef.current = null
                    setPreviewSlots([blobUrl, null])
                    setActiveSlot(0)
                    setIsPreviewLoading(false)
                    return
                }

                const targetSlot: 0 | 1 = activeSlotRef.current === 0 ? 1 : 0
                const staleUrl = currentSlots[targetSlot]
                if (staleUrl) URL.revokeObjectURL(staleUrl)

                pendingSwapRef.current = { slot: targetSlot, url: blobUrl }
                setPreviewSlots((prev) =>
                    targetSlot === 0 ? [blobUrl, prev[1]] : [prev[0], blobUrl]
                )

                if (fallbackSwapTimerRef.current) {
                    clearTimeout(fallbackSwapTimerRef.current)
                }
                fallbackSwapTimerRef.current = setTimeout(() => {
                    if (
                        pendingSwapRef.current?.slot === targetSlot &&
                        pendingSwapRef.current?.url === blobUrl
                    ) {
                        pendingSwapRef.current = null
                        setActiveSlot(targetSlot)
                        setIsPreviewLoading(false)
                    }
                }, 900)
            } catch (err) {
                console.error('Erreur aperçu PDF facture:', err)
                if (!cancelled) setIsPreviewLoading(false)
            }
        }, 380)

        return () => {
            cancelled = true
            clearTimeout(timer)
        }
    }, [buildFacturePdfPayload, initialCompanySettings])

    useEffect(() => {
        return () => {
            if (swapTimerRef.current) clearTimeout(swapTimerRef.current)
            if (fallbackSwapTimerRef.current) clearTimeout(fallbackSwapTimerRef.current)
            previewSlotsRef.current.forEach((u) => {
                if (u) URL.revokeObjectURL(u)
            })
        }
    }, [])

    // Actions métier
    const handleStatusChange = async (nextStatus: string) => {
        setStatus(nextStatus)
        setSaving(true)
        const res = await updateFactureMeta(factureId, { status: nextStatus })
        setSaving(false)
        if (res?.error) {
            showNotice('error', res.error)
        } else {
            showNotice('success', 'Statut de la facture mis à jour.')
        }
    }

    const handleEcheanceChange = async (nextDate: string) => {
        setDateEcheance(nextDate)
        setSaving(true)
        const res = await updateFactureMeta(factureId, {
            date_echeance: nextDate || null,
        })
        setSaving(false)
        if (res?.error) {
            showNotice('error', res.error)
        } else {
            showNotice('success', "Date d'échéance enregistrée.")
        }
    }

    const handleSituationProgressChange = (id: string, pct: number) => {
        const clamped = Math.max(0, Math.min(100, pct))
        setItems((prev) =>
            prev.map((it) =>
                it.id === id ? { ...it, progress_percentage: clamped } : it
            )
        )
        setProgressDirty(true)
    }

    const handleSaveSituationProgress = async () => {
        setSaving(true)
        const res = await saveSituationProgress(
            factureId,
            items.map((it) => ({
                id: it.id,
                progress_percentage: it.progress_percentage ?? 100,
            }))
        )
        setSaving(false)
        if (res?.error) {
            showNotice('error', res.error)
        } else {
            setProgressDirty(false)
            showNotice('success', "Avancement de la situation enregistré.")
        }
    }

    const handleRecordPayment = async (e: React.FormEvent) => {
        e.preventDefault()
        const numericAmount = parseFloat(payAmount.replace(',', '.'))
        if (!numericAmount || numericAmount <= 0) {
            showNotice('error', 'Veuillez saisir un montant valide.')
            return
        }
        setSaving(true)
        const res = await recordFacturePayment(factureId, {
            amount: numericAmount,
            date: payDate,
            method: payMethod,
            note: payNote,
        })
        setSaving(false)
        if (res?.error) {
            showNotice('error', res.error)
        } else {
            if (res.payments) setPayments(res.payments)
            if (res.status) setStatus(res.status)
            setPayNote('')
            showNotice(
                'success',
                res.status === 'payee'
                    ? 'Règlement enregistré — Facture soldée et marquée Payée !'
                    : 'Règlement partiel enregistré.'
            )
        }
    }

    const handleCreateAvoir = async () => {
        setIsActionsMenuOpen(false)
        const ok = await confirm({
            title: "Créer une facture d'avoir ?",
            message: `Un avoir d'annulation (montants négatifs) sera créé en référence à la facture ${initialReference}, conformément à la réglementation comptable.`,
            confirmText: "Oui, créer l'avoir",
            cancelText: 'Annuler',
            variant: 'info',
        })
        if (!ok) return

        setSaving(true)
        const res = await createAvoirFacture(factureId)
        setSaving(false)
        if (res?.success && res.avoirId) {
            window.location.href = `/dashboard/factures/${res.avoirId}/edit`
        } else {
            showNotice('error', res?.error || "Impossible de créer l'avoir.")
        }
    }

    const handleSendEmailSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!targetEmail.trim()) {
            showNotice('error', 'Veuillez renseigner une adresse email.')
            return
        }
        setSendingEmail(true)
        try {
            const pdfBase64 = (await generateFacturePDF(
                buildFacturePdfPayload(),
                initialCompanySettings,
                true
            )) as string | undefined

            const res =
                emailModalMode === 'reminder'
                    ? await sendFactureReminderEmail(
                          {
                              reference: initialReference,
                              total_ttc: totalTTC,
                              remaining_ttc: remainingTTC,
                              date_emission: dateEmission,
                              date_echeance: dateEcheance || null,
                          },
                          targetEmail.trim(),
                          pdfBase64
                      )
                    : await sendFactureEmail(
                          {
                              reference: initialReference,
                              date_emission: dateEmission,
                              date_echeance: dateEcheance || null,
                              total_ttc: totalTTC,
                          },
                          targetEmail.trim(),
                          pdfBase64
                      )

            if (res?.error) {
                showNotice('error', res.error)
            } else {
                setEmailModalMode(null)
                showNotice(
                    'success',
                    res?.simulated
                        ? `Email simulé (sans RESEND_API_KEY) pour ${targetEmail}.`
                        : emailModalMode === 'reminder'
                        ? `Relance d'impayé envoyée à ${targetEmail}.`
                        : `Facture envoyée en PDF à ${targetEmail}.`
                )
            }
        } catch (err: any) {
            showNotice('error', err?.message || "Erreur lors de l'envoi.")
        } finally {
            setSendingEmail(false)
        }
    }

    const typeLabel = isAvoir
        ? 'Avoir'
        : isSituation
        ? `Situation n°${initialSituationIndex || 1}`
        : isAcompte
        ? 'Acompte'
        : 'Facture'

    const statusBadgeClass =
        status === 'payee'
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
            : status === 'retard'
            ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
            : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'

    const statusLabel =
        status === 'payee'
            ? 'Payée'
            : status === 'retard'
            ? 'En retard'
            : 'En attente'

    const pageCountLabel =
        pdfPageCount === null
            ? '…'
            : `${pdfPageCount} ${pdfPageCount > 1 ? 'pages' : 'page'}`

    const toggleExpand = (id: string) => {
        setExpandedItems((prev) => {
            const next = new Set(prev)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            return next
        })
    }

    return (
        <div className="h-full flex flex-col min-h-0 gap-3">
            {/* =================================================================
                1. EN-TÊTE UNIFIÉ & ÉPURÉ (Verrouillé comptabilité + Pages PDF)
               ================================================================= */}
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131B2A] px-3.5 py-2.5 shadow-2xs">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                    <Link
                        href="/dashboard/factures"
                        title="Retour aux factures"
                        className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 text-slate-500 hover:text-slate-900 hover:border-slate-300 dark:text-slate-400 dark:hover:text-white transition-colors"
                    >
                        <ArrowLeft size={15} />
                    </Link>

                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h1 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white font-mono truncate">
                                {initialReference}
                            </h1>
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                {typeLabel}
                            </span>
                            <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${statusBadgeClass}`}
                            >
                                {statusLabel}
                            </span>
                            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 border border-slate-200/80 dark:border-slate-800">
                                <Lock size={10} />
                                {canEditSituationProgress
                                    ? 'Situation (avancement modifiable)'
                                    : 'Verrouillée · Issue du devis'}
                            </span>
                            {(() => {
                                const fx = validateFacturXReadiness(
                                    {
                                        reference: initialReference,
                                        type: initialType,
                                        date_emission: dateEmission,
                                        date_echeance: dateEcheance,
                                        items,
                                        client,
                                        chantierName,
                                    },
                                    initialCompanySettings
                                )
                                return (
                                    <span
                                        title={
                                            fx.warnings.length === 0
                                                ? 'Factur-X 1.0 (EN 16931) : 100 % conforme — XML embarqué automatiquement dans chaque PDF'
                                                : `Factur-X EN 16931 (${fx.score} %) — Champs à compléter : ${fx.warnings.join(' · ')}`
                                        }
                                        className={`hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                            fx.ready && fx.warnings.length === 0
                                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800'
                                                : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-800'
                                        }`}
                                    >
                                        <FileCode2 size={10} />
                                        Factur-X EN 16931
                                        {fx.warnings.length > 0 ? ` (${fx.score}%)` : ' ✓'}
                                    </span>
                                )
                            })()}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            <span className="truncate max-w-[200px]">
                                {chantierName || 'Chantier'}
                            </span>
                            {client?.name && (
                                <>
                                    <span className="text-slate-300 dark:text-slate-700">
                                        ·
                                    </span>
                                    <span className="truncate max-w-[180px]">
                                        {client.name}
                                    </span>
                                </>
                            )}
                            <span className="text-slate-300 dark:text-slate-700">·</span>
                            <button
                                type="button"
                                onClick={() => {
                                    setIsSidePanelOpen(true)
                                    setSideTab('preview')
                                }}
                                className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                            >
                                <FileText size={11} />
                                <span>PDF : {pageCountLabel}</span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* Droite : 3 contrôles calmes */}
                <div className="flex items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => setIsSidePanelOpen((prev) => !prev)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                            isSidePanelOpen
                                ? 'bg-slate-100/90 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
                                : 'bg-white dark:bg-transparent border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                    >
                        {isSidePanelOpen ? (
                            <PanelRightClose size={14} />
                        ) : (
                            <PanelRightOpen size={14} />
                        )}
                        <span className="hidden sm:inline">Aperçu PDF</span>
                        {pdfPageCount !== null && (
                            <span className="px-1.5 py-0.2 rounded-md text-[10px] font-mono font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                                {pdfPageCount} p.
                            </span>
                        )}
                    </button>

                    {/* Menu Actions */}
                    <div ref={actionsMenuRef} className="relative">
                        <button
                            type="button"
                            onClick={() => setIsActionsMenuOpen((prev) => !prev)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B2A] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
                        >
                            <MoreHorizontal size={14} />
                            <span className="hidden sm:inline">Actions</span>
                            <ChevronDown size={12} className="opacity-60" />
                        </button>

                        {isActionsMenuOpen && (
                            <div className="absolute right-0 mt-1.5 w-64 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B2A] shadow-xl py-1.5 z-40">
                                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                    Client & PDF
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsActionsMenuOpen(false)
                                        setEmailModalMode('send')
                                    }}
                                    className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5 cursor-pointer"
                                >
                                    <Mail size={14} className="text-indigo-500" />
                                    Envoyer par email (PDF joint)
                                </button>
                                {!isAvoir && status !== 'payee' && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsActionsMenuOpen(false)
                                            setEmailModalMode('reminder')
                                        }}
                                        className="w-full px-3 py-2 text-left text-xs text-amber-700 dark:text-amber-400 hover:bg-amber-50/70 dark:hover:bg-amber-500/10 flex items-center gap-2.5 cursor-pointer"
                                    >
                                        <BellRing size={14} />
                                        Envoyer une relance d&apos;impayé
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsActionsMenuOpen(false)
                                        generateFacturePDF(
                                            buildFacturePdfPayload(),
                                            initialCompanySettings
                                        )
                                    }}
                                    className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5 cursor-pointer"
                                >
                                    <FileDown size={14} className="text-slate-400" />
                                    Télécharger PDF Factur-X
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsActionsMenuOpen(false)
                                        downloadFacturXXml(
                                            buildFacturePdfPayload(),
                                            initialCompanySettings
                                        )
                                    }}
                                    className="w-full px-3 py-2 text-left text-xs text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50/70 dark:hover:bg-indigo-500/10 flex items-center gap-2.5 cursor-pointer"
                                >
                                    <FileCode2 size={14} />
                                    Exporter XML Factur-X (EN 16931)
                                </button>

                                {!isAvoir && (
                                    <>
                                        <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                                        <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                            Comptabilité
                                        </div>
                                        <button
                                            type="button"
                                            disabled={saving}
                                            onClick={handleCreateAvoir}
                                            className="w-full px-3 py-2 text-left text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-500/10 flex items-center gap-2.5 cursor-pointer"
                                        >
                                            <RotateCcw size={14} />
                                            Créer une facture d&apos;avoir
                                        </button>
                                    </>
                                )}

                                {(devisId || chantierId) && (
                                    <>
                                        <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                                        {devisId && (
                                            <Link
                                                href={`/dashboard/devis/${devisId}/edit`}
                                                onClick={() => setIsActionsMenuOpen(false)}
                                                className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5"
                                            >
                                                <ExternalLink
                                                    size={14}
                                                    className="text-slate-400"
                                                />
                                                Voir le devis d&apos;origine
                                            </Link>
                                        )}
                                        {chantierId && (
                                            <Link
                                                href={`/dashboard/chantiers/${chantierId}`}
                                                onClick={() => setIsActionsMenuOpen(false)}
                                                className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5"
                                            >
                                                <Building2
                                                    size={14}
                                                    className="text-slate-400"
                                                />
                                                Ouvrir la fiche chantier
                                            </Link>
                                        )}
                                    </>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Action principale contextuelle */}
                    {canEditSituationProgress && progressDirty ? (
                        <button
                            type="button"
                            disabled={saving}
                            onClick={handleSaveSituationProgress}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                        >
                            {saving ? (
                                <Loader2 size={13} className="animate-spin" />
                            ) : (
                                <Save size={13} />
                            )}
                            <span>Enregistrer l&apos;avancement</span>
                        </button>
                    ) : !isAvoir && status !== 'payee' ? (
                        <button
                            type="button"
                            onClick={() => {
                                setIsSidePanelOpen(true)
                                setSideTab('payments')
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs transition-colors cursor-pointer"
                        >
                            <Wallet size={13} />
                            <span>Enregistrer un règlement</span>
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() =>
                                generateFacturePDF(
                                    buildFacturePdfPayload(),
                                    initialCompanySettings
                                )
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs transition-colors cursor-pointer"
                        >
                            <FileDown size={13} />
                            <span>Télécharger PDF</span>
                        </button>
                    )}
                </div>
            </div>

            {feedback && (
                <div
                    className={`shrink-0 px-3.5 py-2 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
                        feedback.type === 'success'
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                    }`}
                >
                    <span className="flex items-center gap-2">
                        {feedback.type === 'success' ? (
                            <CheckCircle2 size={14} />
                        ) : (
                            <AlertCircle size={14} />
                        )}
                        {feedback.text}
                    </span>
                    <button
                        type="button"
                        onClick={() => setFeedback(null)}
                        className="opacity-60 hover:opacity-100 cursor-pointer"
                    >
                        <X size={13} />
                    </button>
                </div>
            )}

            {/* =================================================================
                2. ESPACE DE CONSULTATION (Tableau lecture seule + Aperçu PDF / Règlements)
               ================================================================= */}
            <div className="flex-1 min-h-0 flex flex-col xl:flex-row gap-3">
                {/* ZONE GAUCHE : DÉTAIL DES LIGNES VERROUILLÉES */}
                <div className="flex-1 min-w-0 min-h-0 flex flex-col rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131B2A] shadow-2xs overflow-hidden">
                    {/* Bandeau discret d'information comptable */}
                    <div className="shrink-0 px-4 py-2 border-b border-slate-100 dark:border-slate-800/90 bg-slate-50/60 dark:bg-[#0E1524]/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="flex items-center gap-1.5">
                            <Lock size={12} className="text-slate-400 shrink-0" />
                            {canEditSituationProgress
                                ? "Facture de situation : ajustez le pourcentage d'avancement ligne par ligne. Les désignations et prix unitaires issus du devis sont verrouillés."
                                : "Document comptable verrouillé (généré depuis le devis). Pour annuler ou corriger cette facture, utilisez l'action « Créer une facture d'avoir »."}
                        </span>
                        <span className="font-mono text-slate-400 tabular-nums shrink-0">
                            {items.length} {items.length > 1 ? 'lignes' : 'ligne'}
                        </span>
                    </div>

                    {/* Tableau lecture seule */}
                    <div className="flex-1 min-h-0 overflow-x-auto overflow-y-auto">
                        <table className="w-full text-left text-sm text-slate-600 dark:text-slate-300">
                            <thead className="sticky top-0 z-10 bg-slate-50/95 dark:bg-[#0E1524]/95 backdrop-blur-xs border-b border-slate-200/80 dark:border-slate-800 text-[10px] uppercase text-slate-400 dark:text-slate-500 font-semibold tracking-wider">
                                <tr>
                                    <th className="px-4 py-2.5">Désignation</th>
                                    <th className="px-3 py-2.5 w-16 text-center">Qté</th>
                                    <th className="px-3 py-2.5 w-16 text-center">Unité</th>
                                    <th className="px-3 py-2.5 w-24 text-right">PU HT</th>
                                    {isSituation && (
                                        <th className="px-3 py-2.5 w-24 text-center">
                                            Avancement
                                        </th>
                                    )}
                                    <th className="px-3 py-2.5 w-14 text-right">TVA</th>
                                    <th className="px-4 py-2.5 w-28 text-right">Total HT</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                                {items.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={isSituation ? 7 : 6}
                                            className="py-16 text-center text-xs text-slate-400"
                                        >
                                            Aucune ligne sur cette facture.
                                        </td>
                                    </tr>
                                ) : (
                                    items.map((item) => {
                                        const photoUrl =
                                            item.image_url || item.details?.image_url || ''
                                        const isImage =
                                            item.item_type === 'image' ||
                                            item.details?.is_image === true ||
                                            Boolean(photoUrl)

                                        if (isImage) {
                                            return (
                                                <tr
                                                    key={item.id}
                                                    className="bg-slate-50/40 dark:bg-white/[0.015]"
                                                >
                                                    <td
                                                        colSpan={isSituation ? 7 : 6}
                                                        className="px-4 py-2.5"
                                                    >
                                                        <div className="flex items-center gap-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0E1524] p-2">
                                                            {photoUrl ? (
                                                                <img
                                                                    src={photoUrl}
                                                                    alt={
                                                                        item.caption ||
                                                                        item.description ||
                                                                        'Photo facture'
                                                                    }
                                                                    className="h-16 w-26 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shrink-0"
                                                                />
                                                            ) : (
                                                                <div className="h-16 w-26 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                                                                    <ImageIcon size={16} />
                                                                </div>
                                                            )}
                                                            <div className="min-w-0">
                                                                <span className="text-[10px] font-medium text-slate-400 block">
                                                                    Photo issue du devis (incluse dans le PDF)
                                                                </span>
                                                                <p className="text-xs font-medium text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                                                                    {item.caption ||
                                                                        item.description ||
                                                                        'Photo / Constat chantier'}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )
                                        }

                                        const isSection =
                                            item.item_type === 'section' ||
                                            item.item_type === 'sub_section' ||
                                            (item.unit_price === 0 &&
                                                (!item.unit || item.unit === ''))

                                        if (isSection) {
                                            return (
                                                <tr
                                                    key={item.id}
                                                    className="bg-slate-50/90 dark:bg-slate-800/35"
                                                >
                                                    <td
                                                        colSpan={isSituation ? 7 : 6}
                                                        className="px-4 py-2 font-bold text-xs uppercase tracking-wide text-slate-800 dark:text-slate-100"
                                                    >
                                                        {item.description}
                                                    </td>
                                                </tr>
                                            )
                                        }

                                        const progress = isSituation
                                            ? item.progress_percentage ?? 100
                                            : 100
                                        const lineHT =
                                            (Number(item.quantity) || 0) *
                                            (Number(item.unit_price) || 0) *
                                            (progress / 100)

                                        return (
                                            <Fragment key={item.id}>
                                                <tr className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors">
                                                    <td className="px-4 py-2.5 text-xs font-medium text-slate-900 dark:text-slate-100">
                                                        <div className="flex items-center gap-1.5">
                                                            {item.components &&
                                                                item.components.length >
                                                                    0 && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            toggleExpand(
                                                                                item.id
                                                                            )
                                                                        }
                                                                        className="text-slate-400 hover:text-indigo-500 cursor-pointer"
                                                                    >
                                                                        <ChevronRight
                                                                            size={13}
                                                                            className={`transition-transform ${
                                                                                expandedItems.has(
                                                                                    item.id
                                                                                )
                                                                                    ? 'rotate-90'
                                                                                    : ''
                                                                            }`}
                                                                        />
                                                                    </button>
                                                                )}
                                                            <span>{item.description}</span>
                                                        </div>
                                                    </td>
                                                    <td className="px-3 py-2.5 text-center text-xs tabular-nums text-slate-700 dark:text-slate-300">
                                                        {item.quantity}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-center font-mono text-[11px] text-slate-500">
                                                        {item.unit || 'u'}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-right text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                                        {formatEur(item.unit_price)}
                                                    </td>
                                                    {isSituation && (
                                                        <td className="px-3 py-2.5 text-center">
                                                            {canEditSituationProgress ? (
                                                                <div className="inline-flex items-center gap-1">
                                                                    <input
                                                                        type="number"
                                                                        min={0}
                                                                        max={100}
                                                                        value={progress}
                                                                        onChange={(e) =>
                                                                            handleSituationProgressChange(
                                                                                item.id,
                                                                                parseFloat(
                                                                                    e.target
                                                                                        .value
                                                                                ) || 0
                                                                            )
                                                                        }
                                                                        className="w-12 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50/40 dark:bg-indigo-950/30 px-1.5 py-0.5 text-center text-xs font-semibold text-indigo-700 dark:text-indigo-300 outline-none tabular-nums"
                                                                    />
                                                                    <span className="text-[11px] text-slate-400">
                                                                        %
                                                                    </span>
                                                                </div>
                                                            ) : (
                                                                <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
                                                                    {progress}%
                                                                </span>
                                                            )}
                                                        </td>
                                                    )}
                                                    <td className="px-3 py-2.5 text-right text-[11px] text-slate-400 tabular-nums">
                                                        {item.tva || 10}%
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                                                        {formatEur(lineHT)}
                                                    </td>
                                                </tr>

                                                {item.components &&
                                                    expandedItems.has(item.id) && (
                                                        <tr className="bg-slate-50/60 dark:bg-white/[0.02]">
                                                            <td
                                                                colSpan={isSituation ? 7 : 6}
                                                                className="px-4 py-2 pl-10 text-xs text-slate-500"
                                                            >
                                                                <div className="text-[10px] uppercase font-semibold text-slate-400 mb-1">
                                                                    Composition de l&apos;ouvrage
                                                                </div>
                                                                {item.components.map(
                                                                    (c, i) => (
                                                                        <div
                                                                            key={i}
                                                                            className="flex gap-3 text-[11px]"
                                                                        >
                                                                            <span className="font-mono text-slate-400">
                                                                                {c.quantity}{' '}
                                                                                {c.unit}
                                                                            </span>
                                                                            <span>
                                                                                {c.name}
                                                                            </span>
                                                                        </div>
                                                                    )
                                                                )}
                                                            </td>
                                                        </tr>
                                                    )}
                                            </Fragment>
                                        )
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Pied de tableau : Synthèse Financière & Reste à payer */}
                    <div className="shrink-0 bg-slate-50/90 dark:bg-[#0E1524] border-t border-slate-200/90 dark:border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 text-xs">
                            {!isAvoir && (
                                <>
                                    <span className="text-slate-500 dark:text-slate-400">
                                        Encaissé :{' '}
                                        <strong className="font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                                            {formatEur(totalPaid)}
                                        </strong>
                                    </span>
                                    <span className="text-slate-300 dark:text-slate-700">
                                        ·
                                    </span>
                                    <span className="text-slate-500 dark:text-slate-400">
                                        Reste à payer :{' '}
                                        <strong
                                            className={`font-mono tabular-nums ${
                                                remainingTTC > 0
                                                    ? 'text-amber-600 dark:text-amber-400'
                                                    : 'text-emerald-600 dark:text-emerald-400'
                                            }`}
                                        >
                                            {formatEur(remainingTTC)}
                                        </strong>
                                    </span>
                                </>
                            )}
                        </div>

                        <div className="flex items-center gap-4 text-xs">
                            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                <span>HT</span>
                                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                                    {formatEur(totalHT)}
                                </span>
                            </div>
                            <div className="hidden sm:flex items-center gap-1.5 text-slate-400">
                                <span>TVA</span>
                                <span className="font-mono tabular-nums">
                                    {formatEur(totalTVA)}
                                </span>
                            </div>
                            <div className="h-4 w-px bg-slate-200 dark:bg-slate-800" />
                            <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                    TTC
                                </span>
                                <span className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                                    {formatEur(totalTTC)}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* ZONE DROITE : APERÇU PDF LIVE + RÈGLEMENTS & SUIVI */}
                {isSidePanelOpen && (
                    <div className="w-full xl:w-[440px] 2xl:w-[500px] shrink-0 h-[520px] xl:h-full min-h-0 flex flex-col rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131B2A] shadow-2xs overflow-hidden">
                        {/* Onglets */}
                        <div className="shrink-0 px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                            <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-[#0E1524] border border-slate-200/70 dark:border-slate-800">
                                <button
                                    type="button"
                                    onClick={() => setSideTab('preview')}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                                        sideTab === 'preview'
                                            ? 'bg-white dark:bg-[#1A253A] text-slate-900 dark:text-white shadow-2xs font-semibold'
                                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                    }`}
                                >
                                    <Eye size={13} />
                                    <span>Aperçu PDF</span>
                                    {pdfPageCount !== null && (
                                        <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                                            {pdfPageCount} p.
                                        </span>
                                    )}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSideTab('payments')}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                                        sideTab === 'payments'
                                            ? 'bg-white dark:bg-[#1A253A] text-slate-900 dark:text-white shadow-2xs font-semibold'
                                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                    }`}
                                >
                                    <Wallet size={13} />
                                    <span>Règlements</span>
                                </button>
                            </div>

                            {sideTab === 'preview' && (
                                <div className="flex items-center gap-1">
                                    <button
                                        type="button"
                                        onClick={() => setIsFullscreenPreview(true)}
                                        title="Agrandir l'aperçu PDF"
                                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                    >
                                        <Maximize2 size={14} />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            generateFacturePDF(
                                                buildFacturePdfPayload(),
                                                initialCompanySettings
                                            )
                                        }
                                        title="Télécharger le PDF"
                                        className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/15 transition-colors cursor-pointer"
                                    >
                                        <FileDown size={14} />
                                    </button>
                                </div>
                            )}
                        </div>

                        {sideTab === 'preview' ? (
                            <div className="flex-1 min-h-0 flex flex-col">
                                <div className="shrink-0 px-3 py-1.5 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0E1524]/50 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
                                    <div className="flex items-center gap-2">
                                        {isPreviewLoading ? (
                                            <Loader2
                                                size={12}
                                                className="animate-spin text-indigo-500"
                                            />
                                        ) : (
                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                        )}
                                        <span className="font-semibold tabular-nums">
                                            {pdfPageCount === null
                                                ? 'Génération…'
                                                : `${pdfPageCount} ${
                                                      pdfPageCount > 1 ? 'pages' : 'page'
                                                  } A4`}
                                        </span>
                                    </div>
                                    <span className="text-slate-400">
                                        Document officiel
                                    </span>
                                </div>

                                <div className="relative flex-1 min-h-0 bg-slate-200/70 dark:bg-[#0A0F1B] p-2.5 flex flex-col">
                                    {activePreviewUrl ? (
                                        <div className="relative flex-1 min-h-0 w-full rounded-xl overflow-hidden bg-white border border-slate-300/70 dark:border-slate-700/60 shadow-sm">
                                            {([0, 1] as const).map((slotIdx) => {
                                                const slotUrl = previewSlots[slotIdx]
                                                if (!slotUrl) return null
                                                const isVisible = activeSlot === slotIdx
                                                return (
                                                    <iframe
                                                        key={slotIdx}
                                                        src={`${slotUrl}#toolbar=0&navpanes=0&view=FitH`}
                                                        title={`Aperçu PDF facture (${slotIdx + 1})`}
                                                        onLoad={() =>
                                                            commitSlotSwap(slotIdx, slotUrl)
                                                        }
                                                        className={`absolute inset-0 w-full h-full bg-white border-0 ${
                                                            isVisible
                                                                ? 'z-10 pointer-events-auto'
                                                                : 'z-0 pointer-events-none'
                                                        }`}
                                                    />
                                                )
                                            })}
                                        </div>
                                    ) : (
                                        <div className="flex-1 flex flex-col items-center justify-center text-slate-400 gap-2 text-xs">
                                            <Loader2
                                                size={18}
                                                className="animate-spin text-indigo-500"
                                            />
                                            <span>Préparation de l&apos;aperçu PDF…</span>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : (
                            /* ONGLET 2 : RÈGLEMENTS & SUIVI */
                            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-5">
                                {/* Statut & Échéance */}
                                <div className="grid grid-cols-2 gap-2.5">
                                    <div>
                                        <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                            Statut
                                        </label>
                                        <select
                                            value={status}
                                            onChange={(e) =>
                                                handleStatusChange(e.target.value)
                                            }
                                            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1524] px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                                        >
                                            <option value="en_attente">En attente</option>
                                            <option value="payee">Payée</option>
                                            <option value="retard">En retard</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1 flex items-center gap-1">
                                            <Calendar size={11} />
                                            Échéance
                                        </label>
                                        <input
                                            type="date"
                                            value={dateEcheance}
                                            onChange={(e) =>
                                                handleEcheanceChange(e.target.value)
                                            }
                                            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1524] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                                        />
                                    </div>
                                </div>

                                {/* Progression encaissement */}
                                {!isAvoir && (
                                    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1524] p-3.5 space-y-2.5">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                                                Encaissement ({paidPercent}%)
                                            </span>
                                            <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                                                {formatEur(totalPaid)} / {formatEur(totalTTC)}
                                            </span>
                                        </div>
                                        <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                            <div
                                                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                                                style={{ width: `${paidPercent}%` }}
                                            />
                                        </div>
                                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                                            <span>Reste à percevoir TTC</span>
                                            <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                                                {formatEur(remainingTTC)}
                                            </span>
                                        </div>
                                    </div>
                                )}

                                {/* Formulaire d'ajout de règlement */}
                                {!isAvoir && remainingTTC > 0 && (
                                    <form
                                        onSubmit={handleRecordPayment}
                                        className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3"
                                    >
                                        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                            Enregistrer un paiement
                                        </h3>

                                        <div className="grid grid-cols-2 gap-2.5">
                                            <div>
                                                <label className="block text-[11px] text-slate-500 mb-1">
                                                    Montant (€ TTC)
                                                </label>
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    min="0.01"
                                                    value={payAmount}
                                                    onChange={(e) =>
                                                        setPayAmount(e.target.value)
                                                    }
                                                    required
                                                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1524] px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[11px] text-slate-500 mb-1">
                                                    Date
                                                </label>
                                                <input
                                                    type="date"
                                                    value={payDate}
                                                    onChange={(e) =>
                                                        setPayDate(e.target.value)
                                                    }
                                                    required
                                                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1524] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                                                />
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 gap-2.5">
                                            <div>
                                                <label className="block text-[11px] text-slate-500 mb-1">
                                                    Mode
                                                </label>
                                                <select
                                                    value={payMethod}
                                                    onChange={(e) =>
                                                        setPayMethod(
                                                            e.target.value as PaymentMethod
                                                        )
                                                    }
                                                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1524] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                                                >
                                                    {Object.entries(
                                                        PAYMENT_METHOD_LABELS
                                                    ).map(([k, label]) => (
                                                        <option key={k} value={k}>
                                                            {label}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div>
                                                <label className="block text-[11px] text-slate-500 mb-1">
                                                    Référence / Note
                                                </label>
                                                <input
                                                    type="text"
                                                    value={payNote}
                                                    onChange={(e) =>
                                                        setPayNote(e.target.value)
                                                    }
                                                    placeholder="Ex: Vir. #4812"
                                                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1524] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                                                />
                                            </div>
                                        </div>

                                        <button
                                            type="submit"
                                            disabled={saving}
                                            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer disabled:opacity-50"
                                        >
                                            {saving ? (
                                                <Loader2
                                                    size={13}
                                                    className="animate-spin"
                                                />
                                            ) : (
                                                <Check size={13} />
                                            )}
                                            Valider cet encaissement
                                        </button>
                                    </form>
                                )}

                                {/* Historique des règlements */}
                                {payments.length > 0 && (
                                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
                                        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                            Historique des règlements ({payments.length})
                                        </h3>
                                        <div className="space-y-1.5">
                                            {payments.map((p) => (
                                                <div
                                                    key={p.id}
                                                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50/70 dark:bg-[#0E1524] border border-slate-200/70 dark:border-slate-800 text-xs"
                                                >
                                                    <div>
                                                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                                                            {PAYMENT_METHOD_LABELS[
                                                                p.method
                                                            ] || p.method}
                                                        </p>
                                                        <p className="text-[10px] text-slate-400">
                                                            {new Date(
                                                                p.date
                                                            ).toLocaleDateString('fr-FR')}
                                                            {p.note ? ` · ${p.note}` : ''}
                                                        </p>
                                                    </div>
                                                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                                        +{formatEur(p.amount)}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* MODAL APERÇU PDF PLEIN ÉCRAN */}
            {isFullscreenPreview && (
                <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6">
                    <div className="w-full max-w-5xl h-[90vh] rounded-2xl bg-white dark:bg-[#131B2A] border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
                        <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <FileText size={16} className="text-indigo-500" />
                                <span className="text-sm font-bold text-slate-900 dark:text-white">
                                    Facture {initialReference}
                                </span>
                                {pdfPageCount !== null && (
                                    <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                                        {pdfPageCount}{' '}
                                        {pdfPageCount > 1 ? 'pages' : 'page'} A4
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() =>
                                        generateFacturePDF(
                                            buildFacturePdfPayload(),
                                            initialCompanySettings
                                        )
                                    }
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                                >
                                    <FileDown size={13} />
                                    Télécharger
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIsFullscreenPreview(false)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                                >
                                    <X size={16} />
                                </button>
                            </div>
                        </div>
                        <div className="flex-1 min-h-0 bg-slate-200/70 dark:bg-[#0A0F1B] p-4">
                            {activePreviewUrl && (
                                <iframe
                                    src={`${activePreviewUrl}#toolbar=1&navpanes=0&view=FitH`}
                                    title="Aperçu PDF facture plein écran"
                                    className="w-full h-full rounded-xl bg-white border border-slate-300 dark:border-slate-700"
                                />
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL ENVOI EMAIL / RELANCE IMPAYÉ */}
            {emailModalMode && (
                <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
                    <form
                        onSubmit={handleSendEmailSubmit}
                        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131B2A] border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4"
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                {emailModalMode === 'reminder' ? (
                                    <BellRing size={16} className="text-amber-500" />
                                ) : (
                                    <Mail size={16} className="text-indigo-500" />
                                )}
                                {emailModalMode === 'reminder'
                                    ? "Envoyer une relance d'impayé"
                                    : 'Envoyer la facture par email'}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setEmailModalMode(null)}
                                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            {emailModalMode === 'reminder'
                                ? `Une relance polie avec le reste à payer (${formatEur(
                                      remainingTTC
                                  )}) et le PDF de la facture ${initialReference} en pièce jointe sera envoyée.`
                                : `La facture ${initialReference} (${formatEur(
                                      totalTTC
                                  )} TTC) sera envoyée au client avec le PDF officiel en pièce jointe.`}
                        </p>

                        <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                                Email destinataire
                            </label>
                            <input
                                type="email"
                                required
                                value={targetEmail}
                                onChange={(e) => setTargetEmail(e.target.value)}
                                placeholder="client@exemple.fr"
                                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1524] px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                            />
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                            <button
                                type="button"
                                onClick={() => setEmailModalMode(null)}
                                className="px-3 py-1.5 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            >
                                Annuler
                            </button>
                            <button
                                type="submit"
                                disabled={sendingEmail}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer disabled:opacity-50"
                            >
                                {sendingEmail ? (
                                    <Loader2 size={13} className="animate-spin" />
                                ) : (
                                    <Send size={13} />
                                )}
                                Envoyer
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    )
}
