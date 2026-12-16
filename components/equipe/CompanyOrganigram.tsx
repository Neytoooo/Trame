'use client'

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react'
import {
    ZoomIn,
    ZoomOut,
    Maximize2,
    RotateCcw,
    HardHat,
    ChevronDown,
    ChevronUp,
    ArrowUpRight,
    Users,
    Building2,
} from 'lucide-react'
import type { TeamMember, CompanyTotals } from '@/lib/teamData'

interface CompanyOrganigramProps {
    members: TeamMember[]
    companyTotals: CompanyTotals
    onSelectMemberDetails?: (member: TeamMember) => void
}

type DepartmentKey =
    | 'direction'
    | 'travaux'
    | 'affaires'
    | 'etudes'
    | 'finance'

interface DepartmentMeta {
    key: DepartmentKey
    label: string
    dotClass: string
    pillClass: string
}

const DEPARTMENTS: Record<DepartmentKey, DepartmentMeta> = {
    direction: {
        key: 'direction',
        label: 'Direction',
        dotClass: 'bg-indigo-500',
        pillClass:
            'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20',
    },
    travaux: {
        key: 'travaux',
        label: 'Travaux & Chantiers',
        dotClass: 'bg-emerald-500',
        pillClass:
            'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20',
    },
    affaires: {
        key: 'affaires',
        label: 'Affaires & Commerce',
        dotClass: 'bg-sky-500',
        pillClass:
            'bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/20',
    },
    etudes: {
        key: 'etudes',
        label: 'Études & Métré',
        dotClass: 'bg-violet-500',
        pillClass:
            'bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-500/10 dark:text-violet-300 dark:border-violet-500/20',
    },
    finance: {
        key: 'finance',
        label: 'Finance & Admin',
        dotClass: 'bg-rose-500',
        pillClass:
            'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/20',
    },
}

const AVATAR_STYLES: Record<TeamMember['accentColor'], string> = {
    indigo:
        'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/25',
    emerald:
        'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/25',
    amber:
        'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/25',
    sky:
        'bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/25',
    rose:
        'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/25',
    violet:
        'bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/25',
}

const STATUS_DOT: Record<TeamMember['statut'], string> = {
    Actif: 'bg-emerald-500',
    'En chantier': 'bg-amber-500',
    'En déplacement': 'bg-sky-500',
    Congés: 'bg-slate-400',
}

// Layout geometry constants (px)
const NODE_W = 264
const NODE_H = 136
const H_GAP = 28
const V_GAP = 68
const MIN_ZOOM = 0.35
const MAX_ZOOM = 1.65

interface TreeNode {
    id: string
    member: TeamMember
    department: DepartmentKey
    parentId: string | null
    depth: number
    children: TreeNode[]
    totalDescendants: number
}

interface PositionedNode {
    node: TreeNode
    x: number
    y: number
}

interface TreeEdge {
    id: string
    parentId: string
    childId: string
    x1: number
    y1: number
    x2: number
    y2: number
    path: string
}

function classifyDepartment(role: string): DepartmentKey {
    const r = (role || '').toLowerCase()
    if (r.includes('compta') || r.includes('finance') || r.includes('trésor')) {
        return 'finance'
    }
    if (
        r.includes('direct') ||
        r.includes('admin') ||
        r.includes('gérant') ||
        r.includes('gerant') ||
        r.includes('pdg') ||
        r.includes('fondateur')
    ) {
        return 'direction'
    }
    if (
        r.includes('metreur') ||
        r.includes('métreur') ||
        r.includes('chiffreur') ||
        r.includes('étude') ||
        r.includes('etude')
    ) {
        return 'etudes'
    }
    if (
        r.includes('affaires') ||
        r.includes('charge') ||
        r.includes('chargé') ||
        r.includes('commercial')
    ) {
        return 'affaires'
    }
    return 'travaux'
}

function formatCurrency(val: number): string {
    return new Intl.NumberFormat('fr-FR', {
        style: 'currency',
        currency: 'EUR',
        maximumFractionDigits: 0,
    }).format(val || 0)
}

