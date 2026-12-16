'use client'

import Link from 'next/link'
import { useState, useEffect, useRef, useMemo, Fragment, useCallback } from 'react'
import {
    Plus,
    Trash2,
    Save,
    Calculator,
    Loader2,
    FileText,
    ChevronRight,
    ChevronDown,
    Layout,
    GripVertical,
    Wallet,
    Calendar,
    Sliders,
    FolderPlus,
    Building2,
    ShieldCheck,
    CheckCircle2,
    FileDown,
    Image as ImageIcon,
    ArrowUp,
    ArrowDown,
    Upload,
    Box,
    BookmarkPlus,
    Laptop,
    FolderArchive,
    X,
    PenTool,
    ArrowLeft,
    Eye,
    Maximize2,
    MoreHorizontal,
    PanelRightClose,
    PanelRightOpen,
    SlidersHorizontal,
    Camera,
    Check,
    Info,
    Copy,
    FileCheck2,
} from 'lucide-react'
import ArticleSelector from './ArticleSelector'
import CalculatorPopover from './CalculatorPopover'
import DevisLineDetailModal, { DevisLineData } from './DevisLineDetailModal'
import DevisPdfExportModal from './DevisPdfExportModal'
import ImportToLibraryModal from './ImportToLibraryModal'
import SendSignatureModal, { type DevisSignatureRecord } from './SendSignatureModal'
import DepotPhotoPickerModal from './DepotPhotoPickerModal'
import { DepotPhoto } from '@/types/depot'
import { saveDevis, deleteDevisItem, duplicateDevis } from '@/app/actions/devis'
import { generateAttestationTvaPDF } from '@/utils/attestationTvaPdf'
import {
    generateCustomDevisPDF,
    generateCustomDevisPDFPreview,
} from '@/utils/generatePdf'
import { DevisPdfColumnConfig, DEFAULT_PDF_PRESETS } from '@/types/pdfExport'
import { useConfirm } from '@/components/ui/ConfirmProvider'
import { createClient } from '@/utils/supabase/client'
import type { DevisBtpMetadata } from '@/lib/devisMetadata'

// Format étendu d'une ligne de devis BTP
export type DevisItem = {
    id: string
    description: string
    quantity: number
    unit: string
    unit_price: number
    tva: number
    article_id?: string
    components?: { name: string; quantity: number; unit: string }[]
    item_type?: 'item' | 'section' | 'sub_section' | 'image'
    details?: any
    image_url?: string
    caption?: string
    // Champs BTP enrichis (issus de Batiecom)
    reference?: string
    complement?: string
    discount_pct?: number
    cost_mat?: number
    cost_mo?: number
    cost_fg_pct?: number
    cost_total?: number
    margin?: number
    margin_pct?: number
    dont_totalize?: boolean
    copy_to_schedule?: boolean
    billed_pct?: number
    commercial?: string
    technicien?: string
}

