'use client'

import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import {
    ReactFlow,
    ReactFlowProvider,
    Background,
    BackgroundVariant,
    Controls,
    MiniMap,
    MarkerType,
    useReactFlow,
    type Node as RFNode,
    type Edge as RFEdge,
    type Connection,
    type OnNodesChange,
    type OnEdgesChange,
    type Viewport,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useTheme } from 'next-themes'
import {
    Plus,
    LayoutGrid,
    Undo2,
    Redo2,
    Save,
    FolderOpen,
    Terminal,
    Share2,
    RefreshCw,
    Maximize2,
    AlertCircle,
    CheckCircle2,
    Info,
    Loader2,
    ArrowDownUp,
    ArrowLeftRight,
} from 'lucide-react'
import { createClient } from '@/utils/supabase/client'
import {
    checkWorkflowIntegrity,
    confirmMaterialOrder,
    resetNodeExecution,
} from '@/app/actions/workflowEngine'
import { createAutomationTestDevisAction } from '@/app/actions/devis'
import { useRealtimeGraph } from '@/hooks/useRealtimeGraph'
import WorkflowNodeCard, { type FlowNodeData } from './WorkflowNodeCard'
import WorkflowEdgeComponent, { type WorkflowEdgeData } from './WorkflowEdge'
import CollaborativeCursors from './CollaborativeCursors'
import NodeSelectionModal from './NodeSelectionModal'
import NodeDataModal from './NodeDataModal'
import LogsModal from './LogsModal'
import SaveTemplateModal from './SaveTemplateModal'
import TemplateListModal from './TemplateListModal'
import NewNodeQuoteModal from './NewNodeQuoteModal'
import ShareTrackingModal from './ShareTrackingModal'
import {
    getActionMeta,
    type ActionType,
    type WorkflowEdge,
    type WorkflowNode,
    type WorkflowNodeData,
} from '@/lib/workflow/types'
import {
    computeAutoLayout,
    getEdgeBranch,
    wouldCreateCycle,
} from '@/lib/workflow/graphUtils'

const nodeTypes = {
    workflowNode: WorkflowNodeCard,
}

const edgeTypes = {
    workflowEdge: WorkflowEdgeComponent,
}

type ToastState = {
    type: 'success' | 'error' | 'info'
    message: string
} | null

type HistorySnapshot = {
    nodes: WorkflowNode[]
    edges: WorkflowEdge[]
}