function clamp(v: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, v))
}

function buildHierarchy(members: TeamMember[]): TreeNode | null {
    if (!members || members.length === 0) return null

    const rootCandidate =
        members.find(
            (m) => !m.manager_id && classifyDepartment(m.role) === 'direction'
        ) ||
        members.find((m) => !m.manager_id) ||
        members.find((m) => classifyDepartment(m.role) === 'direction') ||
        members[0]

    const memberIds = new Set(members.map((m) => m.id))
    const childrenMap = new Map<string, TeamMember[]>()
    members.forEach((m) => childrenMap.set(m.id, []))

    members.forEach((m) => {
        if (m.id === rootCandidate.id) return
        const validManagerId =
            m.manager_id && m.manager_id !== m.id && memberIds.has(m.manager_id)
                ? m.manager_id
                : rootCandidate.id
        childrenMap.get(validManagerId)!.push(m)
    })

    const visited = new Set<string>()

    const buildNode = (
        member: TeamMember,
        parentId: string | null,
        depth: number
    ): TreeNode => {
        visited.add(member.id)
        const rawChildren = childrenMap.get(member.id) || []
        const children: TreeNode[] = []

        for (const child of rawChildren) {
            if (!visited.has(child.id)) {
                children.push(buildNode(child, member.id, depth + 1))
            }
        }

        const totalDescendants = children.reduce(
            (sum, c) => sum + 1 + c.totalDescendants,
            0
        )

        return {
            id: member.id,
            member,
            department: classifyDepartment(member.role),
            parentId,
            depth,
            children,
            totalDescendants,
        }
    }

    const root = buildNode(rootCandidate, null, 0)

    // Attach any remaining members from disconnected cycles directly to root
    members.forEach((m) => {
        if (!visited.has(m.id)) {
            const attached = buildNode(m, root.id, 1)
            root.children.push(attached)
            root.totalDescendants += 1 + attached.totalDescendants
        }
    })

    return root
}

function layoutTree(
    root: TreeNode | null,
    collapsedIds: Set<string>
): {
    nodes: PositionedNode[]
    edges: TreeEdge[]
    width: number
    height: number
} {
    if (!root) {
        return { nodes: [], edges: [], width: 0, height: 0 }
    }

    const subtreeWidths = new Map<string, number>()

    const measure = (node: TreeNode): number => {
        const visibleChildren = collapsedIds.has(node.id) ? [] : node.children
        if (visibleChildren.length === 0) {
            subtreeWidths.set(node.id, NODE_W)
            return NODE_W
        }
        const childrenTotal =
            visibleChildren.reduce((sum, c) => sum + measure(c), 0) +
            H_GAP * (visibleChildren.length - 1)
        const w = Math.max(NODE_W, childrenTotal)
        subtreeWidths.set(node.id, w)
        return w
    }

    const totalWidth = measure(root)
    const nodes: PositionedNode[] = []
    const edges: TreeEdge[] = []
    let maxDepth = 0

    const place = (node: TreeNode, leftX: number, depth: number) => {
        maxDepth = Math.max(maxDepth, depth)
        const w = subtreeWidths.get(node.id) || NODE_W
        const x = leftX + (w - NODE_W) / 2
        const y = depth * (NODE_H + V_GAP)

        nodes.push({ node, x, y })

        const visibleChildren = collapsedIds.has(node.id) ? [] : node.children
        if (visibleChildren.length === 0) return

        const childrenBlockWidth =
            visibleChildren.reduce(
                (sum, c) => sum + (subtreeWidths.get(c.id) || NODE_W),
                0
            ) +
            H_GAP * (visibleChildren.length - 1)

        let cursorX = leftX + (w - childrenBlockWidth) / 2

        for (const child of visibleChildren) {
            const childW = subtreeWidths.get(child.id) || NODE_W
            const childX = cursorX + (childW - NODE_W) / 2
            const childY = (depth + 1) * (NODE_H + V_GAP)

            const x1 = x + NODE_W / 2
            const y1 = y + NODE_H
            const x2 = childX + NODE_W / 2
            const y2 = childY
            const dy = y2 - y1
            const path = `M ${x1} ${y1} C ${x1} ${y1 + dy * 0.55}, ${x2} ${y2 - dy * 0.55}, ${x2} ${y2}`

            edges.push({
                id: `${node.id}->${child.id}`,
                parentId: node.id,
                childId: child.id,
                x1,
                y1,
                x2,
                y2,
                path,
            })

            place(child, cursorX, depth + 1)
            cursorX += childW + H_GAP
        }
    }

    place(root, 0, 0)

    const totalHeight = (maxDepth + 1) * NODE_H + maxDepth * V_GAP

    return {
        nodes,
        edges,
        width: totalWidth,
        height: totalHeight,
    }
}