const formatEur = (val: number) =>
    new Intl.NumberFormat('fr-FR', {
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(val || 0)

function getInitialPdfConfig(): DevisPdfColumnConfig {
    if (typeof window !== 'undefined') {
        const saved = localStorage.getItem('trame_pdf_config_devis')
        if (saved) {
            try {
                return JSON.parse(saved)
            } catch {
                // fallback
            }
        }
    }
    return DEFAULT_PDF_PRESETS.ARCHITECTE_MOE.config
}

export default function DevisEditor({
    initialItems,
    devisId,
    articles,
    initialName,
    initialStatus,
    reference,
    dateEmission,
    chantierId = 'chantiers',
    chantierName,
    client,
    initialSignature = null,
    initialCompanySettings = null,
    initialBtpMetadata = {},
    defaultOwnerName = '',
}: {
    initialItems: DevisItem[]
    devisId: string
    articles: any[]
    initialName: string
    initialStatus: string
    reference?: string
    dateEmission?: string
    chantierId?: string
    chantierName?: string
    client?: any
    initialSignature?: DevisSignatureRecord | null
    initialCompanySettings?: any
    initialBtpMetadata?: DevisBtpMetadata
    defaultOwnerName?: string
}) {
    const confirm = useConfirm()
    const [items, setItems] = useState<DevisItem[]>(initialItems)
    const [name, setName] = useState(initialName)
    const [devisStatus, setDevisStatus] = useState(initialStatus)
    const [loading, setLoading] = useState(false)
    const [justSaved, setJustSaved] = useState(false)
    const [isSelectorOpen, setIsSelectorOpen] = useState(false)
    const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set())

    // Panneau latéral droit (Aperçu PDF en direct / Infos chantier) & menu Actions
    const [isSidePanelOpen, setIsSidePanelOpen] = useState(true)
    const [sideTab, setSideTab] = useState<'preview' | 'infos'>('preview')
    const [isActionsMenuOpen, setIsActionsMenuOpen] = useState(false)
    const [isFullscreenPreview, setIsFullscreenPreview] = useState(false)
    const actionsMenuRef = useRef<HTMLDivElement>(null)

    // État Aperçu PDF double-buffer (zéro clignotement) + nombre exact de pages
    const [pdfConfig, setPdfConfig] = useState<DevisPdfColumnConfig>(getInitialPdfConfig)
    const [previewSlots, setPreviewSlots] = useState<[string | null, string | null]>([null, null])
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
    const activePreviewUrl = previewSlots[activeSlot] || previewSlots[0] || previewSlots[1]

    // Modals Choix Image & Dépôt Photos (Web & KOTA Mobile)
    const [isImageChoiceOpen, setIsImageChoiceOpen] = useState(false)
    const [isDepotPickerOpen, setIsDepotPickerOpen] = useState(false)
    const [replacingItemId, setReplacingItemId] = useState<string | null>(null)

    // Calculator State
    const [calcModalOpen, setCalcModalOpen] = useState(false)
    const [currentCalcItem, setCurrentCalcItem] = useState<string | null>(null)

    // Modal Détail de Ligne & Déboursé
    const [detailModalOpen, setDetailModalOpen] = useState(false)
    const [currentDetailItem, setCurrentDetailItem] = useState<DevisItem | null>(null)

    // Champs Pro BTP (persistés en base et synchronisés avec le PDF)
    const defaultClientAddress = [
        client?.address_line1,
        [client?.zip_code, client?.city].filter(Boolean).join(' '),
    ]
        .filter(Boolean)
        .join(', ')

    const [metier, setMetier] = useState(initialBtpMetadata?.metier || '')
    const [missionType, setMissionType] = useState(initialBtpMetadata?.missionType || '')
    const [payeurName, setPayeurName] = useState(
        initialBtpMetadata?.payeurName ?? client?.name ?? ''
    )
    const [payeurAddress, setPayeurAddress] = useState(
        initialBtpMetadata?.payeurAddress ?? defaultClientAddress
    )
    const [technicien, setTechnicien] = useState(
        initialBtpMetadata?.technicien ?? defaultOwnerName
    )
    const [commercial, setCommercial] = useState(
        initialBtpMetadata?.commercial ?? defaultOwnerName
    )
    const [acomptePct, setAcomptePct] = useState(
        typeof initialBtpMetadata?.acomptePct === 'number'
            ? initialBtpMetadata.acomptePct
            : 30
    )

    const [isPdfModalOpen, setIsPdfModalOpen] = useState(false)
    const [isSignatureModalOpen, setIsSignatureModalOpen] = useState(false)
    const [signatureInfo, setSignatureInfo] = useState<DevisSignatureRecord | null>(
        initialSignature
    )
    const [isImportToBiblioOpen, setIsImportToBiblioOpen] = useState(false)
    const [localArticles, setLocalArticles] = useState<any[]>(articles || [])

    // Sync props
    useEffect(() => {
        setItems(initialItems)
    }, [initialItems])

    useEffect(() => {
        setName(initialName)
    }, [initialName])

    useEffect(() => {
        setLocalArticles(articles || [])
    }, [articles])

    useEffect(() => {
        setDevisStatus(initialStatus)
    }, [initialStatus])

    useEffect(() => {
        if (initialSignature) {
            setSignatureInfo(initialSignature)
            if (initialSignature.status === 'signed') {
                setDevisStatus('signe')
            } else if (initialSignature.status === 'refused') {
                setDevisStatus('refuse')
            }
        }
    }, [initialSignature])

    // Rafraîchissement instantané du statut de signature depuis Supabase (sans reload)
    const refreshSignatureStatus = useCallback(async () => {
        try {
            const supabase = createClient()
            const { data } = await supabase
                .from('devis_signatures')
                .select('*')
                .eq('devis_id', devisId)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle()

            if (data) {
                setSignatureInfo((prev) => {
                    if (
                        prev &&
                        prev.id === data.id &&
                        prev.status === data.status &&
                        prev.signed_at === data.signed_at &&
                        prev.token === data.token
                    ) {
                        return prev
                    }
                    return data as DevisSignatureRecord
                })
                if (data.status === 'signed') {
                    setDevisStatus('signe')
                } else if (data.status === 'refused') {
                    setDevisStatus('refuse')
                }
            }
        } catch {
            // ignore network hiccups
        }
    }, [devisId])

    // Écoute temps réel : Supabase Realtime + BroadcastChannel / localStorage + focus onglet
    useEffect(() => {
        const supabase = createClient()

        const channel = supabase
            .channel(`devis-signature-live-${devisId}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'devis_signatures',
                    filter: `devis_id=eq.${devisId}`,
                },
                (payload: any) => {
                    const nextRow = payload?.new as DevisSignatureRecord | undefined
                    if (nextRow && nextRow.id) {
                        setSignatureInfo(nextRow)
                        if (nextRow.status === 'signed') {
                            setDevisStatus('signe')
                        } else if (nextRow.status === 'refused') {
                            setDevisStatus('refuse')
                        }
                    } else {
                        refreshSignatureStatus()
                    }
                }
            )
            .subscribe()

        let bc: BroadcastChannel | null = null
        try {
            if (typeof BroadcastChannel !== 'undefined') {
                bc = new BroadcastChannel('trame_devis_signature')
                bc.onmessage = (ev) => {
                    if (ev.data?.devisId === devisId) {
                        refreshSignatureStatus()
                    }
                }
            }
        } catch {
            // ignore
        }

        const handleStorage = (ev: StorageEvent) => {
            if (ev.key === 'trame_devis_signature_updated' && ev.newValue) {
                try {
                    const parsed = JSON.parse(ev.newValue)
                    if (parsed?.devisId === devisId) {
                        refreshSignatureStatus()
                    }
                } catch {
                    // ignore
                }
            }
        }

        const handleFocusOrVisible = () => {
            if (document.visibilityState === 'visible') {
                refreshSignatureStatus()
            }
        }

        window.addEventListener('storage', handleStorage)
        window.addEventListener('focus', handleFocusOrVisible)
        document.addEventListener('visibilitychange', handleFocusOrVisible)

        return () => {
            supabase.removeChannel(channel)
            if (bc) {
                try {
                    bc.close()
                } catch {
                    // ignore
                }
            }
            window.removeEventListener('storage', handleStorage)
            window.removeEventListener('focus', handleFocusOrVisible)
            document.removeEventListener('visibilitychange', handleFocusOrVisible)
        }
    }, [devisId, refreshSignatureStatus])

    // Sync immédiate à l'ouverture de la modale de signature
    useEffect(() => {
        if (isSignatureModalOpen) {
            refreshSignatureStatus()
        }
    }, [isSignatureModalOpen, refreshSignatureStatus])

    // Fallback polling léger (4s) uniquement tant qu'une signature est en attente ou que la modale est ouverte
    useEffect(() => {
        const isAlreadyFinal =
            signatureInfo?.status === 'signed' || devisStatus === 'signe'
        if (isAlreadyFinal) return
        if (signatureInfo?.status !== 'pending' && !isSignatureModalOpen) return

        const interval = setInterval(() => {
            if (document.visibilityState === 'visible') {
                refreshSignatureStatus()
            }
        }, 4000)

        return () => clearInterval(interval)
    }, [signatureInfo?.status, devisStatus, isSignatureModalOpen, refreshSignatureStatus])

    // Fermeture du menu Actions au clic extérieur ou Échap
    useEffect(() => {
        if (!isActionsMenuOpen) return
        const handleClickOutside = (e: MouseEvent) => {
            if (
                actionsMenuRef.current &&
                !actionsMenuRef.current.contains(e.target as Node)
            ) {
                setIsActionsMenuOpen(false)
            }
        }
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setIsActionsMenuOpen(false)
        }
        document.addEventListener('mousedown', handleClickOutside)
        document.addEventListener('keydown', handleKey)
        return () => {
            document.removeEventListener('mousedown', handleClickOutside)
            document.removeEventListener('keydown', handleKey)
        }
    }, [isActionsMenuOpen])

    // Indexation des noms déjà présents en bibliothèque
    const existingNamesSet = useMemo(() => {
        const set = new Set<string>()
        for (const a of localArticles) {
            if (a && a.name) {
                set.add(a.name.trim().toLowerCase())
            }
        }
        return set
    }, [localArticles])

    // Détection des lignes complètes non encore présentes en bibliothèque
    const importableItems = useMemo(() => {
        const seenNames = new Set<string>()
        const candidates: DevisItem[] = []

        for (const item of items) {
            if (
                item.item_type === 'section' ||
                item.item_type === 'sub_section' ||
                item.item_type === 'image'
            ) {
                continue
            }
            const desc = item.description?.trim() || ''
            const unit = item.unit?.trim() || ''
            const price = Number(item.unit_price) || 0

            if (!desc || !unit || price <= 0) continue
            if (item.article_id) continue

            const normDesc = desc.toLowerCase()
            if (existingNamesSet.has(normDesc) || seenNames.has(normDesc)) continue

            seenNames.add(normDesc)
            candidates.push(item)
        }

        return candidates
    }, [items, existingNamesSet])

    // Calcul des totaux en temps réel
    const calculableItems = useMemo(
        () =>
            items.filter(
                (i) =>
                    i.item_type !== 'section' &&
                    i.item_type !== 'sub_section' &&
                    i.item_type !== 'image' &&
                    !i.dont_totalize
            ),
        [items]
    )

    const totalHT = useMemo(
        () =>
            calculableItems.reduce(
                (sum, item) =>
                    sum +
                    item.quantity *
                        item.unit_price *
                        (1 - (item.discount_pct || 0) / 100),
                0
            ),
        [calculableItems]
    )

    const totalTVA = useMemo(
        () =>
            calculableItems.reduce((sum, item) => {
                const lineHT =
                    item.quantity *
                    item.unit_price *
                    (1 - (item.discount_pct || 0) / 100)
                return sum + lineHT * ((item.tva || 10) / 100)
            }, 0),
        [calculableItems]
    )

    const totalTTC = totalHT + totalTVA
    const acompteMontant = (totalTTC * acomptePct) / 100

    const currentBtpMetadata: DevisBtpMetadata = useMemo(
        () => ({
            metier,
            missionType,
            payeurName,
            payeurAddress,
            technicien,
            commercial,
            acomptePct,
        }),
        [
            metier,
            missionType,
            payeurName,
            payeurAddress,
            technicien,
            commercial,
            acomptePct,
        ]
    )

    // Construction du payload PDF partagé (Aperçu live & Export)
    const buildPdfPayload = useCallback(
        () => ({
            id: devisId,
            name,
            reference,
            status: devisStatus,
            date_emission: dateEmission,
            total_ht: totalHT,
            total_ttc: totalTTC,
            signature: signatureInfo,
            btp_metadata: currentBtpMetadata,
            devis_items: items,
            chantiers: {
                name: chantierName,
                clients: client,
            },
        }),
        [
            devisId,
            name,
            reference,
            devisStatus,
            dateEmission,
            totalHT,
            totalTTC,
            signatureInfo,
            currentBtpMetadata,
            items,
            chantierName,
            client,
        ]
    )

    // Bascule propre vers le buffer caché une fois que l'iframe PDF a fini son rendu
    const commitSlotSwap = useCallback((slotIndex: 0 | 1, loadedUrl: string) => {
        const pending = pendingSwapRef.current
        if (!pending || pending.slot !== slotIndex || pending.url !== loadedUrl) {
            return
        }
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

    // Génération temps réel de l'aperçu PDF en double-buffer (sans clignotement)
    useEffect(() => {
        let cancelled = false
        setIsPreviewLoading(true)

        const timer = setTimeout(async () => {
            try {
                const { blobUrl, pageCount } = await generateCustomDevisPDFPreview(
                    buildPdfPayload(),
                    pdfConfig,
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
                if (staleUrl) {
                    URL.revokeObjectURL(staleUrl)
                }

                pendingSwapRef.current = { slot: targetSlot, url: blobUrl }

                setPreviewSlots((prev) =>
                    targetSlot === 0 ? [blobUrl, prev[1]] : [prev[0], blobUrl]
                )

                // Sécurité si le navigateur ne déclenche pas onLoad sur l'iframe caché (ou panneau replié)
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
                console.error('Erreur aperçu PDF devis:', err)
                if (!cancelled) setIsPreviewLoading(false)
            }
        }, 450)

        return () => {
            cancelled = true
            clearTimeout(timer)
        }
    }, [buildPdfPayload, pdfConfig, initialCompanySettings])

    // Libération de la mémoire Blob & timers au démontage
    useEffect(() => {
        return () => {
            if (swapTimerRef.current) clearTimeout(swapTimerRef.current)
            if (fallbackSwapTimerRef.current) clearTimeout(fallbackSwapTimerRef.current)
            previewSlotsRef.current.forEach((u) => {
                if (u) URL.revokeObjectURL(u)
            })
        }
    }, [])

    // Identifier le preset PDF actif (pour le sélecteur rapide dans l'aperçu)
    const activePresetKey = useMemo(() => {
        for (const [key, preset] of Object.entries(DEFAULT_PDF_PRESETS)) {
            const c = preset.config
            if (
                c.showReference === pdfConfig.showReference &&
                c.showDescription === pdfConfig.showDescription &&
                c.showQuantity === pdfConfig.showQuantity &&
                c.showUnit === pdfConfig.showUnit &&
                c.showUnitPrice === pdfConfig.showUnitPrice &&
                c.showTotalHT === pdfConfig.showTotalHT &&
                c.showTotals === pdfConfig.showTotals
            ) {
                return key
            }
        }
        return 'CUSTOM'
    }, [pdfConfig])

    const handleSavedToLibrary = (
        savedMappings: { lineId: string; articleId: string }[]
    ) => {
        const mappingMap = new Map(savedMappings.map((m) => [m.lineId, m.articleId]))
        setItems((prev) =>
            prev.map((it) =>
                mappingMap.has(it.id)
                    ? { ...it, article_id: mappingMap.get(it.id) }
                    : it
            )
        )
        const newlyCreated = items
            .filter((it) => mappingMap.has(it.id))
            .map((it) => ({
                id: mappingMap.get(it.id),
                name: it.description,
                unit: it.unit,
                price_ht: it.unit_price,
                category: 'ouvrage',
            }))
        setLocalArticles((prev) => [...prev, ...newlyCreated])
    }

    const handleItemChange = (id: string, field: keyof DevisItem, value: any) => {
        setItems((prev) =>
            prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
        )
    }

    // Upload d'image entre les lignes
    const fileInputRef = useRef<HTMLInputElement>(null)

    // Drag & Drop et réorganisation des lignes
    const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
    const [dragOverIndex, setDragOverIndex] = useState<number | null>(null)

    const moveItem = (index: number, direction: 'up' | 'down') => {
        const targetIndex = direction === 'up' ? index - 1 : index + 1
        if (targetIndex < 0 || targetIndex >= items.length) return
        setItems((prev) => {
            const next = [...prev]
            const [moved] = next.splice(index, 1)
            next.splice(targetIndex, 0, moved)
            return next
        })
    }

    const handleDragStart = (index: number) => setDraggedIndex(index)

    const handleDragOver = (e: React.DragEvent, index: number) => {
        e.preventDefault()
        if (dragOverIndex !== index) setDragOverIndex(index)
    }

    const handleDrop = (index: number) => {
        if (draggedIndex === null || draggedIndex === index) {
            setDraggedIndex(null)
            setDragOverIndex(null)
            return
        }
        setItems((prev) => {
            const next = [...prev]
            const [moved] = next.splice(draggedIndex, 1)
            next.splice(index, 0, moved)
            return next
        })
        setDraggedIndex(null)
        setDragOverIndex(null)
    }

    const handleDragEnd = () => {
        setDraggedIndex(null)
        setDragOverIndex(null)
    }

    const handleTriggerImageUpload = () => {
        setReplacingItemId(null)
        setIsImageChoiceOpen(true)
    }

    const handleSelectDepotPhoto = async (photo: DepotPhoto) => {
        const caption = photo.title || photo.notes || 'Photo du Dépôt'
        let devisImageUrl = photo.image_url
        try {
            const res = await fetch('/api/devis/copy-photo', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    imageUrl: photo.image_url,
                    devisId: devisId || reference || 'devis',
                }),
            })
            if (res.ok) {
                const data = await res.json()
                if (data.success && data.imageUrl) {
                    devisImageUrl = data.imageUrl
                }
            }
        } catch (e) {
            console.error('Erreur copie photo pour le devis:', e)
        }

        const newImageItem: DevisItem = {
            id: `new_${Date.now()}`,
            description: photo.title || `Photo ${photo.category}`,
            quantity: 0,
            unit: '',
            unit_price: 0,
            tva: 0,
            item_type: 'image',
            image_url: devisImageUrl,
            caption,
            details: {
                is_image: true,
                image_url: devisImageUrl,
                caption,
                depot_photo_id: photo.id,
                devis_reference: photo.devis_reference,
                original_depot_url: photo.image_url,
            },
        }
        setItems((prev) => [...prev, newImageItem])
    }

    const handleImageFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return
        if (!file.type.startsWith('image/')) {
            alert('Veuillez sélectionner un fichier image valide (PNG, JPG, WebP).')
            return
        }
        const reader = new FileReader()
        reader.onload = () => {
            const dataUrl = reader.result as string
            const caption = file.name.replace(/\.[^/.]+$/, '')
            const newImageItem: DevisItem = {
                id: `new_${Date.now()}`,
                description: caption,
                quantity: 0,
                unit: '',
                unit_price: 0,
                tva: 0,
                item_type: 'image',
                image_url: dataUrl,
                caption,
                details: {
                    is_image: true,
                    image_url: dataUrl,
                    caption,
                },
            }
            setItems((prev) => [...prev, newImageItem])
        }
        reader.readAsDataURL(file)
        e.target.value = ''
    }

    const handleReplaceImage = (
        id: string,
        e: React.ChangeEvent<HTMLInputElement>
    ) => {
        const file = e.target.files?.[0]
        if (!file) return
        const reader = new FileReader()
        reader.onload = () => {
            const dataUrl = reader.result as string
            setItems((prev) =>
                prev.map((it) =>
                    it.id === id
                        ? {
                              ...it,
                              image_url: dataUrl,
                              details: { ...it.details, image_url: dataUrl },
                          }
                        : it
                )
            )
        }
        reader.readAsDataURL(file)
        e.target.value = ''
    }

    const handleAddLine = () => {
        const newItem: DevisItem = {
            id: `new_${Date.now()}`,
            description: '',
            quantity: 1,
            unit: 'm²',
            unit_price: 0,
            tva: 10,
            item_type: 'item',
        }
        setItems((prev) => [...prev, newItem])
    }

    const handleAddSection = () => {
        const newItem: DevisItem = {
            id: `new_${Date.now()}`,
            description: '0. INSTALLATION DE CHANTIER',
            quantity: 0,
            unit: '',
            unit_price: 0,
            tva: 0,
            item_type: 'section',
        }
        setItems((prev) => [...prev, newItem])
    }

    const handleAddSubSection = () => {
        const newItem: DevisItem = {
            id: `new_${Date.now()}`,
            description: 'Démarches diverses :',
            quantity: 0,
            unit: '',
            unit_price: 0,
            tva: 0,
            item_type: 'sub_section',
        }
        setItems((prev) => [...prev, newItem])
    }

    const handleDeleteLine = async (id: string) => {
        const itemToDelete = items.find((i) => i.id === id)
        let itemLabel = 'cette ligne'
        if (itemToDelete?.item_type === 'section') itemLabel = 'ce chapitre'
        else if (itemToDelete?.item_type === 'sub_section')
            itemLabel = 'ce sous-chapitre'
        else if (itemToDelete?.item_type === 'image') itemLabel = 'cette photo'
        else if (itemToDelete?.description)
            itemLabel = `la prestation « ${itemToDelete.description
                .trim()
                .slice(0, 30)}${itemToDelete.description.length > 30 ? '...' : ''} »`

        const ok = await confirm({
            title: `Supprimer ${itemLabel} ?`,
            message: `Êtes-vous sûr de vouloir supprimer ${itemLabel} du devis ? Cette action est irréversible.`,
            confirmText: 'Oui, supprimer',
            cancelText: 'Non, annuler',
            variant: 'danger',
        })
        if (!ok) return

        const previousItems = items
        setItems((prev) => prev.filter((i) => i.id !== id))

        if (!id.startsWith('new_')) {
            const res = await deleteDevisItem(id)
            if (!res?.success) {
                setItems(previousItems)
                alert('Erreur lors de la suppression')
            }
        }
    }

    const toggleExpand = (id: string) => {
        setExpandedItems((prev) => {
            const next = new Set(prev)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            return next
        })
    }

    const openCalculator = (itemId: string) => {
        setCurrentCalcItem(itemId)
        setCalcModalOpen(true)
    }

    const handleCalculatorApply = (total: number, lines: any[]) => {
        if (currentCalcItem) {
            setItems((prev) =>
                prev.map((item) =>
                    item.id === currentCalcItem
                        ? { ...item, quantity: total, details: lines }
                        : item
                )
            )
        }
        setCalcModalOpen(false)
        setCurrentCalcItem(null)
    }

    const openDetailModal = (item: DevisItem) => {
        setCurrentDetailItem(item)
        setDetailModalOpen(true)
    }

    const handleDetailSave = (updated: DevisLineData) => {
        setItems((prev) =>
            prev.map((item) =>
                item.id === updated.id ? { ...item, ...updated } : item
            )
        )
    }

    const handleSave = async (targetStatus?: string) => {
        setLoading(true)
        const res = await saveDevis(devisId, items, {
            name,
            status: targetStatus,
            btpMetadata: currentBtpMetadata,
        })
        setLoading(false)
        if (res?.success) {
            if (targetStatus) setDevisStatus(targetStatus)
            setJustSaved(true)
            setTimeout(() => setJustSaved(false), 2200)
        } else {
            alert(
                "Erreur lors de l'enregistrement" +
                    (res?.error ? ` : ${res.error}` : '')
            )
        }
    }

    const handleGenerateCustomPdf = async (configToUse: DevisPdfColumnConfig) => {
        setPdfConfig(configToUse)
        await generateCustomDevisPDF(
            buildPdfPayload(),
            configToUse,
            initialCompanySettings
        )
    }

    const handleApproveAndInvoice = async () => {
        setIsActionsMenuOpen(false)
        const ok = await confirm({
            title: 'Valider le devis et facturer ?',
            message:
                'Êtes-vous sûr de vouloir approuver ce devis et créer la facture correspondante ?',
            confirmText: 'Oui, valider et facturer',
            cancelText: 'Non, annuler',
            variant: 'info',
        })
        if (!ok) return
        setLoading(true)
        await handleSave('en_attente_approbation')
        const { convertDevisToFacture } = await import('@/app/actions/factures')
        const res = await convertDevisToFacture(devisId)
        if (res?.success) {
            alert('Devis approuvé et facture créée !')
        } else {
            alert('Erreur lors de la création de la facture')
        }
        setLoading(false)
    }

    const handleCreateAcompte = async () => {
        setIsActionsMenuOpen(false)
        const p = prompt(
            "Pourcentage de l'acompte (ex: 40) ?",
            acomptePct.toString()
        )
        if (!p || isNaN(Number(p))) return
        setLoading(true)
        const { createAcompte } = await import('@/app/actions/factures')
        const res = await createAcompte(devisId, Number(p))
        if (res?.success) {
            window.location.href = `/dashboard/factures/${res.factureId}/edit`
        } else {
            alert(res?.error || 'Erreur')
            setLoading(false)
        }
    }

    const handleDuplicateDevis = async () => {
        setIsActionsMenuOpen(false)
        setLoading(true)
        const res = await duplicateDevis(devisId)
        setLoading(false)
        if (res?.success && res.devisId) {
            window.location.href = `/dashboard/devis/${res.devisId}/edit`
        } else {
            alert(res?.error || 'Erreur lors de la duplication du devis')
        }
    }

    const handleDownloadAttestationTva = () => {
        setIsActionsMenuOpen(false)
        const has55 = calculableItems.some((it) => Number(it.tva) === 5.5)
        generateAttestationTvaPDF({
            devisReference: formattedRef,
            devisName: name,
            dateEmission,
            tvaRate: has55 ? 5.5 : 10,
            chantierName,
            chantierAddress: payeurAddress,
            client,
            company: initialCompanySettings,
        })
    }

    const handleCreateSituation = async () => {
        setIsActionsMenuOpen(false)
        const ok = await confirm({
            title: 'Créer une situation de travaux ?',
            message:
                'Êtes-vous sûr de vouloir créer une situation de travaux pour ce devis ?',
            confirmText: 'Oui, créer la situation',
            cancelText: 'Non, annuler',
            variant: 'info',
        })
        if (!ok) return
        setLoading(true)
        const { createSituation } = await import('@/app/actions/factures')
        const res = await createSituation(devisId)
        if (res?.success) {
            window.location.href = `/dashboard/factures/${res.factureId}/edit`
        } else {
            alert(res?.error || 'Erreur')
            setLoading(false)
        }
    }

    const currentItemDetails =
        items.find((i) => i.id === currentCalcItem)?.details || []

    const handleSelectArticle = (article: any) => {
        const nameParts = (article.name || '').split('\n')
        const designation = nameParts[0]
        const complement = nameParts[1] || ''

        const newItem: DevisItem = {
            id: `new_${Date.now()}`,
            description: designation,
            complement,
            reference: article.reference || '',
            quantity: 1,
            unit: article.unit || 'u',
            unit_price: article.price_ht || 0,
            cost_mat: article.cost_ht || 0,
            tva: article.tva || 10,
            article_id: article.id,
            item_type: 'item',
        }
        setItems((prev) => [...prev, newItem])
        setIsSelectorOpen(false)
    }

    const pageCountLabel =
        pdfPageCount === null
            ? '…'
            : `${pdfPageCount} ${pdfPageCount > 1 ? 'pages' : 'page'}`

    const formattedRef =
        reference || `D26-${devisId.slice(0, 8).toUpperCase()}`

    return (
        <div className="h-full flex flex-col min-h-0 gap-3">
            {/* --- MODALS (Toutes fonctionnalités préservées) --- */}
            <ArticleSelector
                isOpen={isSelectorOpen}
                onClose={() => setIsSelectorOpen(false)}
                articles={localArticles}
                onSelect={handleSelectArticle}
            />

            <ImportToLibraryModal
                isOpen={isImportToBiblioOpen}
                onClose={() => setIsImportToBiblioOpen(false)}
                candidateItems={importableItems}
                onSuccess={handleSavedToLibrary}
            />

            <CalculatorPopover
                isOpen={calcModalOpen}
                onClose={() => setCalcModalOpen(false)}
                onApply={handleCalculatorApply}
                initialLines={currentItemDetails}
            />

            <DevisLineDetailModal
                isOpen={detailModalOpen}
                onClose={() => setDetailModalOpen(false)}
                item={currentDetailItem as any}
                onSave={handleDetailSave}
            />

            <DevisPdfExportModal
                isOpen={isPdfModalOpen}
                onClose={() => setIsPdfModalOpen(false)}
                onGenerate={handleGenerateCustomPdf}
                devisReference={reference || name || 'BTP'}
                initialConfig={pdfConfig}
                onConfigChange={setPdfConfig}
            />

            <SendSignatureModal
                isOpen={isSignatureModalOpen}
                onClose={() => setIsSignatureModalOpen(false)}
                devisId={devisId}
                devisReference={reference || name}
                clientName={client?.name}
                clientEmail={client?.email || client?.billing_email}
                signature={signatureInfo}
                onBeforeSend={async () => {
                    if (signatureInfo?.status !== 'signed') {
                        await handleSave(
                            devisStatus === 'brouillon' ? 'en_attente' : undefined
                        )
                    }
                }}
                onSignatureUpdated={(token) => {
                    setSignatureInfo((prev) => ({
                        ...(prev || {
                            id: 'pending',
                            devis_id: devisId,
                            status: 'pending',
                        }),
                        token,
                        status: prev?.status === 'signed' ? 'signed' : 'pending',
                    }))
                }}
            />

            <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageFileSelected}
                className="hidden"
            />

            {/* =================================================================
                1. EN-TÊTE UNIFIÉ & ÉPURÉ (Titre inline + Badge Pages PDF + 3 actions)
               ================================================================= */}
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131B2A] px-3.5 py-2.5 shadow-2xs">
                {/* Gauche : Retour + Titre éditable + Métadonnées discrètes */}
                <div className="flex items-center gap-3 min-w-0 flex-1">
                    <Link
                        href={`/dashboard/chantiers/${chantierId}`}
                        title="Retour au chantier"
                        className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 text-slate-500 hover:text-slate-900 hover:border-slate-300 dark:text-slate-400 dark:hover:text-white dark:hover:border-slate-700 transition-colors"
                    >
                        <ArrowLeft size={15} />
                    </Link>

                    <div className="min-w-0 flex-1">
                        <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Nom du devis (ex: Ravalement des façades)"
                            className="w-full bg-transparent text-[15px] sm:text-base font-bold text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 outline-none border-none p-0 focus:ring-0 truncate"
                        />
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                                {formattedRef}
                            </span>
                            <span className="text-slate-300 dark:text-slate-700">·</span>
                            <span className="truncate max-w-[200px]">
                                {chantierName || 'Chantier'}
                            </span>
                            <span className="text-slate-300 dark:text-slate-700">·</span>
                            <span className="capitalize">{devisStatus}</span>
                            <span className="text-slate-300 dark:text-slate-700">·</span>
                            <button
                                type="button"
                                onClick={() => {
                                    setIsSidePanelOpen(true)
                                    setSideTab('preview')
                                }}
                                title="Voir l'aperçu PDF en direct"
                                className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                            >
                                <FileText size={11} />
                                <span>PDF : {pageCountLabel}</span>
                            </button>

                            {signatureInfo?.status === 'signed' ? (
                                <>
                                    <span className="text-slate-300 dark:text-slate-700">·</span>
                                    <button
                                        type="button"
                                        onClick={() => setIsSignatureModalOpen(true)}
                                        className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-500/25 transition-colors cursor-pointer"
                                    >
                                        <ShieldCheck size={11} />
                                        Signé · Certificat
                                    </button>
                                </>
                            ) : signatureInfo?.status === 'pending' ? (
                                <>
                                    <span className="text-slate-300 dark:text-slate-700">·</span>
                                    <button
                                        type="button"
                                        onClick={() => setIsSignatureModalOpen(true)}
                                        className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium hover:underline cursor-pointer"
                                    >
                                        <PenTool size={10} />
                                        Signature en attente
                                    </button>
                                </>
                            ) : null}
                        </div>
                    </div>
                </div>

                {/* Droite : Seulement 3 contrôles calmes (Aperçu, Actions, Enregistrer) */}
                <div className="flex items-center gap-2 shrink-0">
                    {/* Bascule panneau latéral (Aperçu PDF / Infos) */}
                    <button
                        type="button"
                        onClick={() => setIsSidePanelOpen((prev) => !prev)}
                        title={
                            isSidePanelOpen
                                ? "Masquer l'aperçu PDF"
                                : "Afficher l'aperçu PDF"
                        }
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

                    {/* Menu Actions regroupé (zéro surcharge visuelle, 100% des actions) */}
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
                            <div className="absolute right-0 mt-1.5 w-64 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B2A] shadow-xl py-1.5 z-40 animate-in fade-in zoom-in-95 duration-150">
                                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                    Validation & Statut
                                </div>
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={() => {
                                        setIsActionsMenuOpen(false)
                                        handleSave('brouillon')
                                    }}
                                    className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
                                >
                                    <FileText size={14} className="text-slate-400" />
                                    Enregistrer en brouillon
                                </button>
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={handleApproveAndInvoice}
                                    className="w-full px-3 py-2 text-left text-xs text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50/70 dark:hover:bg-emerald-500/10 flex items-center gap-2.5 font-medium cursor-pointer disabled:opacity-50"
                                >
                                    <CheckCircle2 size={14} />
                                    Approuver et facturer
                                </button>

                                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                    Client & PDF
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsActionsMenuOpen(false)
                                        setIsSignatureModalOpen(true)
                                    }}
                                    className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5 cursor-pointer"
                                >
                                    {signatureInfo?.status === 'signed' ? (
                                        <ShieldCheck
                                            size={14}
                                            className="text-emerald-500"
                                        />
                                    ) : (
                                        <PenTool
                                            size={14}
                                            className="text-indigo-500"
                                        />
                                    )}
                                    <span>
                                        {signatureInfo?.status === 'signed'
                                            ? 'Devis signé · Voir le certificat'
                                            : 'Signature électronique client'}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsActionsMenuOpen(false)
                                        setIsPdfModalOpen(true)
                                    }}
                                    className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5 cursor-pointer"
                                >
                                    <FileDown size={14} className="text-slate-400" />
                                    Exporter PDF (Personnaliser…)
                                </button>
                                <button
                                    type="button"
                                    onClick={handleDownloadAttestationTva}
                                    className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5 cursor-pointer"
                                >
                                    <FileCheck2 size={14} className="text-emerald-500" />
                                    Attestation TVA réduite (PDF)
                                </button>
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={handleDuplicateDevis}
                                    className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
                                >
                                    <Copy size={14} className="text-slate-400" />
                                    Dupliquer ce devis
                                </button>

                                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                    Facturation BTP
                                </div>
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={handleCreateAcompte}
                                    className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
                                >
                                    <Wallet size={14} className="text-amber-500" />
                                    Facture d&apos;acompte ({acomptePct}%)
                                </button>
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={handleCreateSituation}
                                    className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
                                >
                                    <Calendar size={14} className="text-sky-500" />
                                    Situation de travaux
                                </button>

                                {reference && (
                                    <>
                                        <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                                        <Link
                                            href={`/dashboard/depot?devis=${encodeURIComponent(
                                                reference
                                            )}`}
                                            onClick={() => setIsActionsMenuOpen(false)}
                                            className="w-full px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5"
                                        >
                                            <Camera
                                                size={14}
                                                className="text-violet-500"
                                            />
                                            Photos du Dépôt ({reference})
                                        </Link>
                                    </>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Action Principale : Enregistrer */}
                    <button
                        type="button"
                        disabled={loading}
                        onClick={() => {
                            const nextStatus =
                                devisStatus === 'brouillon'
                                    ? 'en_attente'
                                    : undefined
                            handleSave(nextStatus)
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                    >
                        {loading ? (
                            <Loader2 size={13} className="animate-spin" />
                        ) : justSaved ? (
                            <Check size={13} />
                        ) : (
                            <Save size={13} />
                        )}
                        <span>{justSaved ? 'Enregistré' : 'Enregistrer'}</span>
                    </button>
                </div>
            </div>

            {/* =================================================================
                2. ESPACE DE TRAVAIL PRINCIPAL (Éditeur + Panneau Aperçu PDF / Infos)
               ================================================================= */}
            <div className="flex-1 min-h-0 flex flex-col xl:flex-row gap-3">
                {/* -------------------------------------------------------------
                    ZONE GAUCHE : TABLEAU DES PRESTATIONS (Une seule carte aérée)
                   ------------------------------------------------------------- */}
                <div className="flex-1 min-w-0 min-h-0 flex flex-col rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131B2A] shadow-2xs overflow-hidden">
                    {/* Barre d'insertion légère intégrée (pas de surcharge de boutons) */}
                    <div className="shrink-0 px-3 py-2 border-b border-slate-100 dark:border-slate-800/90 bg-slate-50/50 dark:bg-[#0E1524]/50 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1 flex-wrap">
                            <button
                                type="button"
                                onClick={handleAddLine}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25 transition-colors cursor-pointer"
                            >
                                <Plus size={13} />
                                <span>Ligne</span>
                            </button>

                            <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-1" />

                            <button
                                type="button"
                                onClick={handleAddSection}
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
                                title="Ajouter un chapitre"
                            >
                                <Layout size={13} className="text-slate-400" />
                                <span>Chapitre</span>
                            </button>

                            <button
                                type="button"
                                onClick={handleAddSubSection}
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
                                title="Ajouter un sous-chapitre"
                            >
                                <FolderPlus size={13} className="text-slate-400" />
                                <span className="hidden sm:inline">Sous-chapitre</span>
                            </button>

                            <button
                                type="button"
                                onClick={handleTriggerImageUpload}
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
                                title="Insérer une photo"
                            >
                                <ImageIcon size={13} className="text-slate-400" />
                                <span>Photo</span>
                            </button>

                            <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-1" />

                            <button
                                type="button"
                                onClick={() => setIsSelectorOpen(true)}
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-500/15 transition-colors cursor-pointer"
                                title="Insérer un article de la bibliothèque"
                            >
                                <Box size={13} />
                                <span>Bibliothèque</span>
                            </button>
                        </div>

                        <div className="flex items-center gap-2">
                            {importableItems.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setIsImportToBiblioOpen(true)}
                                    title={`Enregistrer ${importableItems.length} nouvelle(s) prestation(s) dans la bibliothèque`}
                                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200/70 hover:bg-amber-100/80 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20 transition-colors cursor-pointer"
                                >
                                    <BookmarkPlus size={12} />
                                    <span>Enregistrer en biblio ({importableItems.length})</span>
                                </button>
                            )}
                            <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                                {items.length} {items.length > 1 ? 'lignes' : 'ligne'}
                            </span>
                        </div>
                    </div>

                    {/* Tableau des lignes (Scroll interne propre) */}
                    <div className="flex-1 min-h-0 overflow-x-auto overflow-y-auto">
                        <table className="w-full text-left text-sm text-slate-600 dark:text-slate-300">
                            <thead className="sticky top-0 z-10 bg-slate-50/95 dark:bg-[#0E1524]/95 backdrop-blur-xs border-b border-slate-200/80 dark:border-slate-800 text-[10px] uppercase text-slate-400 dark:text-slate-500 font-semibold tracking-wider">
                                <tr>
                                    <th className="px-1.5 py-2 w-10 text-center" />
                                    <th className="px-2.5 py-2 w-16">Réf.</th>
                                    <th className="px-2.5 py-2">Désignation</th>
                                    <th className="px-2 py-2 w-18 text-center">Qté</th>
                                    <th className="px-2 py-2 w-14 text-center">Unité</th>
                                    <th className="px-2.5 py-2 w-20 text-right">PU HT</th>
                                    <th className="px-2 py-2 w-12 text-right">TVA</th>
                                    <th className="px-2.5 py-2 w-24 text-right">Total HT</th>
                                    <th className="px-2 py-2 w-14 text-center" />
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                                {items.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={9}
                                            className="py-16 text-center text-slate-400 dark:text-slate-500 text-xs"
                                        >
                                            Ce devis est vide. Ajoutez une ligne, un chapitre ou un article depuis la barre ci-dessus.
                                        </td>
                                    </tr>
                                ) : (
                                    items.map((item, index) => {
                                        const isDragged = draggedIndex === index
                                        const isDragOver = dragOverIndex === index

                                        // 1. CHAPITRE
                                        if (item.item_type === 'section') {
                                            return (
                                                <tr
                                                    key={item.id}
                                                    draggable
                                                    onDragStart={() => handleDragStart(index)}
                                                    onDragOver={(e) => handleDragOver(e, index)}
                                                    onDrop={() => handleDrop(index)}
                                                    onDragEnd={handleDragEnd}
                                                    className={`bg-slate-50/90 hover:bg-slate-100/80 transition-colors group dark:bg-slate-800/35 dark:hover:bg-slate-800/55 ${
                                                        isDragged ? 'opacity-40' : ''
                                                    } ${
                                                        isDragOver
                                                            ? 'border-t-2 border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
                                                            : ''
                                                    }`}
                                                >
                                                    <td className="px-1 py-2 text-center">
                                                        <div className="flex items-center justify-center opacity-25 group-hover:opacity-100 transition-opacity">
                                                            <span
                                                                className="cursor-grab active:cursor-grabbing p-0.5 text-slate-400 hover:text-indigo-600"
                                                                title="Glisser pour déplacer"
                                                            >
                                                                <GripVertical size={13} />
                                                            </span>
                                                            <div className="flex flex-col -space-y-1">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => moveItem(index, 'up')}
                                                                    disabled={index === 0}
                                                                    className="text-slate-400 hover:text-indigo-600 disabled:opacity-20 p-0.5 cursor-pointer"
                                                                    title="Monter"
                                                                >
                                                                    <ArrowUp size={9} />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => moveItem(index, 'down')}
                                                                    disabled={index === items.length - 1}
                                                                    className="text-slate-400 hover:text-indigo-600 disabled:opacity-20 p-0.5 cursor-pointer"
                                                                    title="Descendre"
                                                                >
                                                                    <ArrowDown size={9} />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td colSpan={7} className="px-2.5 py-2">
                                                        <input
                                                            type="text"
                                                            value={item.description}
                                                            onChange={(e) =>
                                                                handleItemChange(
                                                                    item.id,
                                                                    'description',
                                                                    e.target.value
                                                                )
                                                            }
                                                            className="w-full bg-transparent font-bold text-xs uppercase tracking-wide text-slate-900 placeholder-slate-400 outline-none dark:text-slate-100"
                                                            placeholder="Nom du chapitre (ex: 0. INSTALLATION DE CHANTIER)"
                                                        />
                                                    </td>
                                                    <td className="px-2 py-2 text-center">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteLine(item.id)}
                                                            className="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                                                            title="Supprimer ce chapitre"
                                                        >
                                                            <Trash2 size={13} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            )
                                        }

                                        // 2. SOUS-CHAPITRE
                                        if (item.item_type === 'sub_section') {
                                            return (
                                                <tr
                                                    key={item.id}
                                                    draggable
                                                    onDragStart={() => handleDragStart(index)}
                                                    onDragOver={(e) => handleDragOver(e, index)}
                                                    onDrop={() => handleDrop(index)}
                                                    onDragEnd={handleDragEnd}
                                                    className={`bg-slate-50/40 hover:bg-slate-50 transition-colors group dark:bg-white/[0.015] dark:hover:bg-white/[0.03] ${
                                                        isDragged ? 'opacity-40' : ''
                                                    } ${
                                                        isDragOver
                                                            ? 'border-t-2 border-indigo-500 bg-indigo-50/40'
                                                            : ''
                                                    }`}
                                                >
                                                    <td className="px-1 py-1.5 text-center">
                                                        <div className="flex items-center justify-center opacity-25 group-hover:opacity-100 transition-opacity">
                                                            <span
                                                                className="cursor-grab active:cursor-grabbing p-0.5 text-slate-400 hover:text-indigo-600"
                                                                title="Glisser pour déplacer"
                                                            >
                                                                <GripVertical size={13} />
                                                            </span>
                                                            <div className="flex flex-col -space-y-1">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => moveItem(index, 'up')}
                                                                    disabled={index === 0}
                                                                    className="text-slate-400 hover:text-indigo-600 disabled:opacity-20 p-0.5 cursor-pointer"
                                                                >
                                                                    <ArrowUp size={9} />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => moveItem(index, 'down')}
                                                                    disabled={index === items.length - 1}
                                                                    className="text-slate-400 hover:text-indigo-600 disabled:opacity-20 p-0.5 cursor-pointer"
                                                                >
                                                                    <ArrowDown size={9} />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td colSpan={7} className="px-2.5 py-1.5 pl-4">
                                                        <input
                                                            type="text"
                                                            value={item.description}
                                                            onChange={(e) =>
                                                                handleItemChange(
                                                                    item.id,
                                                                    'description',
                                                                    e.target.value
                                                                )
                                                            }
                                                            className="w-full bg-transparent font-semibold text-xs text-slate-700 placeholder-slate-400 italic outline-none dark:text-slate-300"
                                                            placeholder="Sous-chapitre (ex: Démarches diverses :)"
                                                        />
                                                    </td>
                                                    <td className="px-2 py-1.5 text-center">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteLine(item.id)}
                                                            className="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                                                            title="Supprimer ce sous-chapitre"
                                                        >
                                                            <Trash2 size={13} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            )
                                        }

                                        // 3. IMAGE / PHOTO
                                        if (item.item_type === 'image') {
                                            return (
                                                <tr
                                                    key={item.id}
                                                    draggable
                                                    onDragStart={() => handleDragStart(index)}
                                                    onDragOver={(e) => handleDragOver(e, index)}
                                                    onDrop={() => handleDrop(index)}
                                                    onDragEnd={handleDragEnd}
                                                    className={`hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors group ${
                                                        isDragged ? 'opacity-40' : ''
                                                    } ${
                                                        isDragOver
                                                            ? 'border-t-2 border-indigo-500'
                                                            : ''
                                                    }`}
                                                >
                                                    <td className="px-1 py-2 text-center align-middle">
                                                        <div className="flex items-center justify-center opacity-25 group-hover:opacity-100 transition-opacity">
                                                            <span
                                                                className="cursor-grab active:cursor-grabbing p-0.5 text-slate-400 hover:text-indigo-600"
                                                                title="Glisser pour déplacer"
                                                            >
                                                                <GripVertical size={13} />
                                                            </span>
                                                            <div className="flex flex-col -space-y-1">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => moveItem(index, 'up')}
                                                                    disabled={index === 0}
                                                                    className="text-slate-400 hover:text-indigo-600 disabled:opacity-20 p-0.5 cursor-pointer"
                                                                >
                                                                    <ArrowUp size={9} />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => moveItem(index, 'down')}
                                                                    disabled={index === items.length - 1}
                                                                    className="text-slate-400 hover:text-indigo-600 disabled:opacity-20 p-0.5 cursor-pointer"
                                                                >
                                                                    <ArrowDown size={9} />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td colSpan={7} className="px-2.5 py-2">
                                                        <div className="flex items-center gap-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-2">
                                                            <div className="relative group/photo shrink-0">
                                                                {item.image_url ? (
                                                                    <img
                                                                        src={item.image_url}
                                                                        alt={item.description || 'Photo devis'}
                                                                        className="h-14 w-22 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                                                                    />
                                                                ) : (
                                                                    <div className="h-14 w-22 flex items-center justify-center bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-400">
                                                                        <ImageIcon size={16} />
                                                                    </div>
                                                                )}
                                                                <label className="absolute inset-0 bg-black/55 text-white opacity-0 group-hover/photo:opacity-100 flex flex-col items-center justify-center rounded-lg cursor-pointer transition-opacity text-[10px] font-medium gap-0.5">
                                                                    <Upload size={11} />
                                                                    Changer
                                                                    <input
                                                                        type="file"
                                                                        accept="image/*"
                                                                        onChange={(e) =>
                                                                            handleReplaceImage(item.id, e)
                                                                        }
                                                                        className="hidden"
                                                                    />
                                                                </label>
                                                            </div>
                                                            <div className="flex-1 min-w-0 space-y-1">
                                                                <div className="flex items-center justify-between gap-2">
                                                                    <span className="text-[10px] font-medium text-slate-400">
                                                                        Photo insérée dans le PDF
                                                                    </span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setReplacingItemId(item.id)
                                                                            setIsDepotPickerOpen(true)
                                                                        }}
                                                                        className="inline-flex items-center gap-1 text-[10px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                                                    >
                                                                        <FolderArchive size={10} />
                                                                        Choisir du Dépôt
                                                                    </button>
                                                                </div>
                                                                <input
                                                                    type="text"
                                                                    value={item.description}
                                                                    onChange={(e) =>
                                                                        handleItemChange(
                                                                            item.id,
                                                                            'description',
                                                                            e.target.value
                                                                        )
                                                                    }
                                                                    className="w-full bg-white dark:bg-[#131B2A] border border-slate-200/80 dark:border-slate-700/80 rounded-lg px-2 py-1 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                                                                    placeholder="Légende de la photo..."
                                                                />
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="px-2 py-2 text-center align-middle">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteLine(item.id)}
                                                            className="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                                                            title="Supprimer cette photo"
                                                        >
                                                            <Trash2 size={13} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            )
                                        }

                                        // 4. LIGNE DE PRESTATION STANDARD
                                        const lineTotalHT =
                                            item.quantity *
                                            item.unit_price *
                                            (1 - (item.discount_pct || 0) / 100)

                                        return (
                                            <Fragment key={item.id}>
                                                <tr
                                                    draggable
                                                    onDragStart={() => handleDragStart(index)}
                                                    onDragOver={(e) => handleDragOver(e, index)}
                                                    onDrop={() => handleDrop(index)}
                                                    onDragEnd={handleDragEnd}
                                                    className={`hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition-colors group ${
                                                        item.dont_totalize
                                                            ? 'opacity-65 bg-amber-50/25 dark:bg-amber-500/5'
                                                            : ''
                                                    } ${isDragged ? 'opacity-40' : ''} ${
                                                        isDragOver
                                                            ? 'border-t-2 border-indigo-500 bg-indigo-50/40'
                                                            : ''
                                                    }`}
                                                >
                                                    {/* Réorganisation (discrète jusqu'au survol) */}
                                                    <td className="px-1 py-2 text-center">
                                                        <div className="flex items-center justify-center opacity-20 group-hover:opacity-100 transition-opacity">
                                                            <span
                                                                className="cursor-grab active:cursor-grabbing p-0.5 text-slate-400 hover:text-indigo-600"
                                                                title="Glisser pour déplacer"
                                                            >
                                                                <GripVertical size={13} />
                                                            </span>
                                                            <div className="flex flex-col -space-y-1">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => moveItem(index, 'up')}
                                                                    disabled={index === 0}
                                                                    className="text-slate-400 hover:text-indigo-600 disabled:opacity-20 p-0.5 cursor-pointer"
                                                                    title="Monter"
                                                                >
                                                                    <ArrowUp size={9} />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => moveItem(index, 'down')}
                                                                    disabled={index === items.length - 1}
                                                                    className="text-slate-400 hover:text-indigo-600 disabled:opacity-20 p-0.5 cursor-pointer"
                                                                    title="Descendre"
                                                                >
                                                                    <ArrowDown size={9} />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </td>

                                                    {/* Référence */}
                                                    <td className="px-2.5 py-2">
                                                        <input
                                                            type="text"
                                                            value={item.reference || ''}
                                                            onChange={(e) =>
                                                                handleItemChange(
                                                                    item.id,
                                                                    'reference',
                                                                    e.target.value
                                                                )
                                                            }
                                                            placeholder="—"
                                                            className="w-full bg-transparent p-0.5 outline-none font-mono text-[11px] text-slate-500 dark:text-slate-400 focus:text-slate-900 dark:focus:text-white"
                                                        />
                                                    </td>

                                                    {/* Désignation */}
                                                    <td className="px-2.5 py-2">
                                                        <div className="flex flex-col">
                                                            <div className="flex items-center gap-1.5">
                                                                {item.components &&
                                                                    item.components.length > 0 && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                toggleExpand(item.id)
                                                                            }
                                                                            className="text-slate-400 hover:text-indigo-600 cursor-pointer"
                                                                            title="Voir la composition"
                                                                        >
                                                                            <ChevronRight
                                                                                size={13}
                                                                                className={`transition-transform duration-150 ${
                                                                                    expandedItems.has(
                                                                                        item.id
                                                                                    )
                                                                                        ? 'rotate-90'
                                                                                        : ''
                                                                                }`}
                                                                            />
                                                                        </button>
                                                                    )}
                                                                <input
                                                                    type="text"
                                                                    value={item.description}
                                                                    onChange={(e) =>
                                                                        handleItemChange(
                                                                            item.id,
                                                                            'description',
                                                                            e.target.value
                                                                        )
                                                                    }
                                                                    className="w-full bg-transparent p-0.5 outline-none font-medium text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-b focus:border-indigo-500"
                                                                    placeholder="Désignation de la prestation"
                                                                />
                                                                {item.dont_totalize && (
                                                                    <span className="shrink-0 text-[9px] font-semibold text-amber-700 bg-amber-100/80 dark:bg-amber-500/15 dark:text-amber-300 px-1.5 py-0.5 rounded">
                                                                        Option
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {item.complement && (
                                                                <div className="text-[10px] text-slate-400 dark:text-slate-500 pl-0.5 mt-0.5 line-clamp-1">
                                                                    {item.complement}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </td>

                                                    {/* Quantité + Calculatrice au survol */}
                                                    <td className="px-2 py-2 relative group/qty">
                                                        <div className="flex items-center justify-center">
                                                            <input
                                                                type="number"
                                                                step="0.01"
                                                                value={item.quantity}
                                                                onChange={(e) =>
                                                                    handleItemChange(
                                                                        item.id,
                                                                        'quantity',
                                                                        parseFloat(e.target.value) || 0
                                                                    )
                                                                }
                                                                className="w-14 bg-transparent p-0.5 outline-none text-center font-medium tabular-nums text-xs text-slate-900 dark:text-slate-100 focus:border-b focus:border-indigo-500"
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => openCalculator(item.id)}
                                                                className="text-slate-400 hover:text-indigo-500 opacity-0 group-hover/qty:opacity-100 transition-opacity absolute right-0.5 cursor-pointer"
                                                                title="Minute de métré"
                                                            >
                                                                <Calculator size={11} />
                                                            </button>
                                                        </div>
                                                    </td>

                                                    {/* Unité */}
                                                    <td className="px-2 py-2">
                                                        <input
                                                            type="text"
                                                            value={item.unit}
                                                            onChange={(e) =>
                                                                handleItemChange(
                                                                    item.id,
                                                                    'unit',
                                                                    e.target.value
                                                                )
                                                            }
                                                            className="w-full bg-transparent p-0.5 outline-none text-center font-mono text-[11px] text-slate-500 dark:text-slate-400 focus:border-b focus:border-indigo-500"
                                                        />
                                                    </td>

                                                    {/* PU HT */}
                                                    <td className="px-2.5 py-2 text-right">
                                                        <input
                                                            type="number"
                                                            step="0.01"
                                                            value={item.unit_price}
                                                            onChange={(e) =>
                                                                handleItemChange(
                                                                    item.id,
                                                                    'unit_price',
                                                                    parseFloat(e.target.value) || 0
                                                                )
                                                            }
                                                            className="w-full bg-transparent p-0.5 outline-none text-right font-medium tabular-nums text-xs text-slate-800 dark:text-slate-200 focus:border-b focus:border-indigo-500"
                                                        />
                                                    </td>

                                                    {/* TVA */}
                                                    <td className="px-2 py-2 text-right text-slate-400 dark:text-slate-500 text-[11px] tabular-nums">
                                                        {item.tva || 10}%
                                                    </td>

                                                    {/* Montant HT */}
                                                    <td className="px-2.5 py-2 text-right font-mono font-semibold tabular-nums text-xs text-slate-900 dark:text-white">
                                                        {lineTotalHT.toFixed(2)} €
                                                    </td>

                                                    {/* Actions ligne (discrètes jusqu'au survol) */}
                                                    <td className="px-2 py-2 text-center">
                                                        <div className="flex items-center justify-center gap-0.5 opacity-40 group-hover:opacity-100 transition-opacity">
                                                            <button
                                                                type="button"
                                                                onClick={() => openDetailModal(item)}
                                                                className="rounded-lg p-1 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                                                                title="Étude de prix, déboursé & options BTP"
                                                            >
                                                                <Sliders size={13} />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteLine(item.id)}
                                                                className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400 transition-colors cursor-pointer"
                                                                title="Supprimer"
                                                            >
                                                                <Trash2 size={13} />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>

                                                {/* Composition ouvrage */}
                                                {item.components && expandedItems.has(item.id) && (
                                                    <tr className="bg-slate-50/70 dark:bg-white/[0.02]">
                                                        <td colSpan={9} className="px-3.5 py-2 pl-12">
                                                            <div className="text-[10px] uppercase text-slate-400 mb-1 font-semibold tracking-wider">
                                                                Composition de l&apos;ouvrage
                                                            </div>
                                                            <div className="space-y-0.5">
                                                                {item.components.map((comp, idx) => (
                                                                    <div
                                                                        key={idx}
                                                                        className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400"
                                                                    >
                                                                        <span className="w-14 text-right font-mono text-[11px]">
                                                                            {comp.quantity} {comp.unit}
                                                                        </span>
                                                                        <span className="text-slate-700 dark:text-slate-300">
                                                                            {comp.name}
                                                                        </span>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                )}

                                                {/* Minute de métré */}
                                                {Array.isArray(item.details) &&
                                                    item.details.length > 0 && (
                                                        <tr className="bg-violet-50/40 dark:bg-violet-950/15">
                                                            <td
                                                                colSpan={9}
                                                                className="px-3.5 py-1 pl-12 text-[10px] text-violet-700 font-mono dark:text-violet-300"
                                                            >
                                                                <span className="mr-2 opacity-70">
                                                                    Minute :
                                                                </span>
                                                                {item.details.map(
                                                                    (d: any, i: number) => (
                                                                        <span key={i} className="mr-2.5">
                                                                            {d.label ? `${d.label}: ` : ''}
                                                                            {d.expression} = {d.result}
                                                                        </span>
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

                    {/* Pied de tableau : Synthèse Financière complète toujours visible (HT / TVA / TTC / Acompte) */}
                    <div className="shrink-0 bg-slate-50/90 dark:bg-[#0E1524] border-t border-slate-200/90 dark:border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                            <span className="tabular-nums">
                                {calculableItems.length}{' '}
                                {calculableItems.length > 1 ? 'prestations' : 'prestation'}
                            </span>
                            <span className="text-slate-300 dark:text-slate-700">·</span>
                            <div className="inline-flex items-center gap-1.5">
                                <span>Acompte</span>
                                <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    value={acomptePct}
                                    onChange={(e) =>
                                        setAcomptePct(parseFloat(e.target.value) || 0)
                                    }
                                    className="w-10 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131B2A] px-1 py-0.5 text-center text-[11px] font-semibold text-slate-800 dark:text-slate-200 outline-none focus:border-indigo-500 tabular-nums"
                                />
                                <span>%</span>
                                <span className="font-mono font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                                    ({formatEur(acompteMontant)})
                                </span>
                            </div>
                        </div>

                        <div className="flex items-center gap-4 text-xs">
                            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                <span>HT</span>
                                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                                    {formatEur(totalHT)}
                                </span>
                            </div>
                            <div className="hidden sm:flex items-center gap-1.5 text-slate-400 dark:text-slate-500">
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

                {/* -------------------------------------------------------------
                    ZONE DROITE : PANNEAU UNIFIÉ (Aperçu PDF en direct / Infos BTP)
                   ------------------------------------------------------------- */}
                {isSidePanelOpen && (
                    <div className="w-full xl:w-[440px] 2xl:w-[500px] shrink-0 h-[520px] xl:h-full min-h-0 flex flex-col rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131B2A] shadow-2xs overflow-hidden">
                        {/* Onglets du panneau droit */}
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
                                    onClick={() => setSideTab('infos')}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                                        sideTab === 'infos'
                                            ? 'bg-white dark:bg-[#1A253A] text-slate-900 dark:text-white shadow-2xs font-semibold'
                                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                    }`}
                                >
                                    <Info size={13} />
                                    <span>Infos chantier</span>
                                </button>
                            </div>

                            {sideTab === 'preview' && (
                                <div className="flex items-center gap-1">
                                    <button
                                        type="button"
                                        onClick={() => setIsPdfModalOpen(true)}
                                        title="Personnaliser les colonnes du PDF"
                                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                    >
                                        <SlidersHorizontal size={14} />
                                    </button>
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
                                        onClick={() => handleGenerateCustomPdf(pdfConfig)}
                                        title="Télécharger le PDF"
                                        className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/15 transition-colors cursor-pointer"
                                    >
                                        <FileDown size={14} />
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* CONTENU ONGLET 1 : APERÇU PDF EN DIRECT */}
                        {sideTab === 'preview' ? (
                            <div className="flex-1 min-h-0 flex flex-col">
                                {/* Barre d'état de pagination exacte + Preset rapide */}
                                <div className="shrink-0 px-3 py-1.5 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0E1524]/50 flex items-center justify-between gap-2 text-[11px]">
                                    <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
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
                                        <span className="text-slate-400 dark:text-slate-500 hidden sm:inline">
                                            {isPreviewLoading ? 'Mise à jour…' : 'Temps réel'}
                                        </span>
                                    </div>

                                    <select
                                        value={activePresetKey}
                                        onChange={(e) => {
                                            const key = e.target.value
                                            if (key === 'CUSTOM') {
                                                setIsPdfModalOpen(true)
                                                return
                                            }
                                            const preset = DEFAULT_PDF_PRESETS[key]
                                            if (preset) {
                                                setPdfConfig(preset.config)
                                                if (typeof window !== 'undefined') {
                                                    localStorage.setItem(
                                                        'trame_pdf_config_devis',
                                                        JSON.stringify(preset.config)
                                                    )
                                                }
                                            }
                                        }}
                                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131B2A] px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                                        title="Modèle de colonnes PDF"
                                    >
                                        <option value="ARCHITECTE_MOE">
                                            Modèle : Complet
                                        </option>
                                        <option value="CLIENT_PARTICULIER">
                                            Modèle : Client
                                        </option>
                                        <option value="EQUIPE_CHANTIER">
                                            Modèle : Chantier (sans prix)
                                        </option>
                                        <option value="CUSTOM">Personnalisé…</option>
                                    </select>
                                </div>

                                {/* Visionneuse PDF A4 double-buffer (zéro clignotement) */}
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
                                                        title={`Aperçu PDF du devis (${slotIdx + 1})`}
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
                            /* CONTENU ONGLET 2 : INFOS CHANTIER & PRO BTP (Propre, sans cartes imbriquées) */
                            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-5">
                                {/* Section Chantier */}
                                <div className="space-y-3">
                                    <div className="flex items-center justify-between">
                                        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                            Chantier & Mission
                                        </h3>
                                        <span className="font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                                            {formattedRef}
                                        </span>
                                    </div>

                                    <div className="rounded-xl bg-slate-50/80 dark:bg-[#0E1524] border border-slate-200/70 dark:border-slate-800 px-3 py-2.5">
                                        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                            {chantierName || 'Chantier non renseigné'}
                                        </p>
                                        <p className="text-[11px] text-slate-400 mt-0.5">
                                            Émis le{' '}
                                            {dateEmission
                                                ? new Date(dateEmission).toLocaleDateString(
                                                      'fr-FR'
                                                  )
                                                : new Date().toLocaleDateString('fr-FR')}
                                        </p>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2.5">
                                        <div>
                                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                                Métier
                                            </label>
                                            <select
                                                value={metier}
                                                onChange={(e) => setMetier(e.target.value)}
                                                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1524] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                                            >
                                                <option value="">Non défini</option>
                                                <option value="RAVALEMENT">RAVALEMENT</option>
                                                <option value="MAÇONNERIE">MAÇONNERIE</option>
                                                <option value="PEINTURE">PEINTURE</option>
                                                <option value="COUVERTURE">COUVERTURE</option>
                                                <option value="ISOLATION">ISOLATION</option>
                                                <option value="ÉLECTRICITÉ">ÉLECTRICITÉ</option>
                                                <option value="PLOMBERIE">PLOMBERIE</option>
                                                <option value="MENUISERIE">MENUISERIE</option>
                                                <option value="RÉNOVATION GLOBALE">RÉNOVATION GLOBALE</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                                Type de mission
                                            </label>
                                            <input
                                                type="text"
                                                value={missionType}
                                                onChange={(e) =>
                                                    setMissionType(e.target.value)
                                                }
                                                placeholder="Ex: Rénovation, Neuf..."
                                                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1524] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Section Payeur / Syndic */}
                                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                            <Building2 size={12} />
                                            Payeur / Syndic
                                        </h3>
                                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-medium">
                                            Copro
                                        </span>
                                    </div>

                                    <input
                                        type="text"
                                        value={payeurName}
                                        onChange={(e) => setPayeurName(e.target.value)}
                                        placeholder="Nom du Syndic / Payeur"
                                        className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1524] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                                    />
                                    <input
                                        type="text"
                                        value={payeurAddress}
                                        onChange={(e) => setPayeurAddress(e.target.value)}
                                        placeholder="Adresse de facturation"
                                        className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1524] px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 outline-none focus:border-indigo-500"
                                    />
                                </div>

                                {/* Section Responsables */}
                                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                        Responsables
                                    </h3>
                                    <div className="grid grid-cols-2 gap-2.5">
                                        <div>
                                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                                Technicien
                                            </label>
                                            <input
                                                type="text"
                                                value={technicien}
                                                onChange={(e) =>
                                                    setTechnicien(e.target.value)
                                                }
                                                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1524] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-indigo-500"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                                Commercial
                                            </label>
                                            <input
                                                type="text"
                                                value={commercial}
                                                onChange={(e) =>
                                                    setCommercial(e.target.value)
                                                }
                                                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1524] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-indigo-500"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Section Signature & Dépôt */}
                                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
                                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                        Suivi client
                                    </h3>
                                    <button
                                        type="button"
                                        onClick={() => setIsSignatureModalOpen(true)}
                                        className="w-full flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500/60 bg-slate-50/60 dark:bg-[#0E1524] text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
                                    >
                                        <span className="flex items-center gap-2">
                                            {signatureInfo?.status === 'signed' ? (
                                                <ShieldCheck
                                                    size={14}
                                                    className="text-emerald-500"
                                                />
                                            ) : (
                                                <PenTool
                                                    size={14}
                                                    className="text-indigo-500"
                                                />
                                            )}
                                            {signatureInfo?.status === 'signed'
                                                ? 'Devis signé · Voir le certificat'
                                                : 'Signature électronique client'}
                                        </span>
                                        <ChevronRight size={13} className="text-slate-400" />
                                    </button>

                                    {reference && (
                                        <Link
                                            href={`/dashboard/depot?devis=${encodeURIComponent(
                                                reference
                                            )}`}
                                            className="w-full flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-violet-400 dark:hover:border-violet-500/60 bg-slate-50/60 dark:bg-[#0E1524] text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors"
                                        >
                                            <span className="flex items-center gap-2">
                                                <Camera
                                                    size={14}
                                                    className="text-violet-500"
                                                />
                                                Photos du Dépôt ({reference})
                                            </span>
                                            <ChevronRight
                                                size={13}
                                                className="text-slate-400"
                                            />
                                        </Link>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* =================================================================
                MODAL APERÇU PDF PLEIN ÉCRAN
               ================================================================= */}
            {isFullscreenPreview && (
                <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-150">
                    <div className="w-full max-w-5xl h-[90vh] rounded-2xl bg-white dark:bg-[#131B2A] border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
                        <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                                <FileText size={16} className="text-indigo-500" />
                                <span className="text-sm font-bold text-slate-900 dark:text-white">
                                    Aperçu PDF — {formattedRef}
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
                                    onClick={() => setIsPdfModalOpen(true)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                    <SlidersHorizontal size={13} />
                                    Colonnes
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleGenerateCustomPdf(pdfConfig)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors cursor-pointer"
                                >
                                    <FileDown size={13} />
                                    Télécharger
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIsFullscreenPreview(false)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                    <X size={16} />
                                </button>
                            </div>
                        </div>

                        <div className="flex-1 min-h-0 bg-slate-200/70 dark:bg-[#0A0F1B] p-4">
                            {activePreviewUrl ? (
                                <iframe
                                    src={`${activePreviewUrl}#toolbar=1&navpanes=0&view=FitH`}
                                    title="Aperçu PDF plein écran"
                                    className="w-full h-full rounded-xl bg-white border border-slate-300 dark:border-slate-700 shadow-md"
                                />
                            ) : (
                                <div className="h-full flex items-center justify-center text-slate-400 text-xs">
                                    Chargement de l&apos;aperçu…
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* =================================================================
                MODAL CHOIX SOURCE IMAGE (Ordinateur ou Dépôt Mobile)
               ================================================================= */}
            {isImageChoiceOpen && (
                <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
                    <div className="max-w-md w-full bg-white dark:bg-[#131B2A] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4">
                        <div className="flex justify-between items-center">
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                <ImageIcon size={16} className="text-indigo-500" />
                                Insérer une photo dans le devis
                            </h3>
                            <button
                                type="button"
                                onClick={() => setIsImageChoiceOpen(false)}
                                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Choisissez la provenance du visuel à ajouter entre les prestations de votre devis :
                        </p>

                        <div className="grid grid-cols-1 gap-2.5">
                            <button
                                type="button"
                                onClick={() => {
                                    setIsImageChoiceOpen(false)
                                    setReplacingItemId(null)
                                    setIsDepotPickerOpen(true)
                                }}
                                className="p-3.5 rounded-xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-500/30 hover:border-violet-500 text-left transition-colors cursor-pointer group flex items-start gap-3"
                            >
                                <div className="p-2 rounded-lg bg-violet-600 text-white shrink-0">
                                    <FolderArchive size={18} />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                            Depuis le Dépôt Photos
                                        </span>
                                        <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                                            KOTA Mobile
                                        </span>
                                    </div>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                        {reference
                                            ? `Sélectionnez un cliché rattaché au devis ${reference}.`
                                            : 'Accédez aux photos de chantiers prises sur smartphone.'}
                                    </p>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setIsImageChoiceOpen(false)
                                    fileInputRef.current?.click()
                                }}
                                className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0E1524] border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 text-left transition-colors cursor-pointer flex items-start gap-3"
                            >
                                <div className="p-2 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                                    <Laptop size={18} />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                        Importer depuis mon ordinateur
                                    </span>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                        Choisissez un fichier image (JPEG, PNG, WebP).
                                    </p>
                                </div>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal Sélecteur Dépôt Photos */}
            <DepotPhotoPickerModal
                isOpen={isDepotPickerOpen}
                onClose={() => {
                    setIsDepotPickerOpen(false)
                    setReplacingItemId(null)
                }}
                currentDevisReference={reference}
                onSelectPhoto={async (photo) => {
                    let devisImageUrl = photo.image_url
                    try {
                        const res = await fetch('/api/devis/copy-photo', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                imageUrl: photo.image_url,
                                devisId: devisId || reference || 'devis',
                            }),
                        })
                        if (res.ok) {
                            const data = await res.json()
                            if (data.success && data.imageUrl) {
                                devisImageUrl = data.imageUrl
                            }
                        }
                    } catch (e) {
                        console.error('Erreur copie photo:', e)
                    }

                    if (replacingItemId) {
                        setItems((prev) =>
                            prev.map((it) =>
                                it.id === replacingItemId
                                    ? {
                                          ...it,
                                          image_url: devisImageUrl,
                                          caption:
                                              photo.title ||
                                              photo.notes ||
                                              'Photo du Dépôt',
                                          details: {
                                              ...it.details,
                                              image_url: devisImageUrl,
                                              caption: photo.title || photo.notes,
                                          },
                                      }
                                    : it
                            )
                        )
                        setReplacingItemId(null)
                    } else {
                        handleSelectDepotPhoto(photo)
                    }
                }}
            />
        </div>
    )
}