function SuiviGraphCanvas({ chantierId, user }: { chantierId: string; user: any }) {
    const supabase = useMemo(() => createClient(), [])
    const { resolvedTheme } = useTheme()
    const { fitView, screenToFlowPosition, getViewport } = useReactFlow()
    const wrapperRef = useRef<HTMLDivElement>(null)

    const [dbNodes, setDbNodes] = useState<WorkflowNode[]>([])
    const [flowNodes, setFlowNodes] = useState<RFNode[]>([])
    const [dbEdges, setDbEdges] = useState<WorkflowEdge[]>([])
    const draggingNodeIdRef = useRef<string | null>(null)
    const runEngineSyncRef = useRef<((silent?: boolean) => Promise<void>) | null>(null)
    const [devisList, setDevisList] = useState<any[]>([])
    const [facturesList, setFacturesList] = useState<any[]>([])
    const [shareEnabled, setShareEnabled] = useState(false)
    const [shareToken, setShareToken] = useState<string | null>(null)
    const [loading, setLoading] = useState(true)
    const [syncing, setSyncing] = useState(false)
    const [processingNodeId, setProcessingNodeId] = useState<string | null>(null)
    const [layoutDir, setLayoutDir] = useState<'LR' | 'TB'>('LR')
    const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, zoom: 1 })
    const [toast, setToast] = useState<ToastState>(null)
    const [selectedIds, setSelectedIds] = useState<{ nodes: string[]; edges: string[] }>({
        nodes: [],
        edges: [],
    })

    // Modals
    const [isAddModalOpen, setIsAddModalOpen] = useState(false)
    const [dataModalNode, setDataModalNode] = useState<WorkflowNode | null>(null)
    const [isLogsOpen, setIsLogsOpen] = useState(false)
    const [isSaveTemplateOpen, setIsSaveTemplateOpen] = useState(false)
    const [isLoadTemplateOpen, setIsLoadTemplateOpen] = useState(false)
    const [isShareOpen, setIsShareOpen] = useState(false)
    const [isQuoteModalOpen, setIsQuoteModalOpen] = useState(false)
    const [confirmResetPlay, setConfirmResetPlay] = useState<WorkflowNode | null>(null)

    // Undo / Redo stacks
    const [past, setPast] = useState<HistorySnapshot[]>([])
    const [future, setFuture] = useState<HistorySnapshot[]>([])
    const dragStartSnapshotRef = useRef<HistorySnapshot | null>(null)

    const showToast = useCallback((type: 'success' | 'error' | 'info', message: string) => {
        setToast({ type, message })
    }, [])

    useEffect(() => {
        if (!toast) return
        const t = setTimeout(() => setToast(null), 3800)
        return () => clearTimeout(t)
    }, [toast])

    const pushHistory = useCallback((snapshotNodes: WorkflowNode[], snapshotEdges: WorkflowEdge[]) => {
        setPast((prev) => [...prev.slice(-24), { nodes: snapshotNodes, edges: snapshotEdges }])
        setFuture([])
    }, [])

    // Full data fetcher (nodes, edges, devis, factures, share state)
    const fetchAllData = useCallback(
        async (shouldFit = false) => {
            const [nodesRes, edgesRes, devisRes, facturesRes, chantierRes] = await Promise.all([
                supabase.from('chantier_nodes').select('*').eq('chantier_id', chantierId),
                supabase.from('chantier_edges').select('*').eq('chantier_id', chantierId),
                supabase
                    .from('devis')
                    .select('id, reference, name, status, total_ht')
                    .eq('chantier_id', chantierId)
                    .order('created_at', { ascending: false }),
                supabase
                    .from('factures')
                    .select('id, reference, type, status, total_ttc')
                    .eq('chantier_id', chantierId)
                    .is('deleted_at', null)
                    .order('date_emission', { ascending: false }),
                supabase.from('chantiers').select('*').eq('id', chantierId).maybeSingle(),
            ])

            const fetchedNodes = (nodesRes.data || []) as WorkflowNode[]
            const fetchedEdges = (edgesRes.data || []) as WorkflowEdge[]

            setDbNodes(fetchedNodes)
            setDbEdges(fetchedEdges)
            setDevisList(
                (devisRes.data || []).map((d: any) => ({
                    ...d,
                    total_ttc: Number(d.total_ht || 0) * 1.2,
                }))
            )
            setFacturesList(facturesRes.data || [])

            const playNode = fetchedNodes.find((n) => n.action_type === 'play')
            const ch: any = chantierRes.data
            setShareEnabled(
                Boolean(ch?.share_enabled ?? playNode?.data?.client_share_enabled ?? false)
            )
            setShareToken(ch?.share_token || playNode?.data?.client_share_token || null)

            setLoading(false)
            if (shouldFit && fetchedNodes.length > 0) {
                setTimeout(() => {
                    fitView({ padding: 0.2, duration: 400 })
                }, 60)
            }
        },
        [chantierId, supabase, fitView]
    )

    // Real-Time Hook (presence, cursors, live drag, reload broadcast)
    const {
        cursors,
        presentUsers,
        remoteNodePositions,
        emitCursorMove,
        emitNodeDrag,
        emitNodeDragEnd,
        emitGraphReload,
        clearRemoteNodePosition,
    } = useRealtimeGraph(chantierId, user, () => {
        fetchAllData(true)
        showToast('info', 'Graphe mis à jour par un collaborateur.')
    })

    useEffect(() => {
        fetchAllData(true)
    }, [fetchAllData])

    // Realtime DB Subscription (nodes + edges)
    useEffect(() => {
        const channel = supabase
            .channel(`realtime_chantier_db_${chantierId}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'chantier_nodes',
                    filter: `chantier_id=eq.${chantierId}`,
                },
                (payload) => {
                    if (payload.eventType === 'INSERT') {
                        const inserted = payload.new as WorkflowNode
                        setDbNodes((prev) =>
                            prev.some((n) => n.id === inserted.id) ? prev : [...prev, inserted]
                        )
                    } else if (payload.eventType === 'UPDATE') {
                        const updated = payload.new as WorkflowNode
                        const prevStatus = (payload.old as any)?.status
                        clearRemoteNodePosition(updated.id)
                        setDbNodes((prev) =>
                            prev.map((n) => (n.id === updated.id ? updated : n))
                        )
                        // Auto-cascade downstream nodes live when a quote node is signed externally
                        if (
                            updated.action_type === 'quote' &&
                            updated.status === 'done' &&
                            prevStatus !== 'done'
                        ) {
                            setTimeout(() => {
                                runEngineSyncRef.current?.(false)
                            }, 250)
                        }
                    } else if (payload.eventType === 'DELETE') {
                        const oldId = (payload.old as any)?.id
                        if (oldId) {
                            clearRemoteNodePosition(oldId)
                            setDbNodes((prev) => prev.filter((n) => n.id !== oldId))
                        }
                    }
                }
            )
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'chantier_edges',
                    filter: `chantier_id=eq.${chantierId}`,
                },
                (payload) => {
                    if (payload.eventType === 'INSERT') {
                        const inserted = payload.new as WorkflowEdge
                        setDbEdges((prev) =>
                            prev.some((e) => e.id === inserted.id) ? prev : [...prev, inserted]
                        )
                    } else if (payload.eventType === 'DELETE') {
                        const oldId = (payload.old as any)?.id
                        if (oldId) {
                            setDbEdges((prev) => prev.filter((e) => e.id !== oldId))
                        }
                    }
                }
            )
            .subscribe()

        return () => {
            supabase.removeChannel(channel)
        }
    }, [chantierId, supabase, clearRemoteNodePosition])

    // Run workflow engine & refresh state
    const runEngineSync = useCallback(
        async (silent = false) => {
            setSyncing(true)
            const res = await checkWorkflowIntegrity(chantierId)
            await fetchAllData(false)
            setSyncing(false)
            if (!silent) {
                if (res.success) {
                    const count = res.updates?.length || 0
                    showToast(
                        'success',
                        count > 0
                            ? `Moteur synchronisé : ${count} étape(s) mise(s) à jour.`
                            : 'Workflow à jour (état stable).'
                    )
                } else {
                    showToast('error', res.error || 'Erreur moteur de workflow')
                }
            }
        },
        [chantierId, fetchAllData, showToast]
    )

    // Generate 4 test quotes on this chantier for automation testing
    const handleGenerateTestDevis = useCallback(async (): Promise<string | null> => {
        const res = await createAutomationTestDevisAction(chantierId)
        if (res.success && res.devis && res.devis.length > 0) {
            await fetchAllData(false)
            showToast('success', `${res.devis.length} devis de test créés pour ce chantier !`)
            return res.devis[0].id
        }
        showToast('error', res.error || 'Erreur lors de la création des devis de test.')
        return null
    }, [chantierId, fetchAllData, showToast])
    runEngineSyncRef.current = runEngineSync

    // Create Node
    const createNode = useCallback(
        async (actionType: ActionType, label: string, customData: WorkflowNodeData = {}) => {
            pushHistory(dbNodes, dbEdges)
            const meta = getActionMeta(actionType)

            // Place new node cleanly to the right of rightmost node or at viewport center
            let posX = 120
            let posY = 180
            if (dbNodes.length > 0) {
                const maxX = Math.max(...dbNodes.map((n) => Number(n.position_x) || 0))
                const rightmost = dbNodes.find((n) => Number(n.position_x) === maxX)
                posX = Math.round(maxX + 330)
                posY = Math.round(Number(rightmost?.position_y) || 180)
            }

            const defaultData: WorkflowNodeData = {
                client_visible: meta.defaultClientVisible,
                ...(actionType === 'condition'
                    ? {
                          condition_field: 'devis_total_ttc',
                          condition_operator: '>',
                          condition_value: 5000,
                          branches: {},
                      }
                    : {}),
                ...(actionType === 'delay' ? { delay_days: 3, delay_hours: 0 } : {}),
                ...customData,
            }

            const { data, error } = await supabase
                .from('chantier_nodes')
                .insert({
                    chantier_id: chantierId,
                    type: 'step',
                    action_type: actionType,
                    label,
                    status: 'pending',
                    position_x: posX,
                    position_y: posY,
                    data: defaultData,
                })
                .select()
                .single()

            if (error || !data) {
                showToast('error', "Erreur lors de l'ajout de l'étape.")
                return
            }

            setDbNodes((prev) =>
                prev.some((n) => n.id === data.id) ? prev : [...prev, data as WorkflowNode]
            )
            setIsAddModalOpen(false)
            showToast('success', `Étape "${label}" ajoutée.`)
        },
        [chantierId, dbNodes, dbEdges, pushHistory, supabase, showToast]
    )

    const handleSelectNodeType = useCallback(
        (type: ActionType, label: string) => {
            if (type === 'quote') {
                setIsAddModalOpen(false)
                setIsQuoteModalOpen(true)
            } else {
                createNode(type, label)
            }
        },
        [createNode]
    )

    // Delete Node
    const deleteNode = useCallback(
        async (nodeId: string) => {
            pushHistory(dbNodes, dbEdges)
            setDbNodes((prev) => prev.filter((n) => n.id !== nodeId))
            setDbEdges((prev) => prev.filter((e) => e.source !== nodeId && e.target !== nodeId))

            await supabase
                .from('chantier_edges')
                .delete()
                .or(`source.eq.${nodeId},target.eq.${nodeId}`)
            await supabase.from('chantier_nodes').delete().eq('id', nodeId)

            await checkWorkflowIntegrity(chantierId)
            showToast('info', 'Étape supprimée.')
        },
        [chantierId, dbNodes, dbEdges, pushHistory, supabase, showToast]
    )

    // Delete Edge
    const deleteEdge = useCallback(
        async (edgeId: string) => {
            const targetEdge = dbEdges.find((e) => e.id === edgeId)
            if (!targetEdge) return
            pushHistory(dbNodes, dbEdges)

            setDbEdges((prev) => prev.filter((e) => e.id !== edgeId))
            await supabase.from('chantier_edges').delete().eq('id', edgeId)

            // Clean up condition node branches map if applicable
            const sourceNode = dbNodes.find((n) => n.id === targetEdge.source)
            if (sourceNode?.action_type === 'condition' && sourceNode.data?.branches) {
                const nextBranches = { ...sourceNode.data.branches }
                delete nextBranches[targetEdge.target]
                const nextData = { ...sourceNode.data, branches: nextBranches }
                setDbNodes((prev) =>
                    prev.map((n) => (n.id === sourceNode.id ? { ...n, data: nextData } : n))
                )
                await supabase
                    .from('chantier_nodes')
                    .update({ data: nextData })
                    .eq('id', sourceNode.id)
            }

            await checkWorkflowIntegrity(chantierId)
            showToast('info', 'Lien supprimé.')
        },
        [chantierId, dbNodes, dbEdges, pushHistory, supabase, showToast]
    )

    // Connect two nodes via drag-to-connect with strict cycle detection
    const handleConnect = useCallback(
        async (connection: Connection) => {
            const { source, target, sourceHandle } = connection
            if (!source || !target) return

            if (source === target) {
                showToast('error', 'Un bloc ne peut pas être relié à lui-même.')
                return
            }

            if (dbEdges.some((e) => e.source === source && e.target === target)) {
                showToast('info', 'Ce lien existe déjà.')
                return
            }

            if (wouldCreateCycle(dbEdges, source, target)) {
                showToast('error', 'Lien refusé : une boucle circulaire casserait la séquence.')
                return
            }

            pushHistory(dbNodes, dbEdges)
            const branchHandle =
                sourceHandle === 'true' || sourceHandle === 'false' ? sourceHandle : null

            // Insert edge (try with source_handle, fallback if migration not yet applied)
            let inserted: WorkflowEdge | null = null
            const { data, error } = await supabase
                .from('chantier_edges')
                .insert({
                    chantier_id: chantierId,
                    source,
                    target,
                    ...(branchHandle ? { source_handle: branchHandle } : {}),
                })
                .select()
                .single()

            if (!error && data) {
                inserted = data as WorkflowEdge
            } else {
                const { data: legacyData, error: legacyErr } = await supabase
                    .from('chantier_edges')
                    .insert({
                        chantier_id: chantierId,
                        source,
                        target,
                    })
                    .select()
                    .single()
                if (!legacyErr && legacyData) {
                    inserted = { ...(legacyData as WorkflowEdge), source_handle: branchHandle }
                }
            }

            if (!inserted) {
                showToast('error', 'Impossible de créer ce lien.')
                return
            }

            setDbEdges((prev) =>
                prev.some((e) => e.id === inserted!.id) ? prev : [...prev, inserted!]
            )

            // If source is a condition node, persist branch mapping in sourceNode.data.branches
            const sourceNode = dbNodes.find((n) => n.id === source)
            if (sourceNode?.action_type === 'condition') {
                const branch: 'true' | 'false' = branchHandle === 'false' ? 'false' : 'true'
                const nextData: WorkflowNodeData = {
                    ...(sourceNode.data || {}),
                    branches: {
                        ...(sourceNode.data?.branches || {}),
                        [target]: branch,
                    },
                }
                setDbNodes((prev) =>
                    prev.map((n) => (n.id === source ? { ...n, data: nextData } : n))
                )
                await supabase
                    .from('chantier_nodes')
                    .update({ data: nextData })
                    .eq('id', source)
            }

            await runEngineSync(true)
        },
        [chantierId, dbNodes, dbEdges, pushHistory, supabase, showToast, runEngineSync]
    )

    // Toggle Node Status (with play confirmation & parent guards)
    const executeToggleStatus = useCallback(
        async (node: WorkflowNode, forceResetPlay = false) => {
            if (node.action_type === 'play' && node.status === 'done' && !forceResetPlay) {
                setConfirmResetPlay(node)
                return
            }

            const playNode = dbNodes.find((n) => n.action_type === 'play')
            const isPlay = node.action_type === 'play'

            // Reset entire chantier when toggling play OFF
            if (isPlay && node.status === 'done') {
                setProcessingNodeId(node.id)
                setDbNodes((prev) =>
                    prev.map((n) => ({
                        ...n,
                        status: 'pending',
                        data: { ...(n.data || {}), branch_skipped: false },
                    }))
                )
                await supabase
                    .from('chantier_nodes')
                    .update({ status: 'pending' })
                    .eq('chantier_id', chantierId)
                await runEngineSync(true)
                setProcessingNodeId(null)
                showToast('info', 'Automatisation réinitialisée.')
                return
            }

            const nextStatus = node.status === 'done' ? 'pending' : 'done'

            // Guard: cannot validate non-play node if play exists and is not active
            if (!isPlay && nextStatus === 'done') {
                if (playNode && playNode.status !== 'done') {
                    showToast('error', "Activez d'abord le bloc Lancement.")
                    return
                }
                const parentIds = dbEdges
                    .filter((e) => e.target === node.id)
                    .map((e) => e.source)
                const pendingParent = parentIds
                    .map((pid) => dbNodes.find((n) => n.id === pid))
                    .find((p) => p && p.status !== 'done')
                if (pendingParent) {
                    showToast(
                        'error',
                        `Complétez d'abord l'étape précédente : "${pendingParent.label}".`
                    )
                    return
                }
            }

            setProcessingNodeId(node.id)
            setDbNodes((prev) =>
                prev.map((n) => (n.id === node.id ? { ...n, status: nextStatus } : n))
            )

            await supabase
                .from('chantier_nodes')
                .update({ status: nextStatus })
                .eq('id', node.id)

            await runEngineSync(true)
            setProcessingNodeId(null)
        },
        [chantierId, dbNodes, dbEdges, supabase, runEngineSync, showToast]
    )

    // Rename Node
    const handleRenameNode = useCallback(
        async (nodeId: string, label: string) => {
            setDbNodes((prev) => prev.map((n) => (n.id === nodeId ? { ...n, label } : n)))
            await supabase.from('chantier_nodes').update({ label }).eq('id', nodeId)
        },
        [supabase]
    )

    // Save Node Data from NodeDataModal
    const handleSaveNodeData = useCallback(
        async (nodeId: string, newData: WorkflowNodeData) => {
            setDbNodes((prev) =>
                prev.map((n) => (n.id === nodeId ? { ...n, data: newData } : n))
            )
            const { error } = await supabase
                .from('chantier_nodes')
                .update({ data: newData })
                .eq('id', nodeId)

            if (error) {
                showToast('error', 'Erreur lors de la sauvegarde de la configuration.')
            } else {
                showToast('success', 'Configuration enregistrée.')
                await runEngineSync(true)
            }
        },
        [supabase, showToast, runEngineSync]
    )

    // Confirm Material Order directly from Node Card
    const handleConfirmMaterial = useCallback(
        async (nodeId: string) => {
            setProcessingNodeId(nodeId)
            const res = await confirmMaterialOrder(nodeId)
            await fetchAllData(false)
            setProcessingNodeId(null)
            if (res.success) {
                showToast('success', 'Commande matériaux confirmée — étape débloquée !')
            } else {
                showToast('error', res.error || 'Erreur lors de la confirmation.')
            }
        },
        [fetchAllData, showToast]
    )

    // Reset execution flags on an automation node
    const handleResetNodeExecution = useCallback(
        async (nodeId: string) => {
            setProcessingNodeId(nodeId)
            const res = await resetNodeExecution(nodeId, chantierId)
            await fetchAllData(false)
            setProcessingNodeId(null)
            if (res.success) {
                showToast('info', "Exécution réinitialisée et réévaluée.")
            } else {
                showToast('error', res.error || 'Erreur lors de la réinitialisation.')
            }
        },
        [chantierId, fetchAllData, showToast]
    )

    // Auto-Layout (Dagre LR / TB)
    const handleAutoLayout = useCallback(
        async (direction: 'LR' | 'TB') => {
            if (dbNodes.length === 0) return
            pushHistory(dbNodes, dbEdges)
            setLayoutDir(direction)

            const positions = computeAutoLayout(dbNodes, dbEdges, direction)
            const nextNodes = dbNodes.map((n) => ({
                ...n,
                position_x: positions[n.id]?.x ?? n.position_x,
                position_y: positions[n.id]?.y ?? n.position_y,
            }))
            setDbNodes(nextNodes)

            await Promise.all(
                nextNodes.map((n) =>
                    supabase
                        .from('chantier_nodes')
                        .update({ position_x: n.position_x, position_y: n.position_y })
                        .eq('id', n.id)
                )
            )
            emitGraphReload()
            setTimeout(() => fitView({ padding: 0.2, duration: 400 }), 40)
            showToast(
                'success',
                `Graphe aligné (${direction === 'LR' ? 'Horizontal' : 'Vertical'}).`
            )
        },
        [dbNodes, dbEdges, pushHistory, supabase, emitGraphReload, fitView, showToast]
    )

    // Undo / Redo restoration helper
    const restoreSnapshot = useCallback(
        async (target: HistorySnapshot) => {
            setDbNodes(target.nodes)
            setDbEdges(target.edges)

            // Sync positions & existence back to DB cleanly
            await supabase.from('chantier_edges').delete().eq('chantier_id', chantierId)
            await supabase.from('chantier_nodes').delete().eq('chantier_id', chantierId)

            if (target.nodes.length > 0) {
                await supabase.from('chantier_nodes').insert(
                    target.nodes.map((n) => ({
                        id: n.id,
                        chantier_id: chantierId,
                        type: n.type || 'step',
                        action_type: n.action_type,
                        label: n.label,
                        status: n.status,
                        position_x: Math.round(n.position_x),
                        position_y: Math.round(n.position_y),
                        data: n.data || {},
                    }))
                )
            }
            if (target.edges.length > 0) {
                const { error } = await supabase.from('chantier_edges').insert(
                    target.edges.map((e) => ({
                        id: e.id,
                        chantier_id: chantierId,
                        source: e.source,
                        target: e.target,
                        source_handle: e.source_handle || null,
                    }))
                )
                if (error) {
                    await supabase.from('chantier_edges').insert(
                        target.edges.map((e) => ({
                            id: e.id,
                            chantier_id: chantierId,
                            source: e.source,
                            target: e.target,
                        }))
                    )
                }
            }
            emitGraphReload()
        },
        [chantierId, supabase, emitGraphReload]
    )

    const handleUndo = useCallback(async () => {
        if (past.length === 0) return
        const previous = past[past.length - 1]
        setPast((p) => p.slice(0, -1))
        setFuture((f) => [{ nodes: dbNodes, edges: dbEdges }, ...f])
        await restoreSnapshot(previous)
        showToast('info', 'Action annulée.')
    }, [past, dbNodes, dbEdges, restoreSnapshot, showToast])

    const handleRedo = useCallback(async () => {
        if (future.length === 0) return
        const next = future[0]
        setFuture((f) => f.slice(1))
        setPast((p) => [...p, { nodes: dbNodes, edges: dbEdges }])
        await restoreSnapshot(next)
        showToast('info', 'Action rétablie.')
    }, [future, dbNodes, dbEdges, restoreSnapshot, showToast])

    // Keyboard shortcuts (Ctrl+Z, Ctrl+Y, Delete, Escape)
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement)?.tagName
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
                e.preventDefault()
                if (e.shiftKey) handleRedo()
                else handleUndo()
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
                e.preventDefault()
                handleRedo()
            } else if (e.key === 'Delete' || e.key === 'Backspace') {
                if (selectedIds.edges.length > 0) {
                    e.preventDefault()
                    selectedIds.edges.forEach((eid) => deleteEdge(eid))
                } else if (selectedIds.nodes.length > 0) {
                    e.preventDefault()
                    selectedIds.nodes.forEach((nid) => deleteNode(nid))
                }
            } else if (e.key === 'Escape') {
                setIsAddModalOpen(false)
                setDataModalNode(null)
                setIsLogsOpen(false)
                setIsSaveTemplateOpen(false)
                setIsLoadTemplateOpen(false)
                setIsShareOpen(false)
                setConfirmResetPlay(null)
            }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [handleUndo, handleRedo, selectedIds, deleteEdge, deleteNode])

    // Compute progress (exclude play & branch_skipped nodes!)
    const { progressPercent, doneCount, totalActiveSteps } = useMemo(() => {
        const steps = dbNodes.filter(
            (n) => n.action_type !== 'play' && !n.data?.branch_skipped
        )
        const done = steps.filter((n) => n.status === 'done').length
        return {
            totalActiveSteps: steps.length,
            doneCount: done,
            progressPercent: steps.length > 0 ? Math.round((done / steps.length) * 100) : 0,
        }
    }, [dbNodes])

    // Sync DB / Realtime state into React Flow nodes while preserving internal measured/dragging/selected state
    const handleConfigureNode = useCallback((n: WorkflowNode) => {
        setDataModalNode(n)
        if (n.action_type === 'quote' || n.action_type === 'invoice') {
            fetchAllData(false)
        }
    }, [fetchAllData])

    useEffect(() => {
        const playNode = dbNodes.find((n) => n.action_type === 'play')
        const isPlayDone = playNode ? playNode.status === 'done' : true

        setFlowNodes((prev) => {
            const prevMap = new Map(prev.map((n) => [n.id, n]))
            return dbNodes.map((node) => {
                const existing = prevMap.get(node.id)
                if (draggingNodeIdRef.current === node.id && existing) {
                    return existing
                }

                const remote = remoteNodePositions[node.id]
                const position = remote
                    ? { x: remote.x, y: remote.y }
                    : { x: Number(node.position_x) || 0, y: Number(node.position_y) || 0 }

                const incoming = dbEdges.filter((e) => e.target === node.id)
                const allParentsDone =
                    incoming.length > 0 &&
                    incoming.every((e) => {
                        const p = dbNodes.find((n) => n.id === e.source)
                        return p?.status === 'done'
                    })
                const isNext =
                    node.action_type !== 'play' &&
                    node.status === 'pending' &&
                    !node.data?.branch_skipped &&
                    isPlayDone &&
                    allParentsDone

                const linkedDevis =
                    node.action_type === 'quote'
                        ? node.data?.devis_id
                            ? devisList.find((d) => d.id === node.data?.devis_id) || null
                            : devisList[0] || null
                        : null

                const linkedFacture =
                    node.action_type === 'invoice'
                        ? node.data?.facture_id
                            ? facturesList.find((f) => f.id === node.data?.facture_id) || null
                            : facturesList[0] || null
                        : null

                const flowData: FlowNodeData = {
                    node,
                    isNext,
                    isProcessing: processingNodeId === node.id,
                    linkedDevis,
                    linkedFacture,
                    onToggleStatus: executeToggleStatus,
                    onConfigure: handleConfigureNode,
                    onRename: handleRenameNode,
                    onDelete: deleteNode,
                    onConfirmMaterial: handleConfirmMaterial,
                }

                return {
                    ...(existing || {}),
                    id: node.id,
                    type: 'workflowNode',
                    position,
                    data: flowData as unknown as Record<string, unknown>,
                }
            })
        })
    }, [
        dbNodes,
        dbEdges,
        remoteNodePositions,
        devisList,
        facturesList,
        processingNodeId,
        executeToggleStatus,
        handleConfigureNode,
        handleRenameNode,
        deleteNode,
        handleConfirmMaterial,
    ])

    // Build React Flow edges
    const rfEdges: RFEdge[] = useMemo(() => {
        return dbEdges.map((edge) => {
            const sourceNode = dbNodes.find((n) => n.id === edge.source)
            const targetNode = dbNodes.find((n) => n.id === edge.target)
            const branch = getEdgeBranch(edge, sourceNode)
            const isSkipped = Boolean(
                targetNode?.data?.branch_skipped ||
                    (sourceNode?.action_type === 'condition' &&
                        typeof sourceNode.data?.condition_result === 'boolean' &&
                        branch !== (sourceNode.data.condition_result ? 'true' : 'false'))
            )
            const isCompleted =
                !isSkipped && sourceNode?.status === 'done' && targetNode?.status === 'done'
            const isActive =
                !isSkipped && sourceNode?.status === 'done' && targetNode?.status !== 'done'

            const edgeData: WorkflowEdgeData = {
                branch,
                isActive,
                isCompleted,
                isSkipped,
                onDeleteEdge: deleteEdge,
            }

            return {
                id: edge.id,
                source: edge.source,
                target: edge.target,
                sourceHandle: branch || undefined,
                type: 'workflowEdge',
                animated: isActive,
                selected: selectedIds.edges.includes(edge.id),
                markerEnd: {
                    type: MarkerType.ArrowClosed,
                    width: 16,
                    height: 16,
                    color: isSkipped
                        ? '#94a3b8'
                        : branch === 'true'
                        ? '#10b981'
                        : branch === 'false'
                        ? '#f43f5e'
                        : isCompleted
                        ? '#22c55e'
                        : isActive
                        ? '#3b82f6'
                        : '#64748b',
                },
                data: edgeData as unknown as Record<string, unknown>,
            }
        })
    }, [dbEdges, dbNodes, selectedIds.edges, deleteEdge])

    // Handle React Flow node changes natively via changes.applyTo (zero flicker during drag)
    const handleNodesChange: OnNodesChange = useCallback((changes) => {
        setFlowNodes((prev) => changes.applyTo(prev))

        const selectChanges = changes.getByType('select')
        if (selectChanges.length > 0) {
            setSelectedIds((prev) => {
                const nextSet = new Set(prev.nodes)
                let changed = false
                for (const sc of selectChanges) {
                    if (sc.selected && !nextSet.has(sc.id)) {
                        nextSet.add(sc.id)
                        changed = true
                    } else if (!sc.selected && nextSet.has(sc.id)) {
                        nextSet.delete(sc.id)
                        changed = true
                    }
                }
                return changed ? { ...prev, nodes: Array.from(nextSet) } : prev
            })
        }
    }, [])

    const handleEdgesChange: OnEdgesChange = useCallback((changes) => {
        const selectChanges = changes.getByType('select')
        if (selectChanges.length > 0) {
            setSelectedIds((prev) => {
                const nextSet = new Set(prev.edges)
                let changed = false
                for (const sc of selectChanges) {
                    if (sc.selected && !nextSet.has(sc.id)) {
                        nextSet.add(sc.id)
                        changed = true
                    } else if (!sc.selected && nextSet.has(sc.id)) {
                        nextSet.delete(sc.id)
                        changed = true
                    }
                }
                return changed ? { ...prev, edges: Array.from(nextSet) } : prev
            })
        }
    }, [])

    const handleMove = useCallback((_e: unknown, vp: Viewport) => {
        setViewport((prev) =>
            prev.x === vp.x && prev.y === vp.y && prev.zoom === vp.zoom ? prev : vp
        )
    }, [])

    const handleInit = useCallback(() => {
        const vp = getViewport()
        setViewport((prev) =>
            prev.x === vp.x && prev.y === vp.y && prev.zoom === vp.zoom ? prev : vp
        )
    }, [getViewport])

    const miniMapNodeColor = useCallback((rfNode: RFNode) => {
        const fd = rfNode.data as unknown as FlowNodeData
        return getActionMeta(fd?.node?.action_type).accentHex
    }, [])

    const handleMouseMove = useCallback(
        (e: React.MouseEvent) => {
            if (!wrapperRef.current || draggingNodeIdRef.current) return
            const flowPos = screenToFlowPosition({ x: e.clientX, y: e.clientY })
            emitCursorMove(flowPos.x, flowPos.y)
        },
        [screenToFlowPosition, emitCursorMove]
    )

    const isDark = resolvedTheme !== 'light'

    return (
        <div
            ref={wrapperRef}
            onMouseMove={handleMouseMove}
            className="relative w-full h-full rounded-2xl overflow-hidden border border-gray-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] shadow-xl select-none"
        >
            {/* Top-Left Overlay: Progress + Studio Toolbar */}
            <div className="absolute top-4 left-4 z-30 flex flex-wrap items-center gap-2 max-w-[calc(100%-10rem)]">
                {/* Progress Pill */}
                <div className="flex items-center gap-3 px-3.5 py-2 rounded-xl bg-white/90 dark:bg-[#141720]/90 backdrop-blur-md border border-gray-200 dark:border-white/10 shadow-sm">
                    <div className="flex flex-col">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                            Avancement
                        </span>
                        <span className="text-xs font-bold text-gray-900 dark:text-white">
                            {doneCount}/{totalActiveSteps} ({progressPercent}%)
                        </span>
                    </div>
                    <div className="w-20 h-2 rounded-full bg-gray-200 dark:bg-white/10 overflow-hidden">
                        <div
                            className="h-full rounded-full bg-gradient-to-r from-blue-500 to-emerald-500 transition-all duration-500"
                            style={{ width: `${progressPercent}%` }}
                        />
                    </div>
                </div>

                {/* Primary Actions Toolbar */}
                <div className="flex flex-wrap items-center gap-1 p-1.5 rounded-xl bg-white/90 dark:bg-[#141720]/90 backdrop-blur-md border border-gray-200 dark:border-white/10 shadow-sm">
                    <button
                        onClick={() => setIsAddModalOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition-colors"
                    >
                        <Plus size={14} />
                        Étape
                    </button>

                    <div className="h-5 w-px bg-gray-200 dark:bg-white/10 mx-0.5" />

                    <button
                        onClick={() => runEngineSync(false)}
                        disabled={syncing}
                        title="Synchroniser et évaluer tout le workflow"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                    >
                        <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
                        Exécuter
                    </button>

                    <button
                        onClick={() => handleAutoLayout(layoutDir === 'LR' ? 'TB' : 'LR')}
                        title="Réorganiser automatiquement le graphe (Horizontal / Vertical)"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
                    >
                        {layoutDir === 'LR' ? (
                            <ArrowLeftRight size={14} />
                        ) : (
                            <ArrowDownUp size={14} />
                        )}
                        Auto-Layout
                    </button>

                    <button
                        onClick={() => fitView({ padding: 0.2, duration: 350 })}
                        title="Ajuster la vue à tout le graphe"
                        className="p-1.5 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
                    >
                        <Maximize2 size={14} />
                    </button>

                    <div className="h-5 w-px bg-gray-200 dark:bg-white/10 mx-0.5" />

                    <button
                        onClick={handleUndo}
                        disabled={past.length === 0}
                        title="Annuler (Ctrl+Z)"
                        className="p-1.5 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 disabled:opacity-30 transition-colors"
                    >
                        <Undo2 size={14} />
                    </button>
                    <button
                        onClick={handleRedo}
                        disabled={future.length === 0}
                        title="Rétablir (Ctrl+Y)"
                        className="p-1.5 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 disabled:opacity-30 transition-colors"
                    >
                        <Redo2 size={14} />
                    </button>

                    <div className="h-5 w-px bg-gray-200 dark:bg-white/10 mx-0.5" />

                    <button
                        onClick={() => setIsLoadTemplateOpen(true)}
                        title="Charger un modèle de workflow"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
                    >
                        <FolderOpen size={14} />
                        Modèles
                    </button>
                    <button
                        onClick={() => setIsSaveTemplateOpen(true)}
                        title="Sauvegarder ce graphe comme modèle"
                        className="p-1.5 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
                    >
                        <Save size={14} />
                    </button>

                    <div className="h-5 w-px bg-gray-200 dark:bg-white/10 mx-0.5" />

                    <button
                        onClick={() => setIsShareOpen(true)}
                        title="Portail de suivi client partageable"
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                            shareEnabled
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                                : 'text-blue-700 dark:text-blue-400 hover:bg-blue-500/10'
                        }`}
                    >
                        <Share2 size={14} />
                        Suivi Client
                    </button>

                    <button
                        onClick={() => setIsLogsOpen(true)}
                        title="Journal d'exécution du moteur"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 transition-colors"
                    >
                        <Terminal size={14} />
                        Logs
                    </button>
                </div>
            </div>

            {/* Top-Right: Present Collaborators */}
            {presentUsers.length > 0 && (
                <div className="absolute top-4 right-4 z-30 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/90 dark:bg-[#141720]/90 backdrop-blur-md border border-gray-200 dark:border-white/10 shadow-sm">
                    <div className="flex -space-x-2">
                        {presentUsers.map((u: any, idx: number) => (
                            <div
                                key={`${u.email || idx}-${idx}`}
                                title={u.email}
                                className="flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold text-white ring-2 ring-white dark:ring-[#141720]"
                                style={{ backgroundColor: u.color || '#3b82f6' }}
                            >
                                {(u.email?.[0] || 'U').toUpperCase()}
                            </div>
                        ))}
                    </div>
                    <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400 pl-1">
                        {presentUsers.length} en ligne
                    </span>
                </div>
            )}

            {/* Inline Reset Play Confirmation Banner */}
            {confirmResetPlay && (
                <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-3 rounded-2xl bg-white dark:bg-[#1a1e2a] border border-amber-500/40 shadow-2xl text-xs">
                    <AlertCircle size={16} className="text-amber-500 shrink-0" />
                    <span className="text-gray-800 dark:text-gray-200 font-medium">
                        Désactiver le Lancement va réinitialiser toutes les étapes du chantier. Continuer ?
                    </span>
                    <button
                        onClick={() => setConfirmResetPlay(null)}
                        className="px-2.5 py-1 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-white/10"
                    >
                        Annuler
                    </button>
                    <button
                        onClick={() => {
                            const node = confirmResetPlay
                            setConfirmResetPlay(null)
                            executeToggleStatus(node, true)
                        }}
                        className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold"
                    >
                        Réinitialiser
                    </button>
                </div>
            )}

            {/* Toast Notification */}
            {toast && (
                <div
                    className={`absolute bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-2xl border text-xs font-semibold backdrop-blur-md ${
                        toast.type === 'error'
                            ? 'bg-red-500/95 text-white border-red-400'
                            : toast.type === 'success'
                            ? 'bg-emerald-600/95 text-white border-emerald-400'
                            : 'bg-slate-900/95 text-white border-white/15'
                    }`}
                >
                    {toast.type === 'error' ? (
                        <AlertCircle size={15} />
                    ) : toast.type === 'success' ? (
                        <CheckCircle2 size={15} />
                    ) : (
                        <Info size={15} />
                    )}
                    <span>{toast.message}</span>
                </div>
            )}

            {/* Loading Overlay */}
            {loading && (
                <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-50/80 dark:bg-[#0B0E14]/80 backdrop-blur-sm">
                    <div className="flex items-center gap-2.5 text-sm font-medium text-gray-600 dark:text-gray-300">
                        <Loader2 size={20} className="animate-spin text-blue-500" />
                        Chargement du studio de suivi...
                    </div>
                </div>
            )}

            {/* Empty State CTA */}
            {!loading && dbNodes.length === 0 && (
                <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
                    <div className="pointer-events-auto text-center p-8 rounded-3xl bg-white/95 dark:bg-[#141720]/95 border border-gray-200 dark:border-white/10 shadow-2xl max-w-md space-y-4">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-600 dark:text-blue-400">
                            <LayoutGrid size={24} />
                        </div>
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                            Votre graphe de chantier est vide
                        </h3>
                        <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                            Démarrez en 1 clic à partir d&apos;un modèle BTP prêt à l&apos;emploi ou ajoutez votre première étape (Lancement).
                        </p>
                        <div className="flex items-center justify-center gap-3 pt-1">
                            <button
                                onClick={() => setIsLoadTemplateOpen(true)}
                                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-lg shadow-blue-500/20"
                            >
                                Charger un modèle BTP
                            </button>
                            <button
                                onClick={() => setIsAddModalOpen(true)}
                                className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-white/10 hover:bg-gray-200 dark:hover:bg-white/15 text-gray-800 dark:text-white text-xs font-semibold"
                            >
                                + Créer une étape
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Collaborative Cursors */}
            <CollaborativeCursors cursors={cursors} viewport={viewport} />

            {/* React Flow Canvas */}
            <ReactFlow
                nodes={flowNodes}
                edges={rfEdges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                onNodesChange={handleNodesChange}
                onEdgesChange={handleEdgesChange}
                onConnect={handleConnect}
                onNodeDragStart={(_e, rfNode) => {
                    draggingNodeIdRef.current = rfNode.id
                    dragStartSnapshotRef.current = { nodes: dbNodes, edges: dbEdges }
                }}
                onNodeDrag={(_e, rfNode) => {
                    emitNodeDrag(rfNode.id, rfNode.position.x, rfNode.position.y)
                }}
                onNodeDragStop={async (_e, rfNode) => {
                    draggingNodeIdRef.current = null
                    emitNodeDragEnd(rfNode.id)
                    const finalX = Math.round(rfNode.position.x)
                    const finalY = Math.round(rfNode.position.y)
                    if (dragStartSnapshotRef.current) {
                        pushHistory(
                            dragStartSnapshotRef.current.nodes,
                            dragStartSnapshotRef.current.edges
                        )
                        dragStartSnapshotRef.current = null
                    }
                    setDbNodes((prev) =>
                        prev.map((n) =>
                            n.id === rfNode.id
                                ? { ...n, position_x: finalX, position_y: finalY }
                                : n
                        )
                    )
                    await supabase
                        .from('chantier_nodes')
                        .update({
                            position_x: finalX,
                            position_y: finalY,
                        })
                        .eq('id', rfNode.id)
                }}
                onMove={handleMove}
                onInit={handleInit}
                fitView
                minZoom={0.25}
                maxZoom={1.75}
                className={isDark ? 'dark' : ''}
                proOptions={{ hideAttribution: true }}
                deleteKeyCode={null}
            >
                <Background
                    variant={BackgroundVariant.Dots}
                    gap={22}
                    size={1.5}
                    color={isDark ? '#273043' : '#cbd5e1'}
                />
                <Controls
                    position="bottom-left"
                    showInteractive={false}
                    className="!bg-white dark:!bg-[#141720] !border !border-gray-200 dark:!border-white/10 !rounded-xl !shadow-lg overflow-hidden"
                />
                <MiniMap
                    position="bottom-right"
                    pannable
                    zoomable
                    nodeColor={miniMapNodeColor}
                    className="!bg-white/90 dark:!bg-[#141720]/90 !border !border-gray-200 dark:!border-white/10 !rounded-xl !shadow-lg"
                />
            </ReactFlow>

            {/* Modals */}
            <NodeSelectionModal
                isOpen={isAddModalOpen}
                onClose={() => setIsAddModalOpen(false)}
                onSelect={handleSelectNodeType}
            />

            <NewNodeQuoteModal
                isOpen={isQuoteModalOpen}
                onClose={() => setIsQuoteModalOpen(false)}
                chantierId={chantierId}
                userId={user?.id}
                onQuoteCreated={async (quoteId, quoteTitle) => {
                    await createNode('quote', quoteTitle, { devis_id: quoteId })
                    await fetchAllData(false)
                }}
            />

            <NodeDataModal
                isOpen={Boolean(dataModalNode)}
                onClose={() => setDataModalNode(null)}
                node={dataModalNode}
                devisList={devisList}
                facturesList={facturesList}
                onSave={handleSaveNodeData}
                onResetExecution={handleResetNodeExecution}
                onGenerateTestDevis={handleGenerateTestDevis}
            />

            <LogsModal
                isOpen={isLogsOpen}
                onClose={() => setIsLogsOpen(false)}
                chantierId={chantierId}
            />

            <SaveTemplateModal
                isOpen={isSaveTemplateOpen}
                onClose={() => setIsSaveTemplateOpen(false)}
                nodes={dbNodes}
                edges={dbEdges}
                onSaved={(name) => showToast('success', `Modèle "${name}" sauvegardé !`)}
            />

            <TemplateListModal
                isOpen={isLoadTemplateOpen}
                onClose={() => setIsLoadTemplateOpen(false)}
                chantierId={chantierId}
                onLoaded={async () => {
                    await fetchAllData(true)
                    emitGraphReload()
                    showToast('success', 'Modèle chargé avec succès !')
                }}
            />

            <ShareTrackingModal
                isOpen={isShareOpen}
                onClose={() => setIsShareOpen(false)}
                chantierId={chantierId}
                initialEnabled={shareEnabled}
                initialToken={shareToken}
                nodes={dbNodes}
                onShareChanged={(enabled, token) => {
                    setShareEnabled(enabled)
                    setShareToken(token)
                    showToast(
                        enabled ? 'success' : 'info',
                        enabled ? 'Portail de suivi client activé !' : 'Portail de suivi désactivé.'
                    )
                }}
            />
        </div>
    )
}

export default function SuiviGraph({ chantierId, user }: { chantierId: string; user: any }) {
    return (
        <ReactFlowProvider>
            <SuiviGraphCanvas chantierId={chantierId} user={user} />
        </ReactFlowProvider>
    )
}