export default function CompanyOrganigram({
    members,
    onSelectMemberDetails,
}: CompanyOrganigramProps) {
    const viewportRef = useRef<HTMLDivElement>(null)

    const [zoom, setZoom] = useState(1)
    const [pan, setPan] = useState({ x: 0, y: 0 })
    const [isPanning, setIsPanning] = useState(false)
    const [isCameraAnimating, setIsCameraAnimating] = useState(false)
    const [hoveredId, setHoveredId] = useState<string | null>(null)
    const [activeDept, setActiveDept] = useState<DepartmentKey | null>(null)
    const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set())

    // Mutable refs for lag-free pointer & wheel gestures
    const zoomRef = useRef(zoom)
    const panRef = useRef(pan)
    zoomRef.current = zoom
    panRef.current = pan

    const dragStateRef = useRef<{
        active: boolean
        pointerId: number | null
        startX: number
        startY: number
        originPanX: number
        originPanY: number
        moved: boolean
    }>({
        active: false,
        pointerId: null,
        startX: 0,
        startY: 0,
        originPanX: 0,
        originPanY: 0,
        moved: false,
    })

    const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const hasFittedRef = useRef(false)

    const triggerCameraTransition = useCallback(() => {
        setIsCameraAnimating(true)
        if (animTimerRef.current) clearTimeout(animTimerRef.current)
        animTimerRef.current = setTimeout(() => {
            setIsCameraAnimating(false)
        }, 240)
    }, [])

    useEffect(() => {
        return () => {
            if (animTimerRef.current) clearTimeout(animTimerRef.current)
        }
    }, [])

    // Build hierarchy and deterministic layout
    const treeRoot = useMemo(() => buildHierarchy(members), [members])
    const { nodes, edges, width: treeWidth, height: treeHeight } = useMemo(
        () => layoutTree(treeRoot, collapsedIds),
        [treeRoot, collapsedIds]
    )

    // Map nodeId -> TreeNode for fast lineage lookup
    const nodeById = useMemo(() => {
        const map = new Map<string, TreeNode>()
        nodes.forEach(({ node }) => map.set(node.id, node))
        return map
    }, [nodes])

    // Active departments present in the organization
    const presentDepartments = useMemo(() => {
        const counts = new Map<DepartmentKey, number>()
        members.forEach((m) => {
            const d = classifyDepartment(m.role)
            counts.set(d, (counts.get(d) || 0) + 1)
        })
        const order: DepartmentKey[] = [
            'direction',
            'travaux',
            'affaires',
            'etudes',
            'finance',
        ]
        return order
            .filter((k) => (counts.get(k) || 0) > 0)
            .map((k) => ({ ...DEPARTMENTS[k], count: counts.get(k)! }))
    }, [members])

    // Compute highlighted lineage (ancestors + direct children) for hovered node
    const highlightedSet = useMemo(() => {
        if (!hoveredId) return null
        const nodeIds = new Set<string>()
        const edgeIds = new Set<string>()

        const current = nodeById.get(hoveredId)
        if (!current) return null

        nodeIds.add(current.id)

        // Walk up to root
        let cursor: TreeNode | undefined = current
        while (cursor?.parentId) {
            edgeIds.add(`${cursor.parentId}->${cursor.id}`)
            nodeIds.add(cursor.parentId)
            cursor = nodeById.get(cursor.parentId)
        }

        // Direct children
        current.children.forEach((child) => {
            if (nodeById.has(child.id)) {
                nodeIds.add(child.id)
                edgeIds.add(`${current.id}->${child.id}`)
            }
        })

        return { nodeIds, edgeIds }
    }, [hoveredId, nodeById])

    // Fit the full tree neatly into the viewport
    const fitToScreen = useCallback(
        (animate = true) => {
            const vp = viewportRef.current
            if (!vp || treeWidth === 0 || treeHeight === 0) return

            const rect = vp.getBoundingClientRect()
            if (rect.width === 0 || rect.height === 0) return

            const padX = 48
            const padTop = 52
            const padBottom = 72
            const availW = Math.max(120, rect.width - padX * 2)
            const availH = Math.max(120, rect.height - padTop - padBottom)

            const nextZoom = clamp(
                Math.min(availW / treeWidth, availH / treeHeight, 1),
                MIN_ZOOM,
                1
            )
            const nextX = (rect.width - treeWidth * nextZoom) / 2
            const nextY =
                padTop + Math.max(0, (availH - treeHeight * nextZoom) / 2)

            if (animate) triggerCameraTransition()
            setZoom(Number(nextZoom.toFixed(3)))
            setPan({ x: Math.round(nextX), y: Math.round(nextY) })
        },
        [treeWidth, treeHeight, triggerCameraTransition]
    )

    // Auto-fit on mount and when container resizes before user has manually panned
    useEffect(() => {
        const vp = viewportRef.current
        if (!vp) return

        const observer = new ResizeObserver(() => {
            if (!hasFittedRef.current) {
                hasFittedRef.current = true
                fitToScreen(false)
            }
        })
        observer.observe(vp)

        // Fallback initial fit
        const raf = requestAnimationFrame(() => {
            if (!hasFittedRef.current) {
                hasFittedRef.current = true
                fitToScreen(false)
            }
        })

        return () => {
            observer.disconnect()
            cancelAnimationFrame(raf)
        }
    }, [fitToScreen])

    // Re-fit smoothly when member count changes
    useEffect(() => {
        if (hasFittedRef.current) {
            fitToScreen(true)
        }
    }, [members.length, fitToScreen])

    // Smooth wheel zoom centered on cursor position
    useEffect(() => {
        const vp = viewportRef.current
        if (!vp) return

        const handleWheel = (e: WheelEvent) => {
            e.preventDefault()

            const rect = vp.getBoundingClientRect()
            const cursorX = e.clientX - rect.left
            const cursorY = e.clientY - rect.top

            const oldZoom = zoomRef.current
            const oldPan = panRef.current

            // Smooth exponential scaling works well for both mouse wheels and trackpads
            const delta = clamp(e.deltaY, -120, 120)
            const factor = Math.exp(-delta * 0.0022)
            const nextZoom = clamp(oldZoom * factor, MIN_ZOOM, MAX_ZOOM)

            if (Math.abs(nextZoom - oldZoom) < 0.0005) return

            const worldX = (cursorX - oldPan.x) / oldZoom
            const worldY = (cursorY - oldPan.y) / oldZoom

            setIsCameraAnimating(false)
            setZoom(nextZoom)
            setPan({
                x: cursorX - worldX * nextZoom,
                y: cursorY - worldY * nextZoom,
            })
        }

        vp.addEventListener('wheel', handleWheel, { passive: false })
        return () => vp.removeEventListener('wheel', handleWheel)
    }, [])

    // Zoom by button around viewport center
    const zoomByStep = useCallback(
        (direction: 1 | -1) => {
            const vp = viewportRef.current
            if (!vp) return

            const rect = vp.getBoundingClientRect()
            const cx = rect.width / 2
            const cy = rect.height / 2

            const oldZoom = zoomRef.current
            const oldPan = panRef.current
            const nextZoom = clamp(
                Math.round((oldZoom + direction * 0.15) * 100) / 100,
                MIN_ZOOM,
                MAX_ZOOM
            )

            const worldX = (cx - oldPan.x) / oldZoom
            const worldY = (cy - oldPan.y) / oldZoom

            triggerCameraTransition()
            setZoom(nextZoom)
            setPan({
                x: cx - worldX * nextZoom,
                y: cy - worldY * nextZoom,
            })
        },
        [triggerCameraTransition]
    )

    const resetZoom100 = useCallback(() => {
        const vp = viewportRef.current
        if (!vp) return
        const rect = vp.getBoundingClientRect()
        const nextX = (rect.width - treeWidth) / 2
        const nextY = Math.max(48, (rect.height - treeHeight) / 2)

        triggerCameraTransition()
        setZoom(1)
        setPan({ x: Math.round(nextX), y: Math.round(nextY) })
    }, [treeWidth, treeHeight, triggerCameraTransition])

    // Pointer drag / pan handlers (captures pointer only after drag threshold so card clicks work reliably)
    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.button !== 0 && e.button !== 1) return
        if ((e.target as HTMLElement).closest('button')) return

        dragStateRef.current = {
            active: true,
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            originPanX: panRef.current.x,
            originPanY: panRef.current.y,
            moved: false,
        }
        setIsCameraAnimating(false)
    }

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!dragStateRef.current.active) return
        const dx = e.clientX - dragStateRef.current.startX
        const dy = e.clientY - dragStateRef.current.startY

        if (!dragStateRef.current.moved && Math.hypot(dx, dy) > 4) {
            dragStateRef.current.moved = true
            setIsPanning(true)
            if (
                dragStateRef.current.pointerId !== null &&
                !e.currentTarget.hasPointerCapture(dragStateRef.current.pointerId)
            ) {
                try {
                    e.currentTarget.setPointerCapture(dragStateRef.current.pointerId)
                } catch {
                    // ignore if pointer is no longer active
                }
            }
        }

        if (dragStateRef.current.moved) {
            setPan({
                x: dragStateRef.current.originPanX + dx,
                y: dragStateRef.current.originPanY + dy,
            })
        }
    }

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!dragStateRef.current.active) return
        const wasMoved = dragStateRef.current.moved
        dragStateRef.current.active = false
        dragStateRef.current.pointerId = null
        setIsPanning(false)
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId)
        }
        if (wasMoved) {
            // Clear moved flag right after any synthetic click tick
            setTimeout(() => {
                dragStateRef.current.moved = false
            }, 0)
        }
    }

    const toggleCollapse = (nodeId: string, e: React.MouseEvent) => {
        e.stopPropagation()
        setCollapsedIds((prev) => {
            const next = new Set(prev)
            if (next.has(nodeId)) {
                next.delete(nodeId)
            } else {
                next.add(nodeId)
            }
            return next
        })
    }

    if (!treeRoot) {
        return (
            <div className="flex-1 flex flex-col items-center justify-center rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-12 text-center">
                <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mb-3">
                    <Building2 size={20} />
                </div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Aucun collaborateur dans l&apos;organigramme
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Ajoutez des membres à votre équipe pour visualiser la structure hiérarchique.
                </p>
            </div>
        )
    }

    return (
        <div className="relative flex-1 flex flex-col min-h-0 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0D1320] overflow-hidden shadow-xs">
            {/* Top Minimal Toolbar */}
            <div className="shrink-0 px-4 py-2.5 bg-white/90 dark:bg-[#131B2A]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 z-20">
                <div className="flex items-center gap-2 flex-wrap">
                    <button
                        onClick={() => setActiveDept(null)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                            activeDept === null
                                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-2xs'
                                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                        }`}
                    >
                        <Users size={12} />
                        <span>Tous</span>
                        <span
                            className={`text-[10px] font-mono ${
                                activeDept === null
                                    ? 'text-slate-300 dark:text-slate-600'
                                    : 'text-slate-400 dark:text-slate-500'
                            }`}
                        >
                            {members.length}
                        </span>
                    </button>

                    {presentDepartments.map((dept) => {
                        const isActive = activeDept === dept.key
                        return (
                            <button
                                key={dept.key}
                                onClick={() =>
                                    setActiveDept((prev) =>
                                        prev === dept.key ? null : dept.key
                                    )
                                }
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                                    isActive
                                        ? dept.pillClass
                                        : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                                }`}
                            >
                                <span
                                    className={`w-1.5 h-1.5 rounded-full ${dept.dotClass}`}
                                />
                                <span>{dept.label}</span>
                                <span className="text-[10px] font-mono opacity-60">
                                    {dept.count}
                                </span>
                            </button>
                        )
                    })}
                </div>

                <div className="hidden md:flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                    <span>Cliquez sur une carte pour ouvrir la fiche collaborateur</span>
                </div>
            </div>

            {/* Interactive Pan & Zoom Canvas */}
            <div
                ref={viewportRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`relative flex-1 min-h-0 overflow-hidden select-none touch-none ${
                    isPanning ? 'cursor-grabbing' : 'cursor-grab'
                }`}
            >
                {/* Subtle Dot Grid Pattern (Light & Dark) */}
                <div
                    className="pointer-events-none absolute inset-0 opacity-100 dark:opacity-0"
                    style={{
                        backgroundImage:
                            'radial-gradient(circle, rgba(15, 23, 42, 0.11) 1px, transparent 1px)',
                        backgroundSize: `${Math.max(16, 24 * zoom)}px ${Math.max(16, 24 * zoom)}px`,
                        backgroundPosition: `${pan.x}px ${pan.y}px`,
                    }}
                />
                <div
                    className="pointer-events-none absolute inset-0 opacity-0 dark:opacity-100"
                    style={{
                        backgroundImage:
                            'radial-gradient(circle, rgba(148, 163, 184, 0.14) 1px, transparent 1px)',
                        backgroundSize: `${Math.max(16, 24 * zoom)}px ${Math.max(16, 24 * zoom)}px`,
                        backgroundPosition: `${pan.x}px ${pan.y}px`,
                    }}
                />

                {/* Transformed World Layer */}
                <div
                    style={{
                        width: treeWidth,
                        height: treeHeight,
                        transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                        transformOrigin: '0 0',
                        transition: isCameraAnimating
                            ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)'
                            : 'none',
                    }}
                    className="relative will-change-transform"
                >
                    {/* Crisp SVG Bézier Connectors */}
                    <svg
                        width={treeWidth}
                        height={treeHeight}
                        viewBox={`0 0 ${treeWidth} ${treeHeight}`}
                        className="absolute inset-0 overflow-visible pointer-events-none"
                    >
                        {edges.map((edge) => {
                            const isEdgeHighlighted =
                                highlightedSet?.edgeIds.has(edge.id) ?? false
                            const isEdgeDimmed =
                                highlightedSet !== null && !isEdgeHighlighted

                            return (
                                <g key={edge.id}>
                                    <path
                                        d={edge.path}
                                        fill="none"
                                        strokeWidth={isEdgeHighlighted ? 2 : 1.5}
                                        strokeLinecap="round"
                                        className={`transition-all duration-200 ${
                                            isEdgeHighlighted
                                                ? 'stroke-indigo-500 dark:stroke-indigo-400'
                                                : isEdgeDimmed
                                                ? 'stroke-slate-200 dark:stroke-slate-800/80'
                                                : 'stroke-slate-300 dark:stroke-slate-700'
                                        }`}
                                    />
                                    {/* Subtle anchor points at curve ends */}
                                    <circle
                                        cx={edge.x2}
                                        cy={edge.y2}
                                        r={isEdgeHighlighted ? 3 : 2.25}
                                        className={`transition-all duration-200 ${
                                            isEdgeHighlighted
                                                ? 'fill-indigo-500 dark:fill-indigo-400'
                                                : isEdgeDimmed
                                                ? 'fill-slate-200 dark:fill-slate-800'
                                                : 'fill-slate-300 dark:fill-slate-700'
                                        }`}
                                    />
                                </g>
                            )
                        })}
                    </svg>

                    {/* Collaborator Cards */}
                    {nodes.map(({ node, x, y }) => {
                        const { member, department, depth, children } = node
                        const deptMeta = DEPARTMENTS[department]
                        const isRoot = depth === 0
                        const isCollapsed = collapsedIds.has(node.id)
                        const hasChildren = children.length > 0

                        const isHovered = hoveredId === node.id
                        const isInLineage =
                            highlightedSet?.nodeIds.has(node.id) ?? false
                        const matchesDept =
                            activeDept === null || activeDept === department

                        const isDimmed =
                            !matchesDept ||
                            (highlightedSet !== null && !isInLineage)

                        return (
                            <div
                                key={node.id}
                                style={{
                                    left: x,
                                    top: y,
                                    width: NODE_W,
                                    height: NODE_H,
                                }}
                                onMouseEnter={() => setHoveredId(node.id)}
                                onMouseLeave={() => setHoveredId(null)}
                                onClick={() => {
                                    if (dragStateRef.current.moved) return
                                    onSelectMemberDetails?.(member)
                                }}
                                className={`group absolute rounded-xl bg-white dark:bg-[#131B2A] border transition-all duration-200 flex flex-col justify-between cursor-pointer ${
                                    isHovered
                                        ? 'border-indigo-400 dark:border-indigo-500/80 shadow-md -translate-y-0.5 z-20'
                                        : isInLineage
                                        ? 'border-indigo-300/80 dark:border-indigo-500/40 shadow-sm z-10'
                                        : 'border-slate-200/90 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_rgba(15,23,42,0.03)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.3)] hover:border-slate-300 dark:hover:border-slate-700'
                                } ${isDimmed ? 'opacity-40' : 'opacity-100'}`}
                            >
                                {/* Subtle top hairline accent for Direction root */}
                                {isRoot && (
                                    <div className="absolute inset-x-3 top-0 h-[2px] rounded-b-full bg-indigo-500 dark:bg-indigo-400" />
                                )}

                                {/* Main Body */}
                                <div className="p-3.5 pb-2.5 flex flex-col gap-2.5">
                                    {/* Identity Row */}
                                    <div className="flex items-start gap-2.5">
                                        <div className="relative shrink-0">
                                            <div
                                                className={`w-9 h-9 rounded-[10px] border flex items-center justify-center text-xs font-semibold tracking-tight ${
                                                    AVATAR_STYLES[
                                                        member.accentColor
                                                    ] || AVATAR_STYLES.indigo
                                                }`}
                                            >
                                                {member.initials}
                                            </div>
                                            <span
                                                title={member.statut}
                                                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-[#131B2A] ${
                                                    STATUS_DOT[member.statut] ||
                                                    'bg-emerald-500'
                                                }`}
                                            />
                                        </div>

                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center justify-between gap-1">
                                                <h3 className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate leading-tight group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                                                    {member.prenom} {member.nom}
                                                </h3>
                                                <ArrowUpRight
                                                    size={13}
                                                    className="shrink-0 text-slate-300 dark:text-slate-600 group-hover:text-indigo-500 dark:group-hover:text-indigo-400 transition-colors"
                                                />
                                            </div>
                                            <p
                                                title={member.role}
                                                className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 leading-snug"
                                            >
                                                {member.role}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Department & Status Row */}
                                    <div className="flex items-center justify-between gap-2">
                                        <span
                                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-medium border truncate max-w-[165px] ${deptMeta.pillClass}`}
                                        >
                                            <span
                                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${deptMeta.dotClass}`}
                                            />
                                            <span className="truncate">
                                                {deptMeta.label}
                                            </span>
                                        </span>

                                        <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500 truncate">
                                            {member.statut}
                                        </span>
                                    </div>
                                </div>

                                {/* Compact KPI Footer */}
                                <div className="px-3.5 py-2 rounded-b-xl bg-slate-50/75 dark:bg-white/[0.02] border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px]">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="text-slate-400 dark:text-slate-500 text-[10px]">
                                            CA
                                        </span>
                                        <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums truncate">
                                            {formatCurrency(member.caEncaisse)}
                                        </span>
                                    </div>

                                    <div className="h-3 w-px bg-slate-200 dark:bg-slate-800 mx-2 shrink-0" />

                                    <div className="flex items-center gap-1 text-slate-600 dark:text-slate-300 shrink-0">
                                        <HardHat
                                            size={11}
                                            className="text-slate-400 dark:text-slate-500"
                                        />
                                        <span className="font-semibold tabular-nums">
                                            {member.nbChantiers}
                                        </span>
                                        <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                            ch.
                                        </span>
                                    </div>
                                </div>

                                {/* Subtle Branch Collapse / Expand Handle */}
                                {hasChildren && (
                                    <button
                                        type="button"
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onClick={(e) => toggleCollapse(node.id, e)}
                                        title={
                                            isCollapsed
                                                ? `Afficher les ${node.totalDescendants} collaborateurs`
                                                : 'Replier cette branche'
                                        }
                                        className={`absolute -bottom-3 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-0.5 px-1.5 h-5 rounded-full text-[10px] font-semibold border shadow-xs transition-colors cursor-pointer ${
                                            isCollapsed
                                                ? 'bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-500'
                                                : 'bg-white dark:bg-[#162032] text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-400'
                                        }`}
                                    >
                                        <span>{children.length}</span>
                                        {isCollapsed ? (
                                            <ChevronDown size={10} />
                                        ) : (
                                            <ChevronUp size={10} />
                                        )}
                                    </button>
                                )}
                            </div>
                        )
                    })}
                </div>

                {/* Floating Bottom-Left Navigation Hint */}
                <div className="pointer-events-none absolute bottom-3.5 left-3.5 z-20 hidden sm:inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white/85 dark:bg-[#131B2A]/85 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 shadow-2xs">
                    <span>Glisser pour déplacer</span>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <span>Molette pour zoomer</span>
                </div>

                {/* Floating Bottom-Right Zoom & Fit Controls */}
                <div className="absolute bottom-3.5 right-3.5 z-20 flex items-center gap-1 p-1 rounded-xl bg-white/95 dark:bg-[#131B2A]/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-800 shadow-sm">
                    <button
                        type="button"
                        onClick={() => zoomByStep(-1)}
                        disabled={zoom <= MIN_ZOOM}
                        title="Dézoomer"
                        className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition-colors cursor-pointer"
                    >
                        <ZoomOut size={14} />
                    </button>

                    <button
                        type="button"
                        onClick={resetZoom100}
                        title="Zoom 100%"
                        className="px-1.5 py-1 rounded-md text-[11px] font-mono font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 tabular-nums min-w-[44px] text-center transition-colors cursor-pointer"
                    >
                        {Math.round(zoom * 100)}%
                    </button>

                    <button
                        type="button"
                        onClick={() => zoomByStep(1)}
                        disabled={zoom >= MAX_ZOOM}
                        title="Zoomer"
                        className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition-colors cursor-pointer"
                    >
                        <ZoomIn size={14} />
                    </button>

                    <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

                    <button
                        type="button"
                        onClick={() => fitToScreen(true)}
                        title="Adapter à l'écran"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                        <Maximize2 size={13} />
                        <span className="hidden sm:inline">Adapter</span>
                    </button>

                    {collapsedIds.size > 0 && (
                        <>
                            <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />
                            <button
                                type="button"
                                onClick={() => {
                                    setCollapsedIds(new Set())
                                }}
                                title="Tout déplier"
                                className="p-1.5 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition-colors cursor-pointer"
                            >
                                <RotateCcw size={13} />
                            </button>
                        </>
                    )}
                </div>
            </div>
        </div>
    )
}
