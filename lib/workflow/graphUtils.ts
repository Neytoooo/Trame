import dagre from '@dagrejs/dagre'
import type { WorkflowEdge, WorkflowNode } from './types'

/**
 * Returns true if adding an edge source -> target would create a cycle in the graph.
 * Uses DFS starting from target to see if source is already reachable.
 */
export function wouldCreateCycle(
    edges: Pick<WorkflowEdge, 'source' | 'target'>[],
    source: string,
    target: string
): boolean {
    if (source === target) return true

    const adj = new Map<string, string[]>()
    for (const e of edges) {
        const list = adj.get(e.source) || []
        list.push(e.target)
        adj.set(e.source, list)
    }

    const visited = new Set<string>()
    const stack = [target]

    while (stack.length > 0) {
        const curr = stack.pop()!
        if (curr === source) return true
        if (visited.has(curr)) continue
        visited.add(curr)

        const neighbors = adj.get(curr) || []
        for (const next of neighbors) {
            if (!visited.has(next)) {
                stack.push(next)
            }
        }
    }

    return false
}

/**
 * Computes reachability from rootId and returns reachable node IDs in strict topological order
 * (Kahn's algorithm). Safely breaks out if legacy cycles already exist in DB.
 */
export function topologicalSortReachable(
    nodes: Pick<WorkflowNode, 'id'>[],
    edges: Pick<WorkflowEdge, 'source' | 'target'>[],
    rootId: string
): { orderedIds: string[]; reachableIds: Set<string>; hasCycle: boolean } {
    const validIds = new Set(nodes.map((n) => n.id))
    const outgoing = new Map<string, string[]>()

    for (const e of edges) {
        if (!validIds.has(e.source) || !validIds.has(e.target)) continue
        const list = outgoing.get(e.source) || []
        list.push(e.target)
        outgoing.set(e.source, list)
    }

    // 1. BFS reachability from rootId
    const reachableIds = new Set<string>()
    if (validIds.has(rootId)) {
        const queue = [rootId]
        reachableIds.add(rootId)
        while (queue.length > 0) {
            const curr = queue.shift()!
            for (const next of outgoing.get(curr) || []) {
                if (!reachableIds.has(next)) {
                    reachableIds.add(next)
                    queue.push(next)
                }
            }
        }
    }

    // 2. Kahn's topological sort restricted to reachable subgraph
    const inDegree = new Map<string, number>()
    for (const id of reachableIds) inDegree.set(id, 0)

    for (const e of edges) {
        if (reachableIds.has(e.source) && reachableIds.has(e.target)) {
            inDegree.set(e.target, (inDegree.get(e.target) || 0) + 1)
        }
    }

    const ready: string[] = []
    // Prioritize rootId first
    if (reachableIds.has(rootId) && (inDegree.get(rootId) || 0) === 0) {
        ready.push(rootId)
    }
    for (const [id, deg] of inDegree.entries()) {
        if (deg === 0 && id !== rootId) {
            ready.push(id)
        }
    }

    const orderedIds: string[] = []
    const visited = new Set<string>()

    while (ready.length > 0) {
        const curr = ready.shift()!
        if (visited.has(curr)) continue
        visited.add(curr)
        orderedIds.push(curr)

        for (const next of outgoing.get(curr) || []) {
            if (!reachableIds.has(next)) continue
            const nextDeg = (inDegree.get(next) || 1) - 1
            inDegree.set(next, nextDeg)
            if (nextDeg === 0 && !visited.has(next)) {
                ready.push(next)
            }
        }
    }

    const hasCycle = orderedIds.length < reachableIds.size
    if (hasCycle) {
        // Append any remaining cyclic nodes deterministically so the engine never crashes
        for (const id of reachableIds) {
            if (!visited.has(id)) orderedIds.push(id)
        }
    }

    return { orderedIds, reachableIds, hasCycle }
}

/**
 * Determines which branch ('true' | 'false' | null) an edge belongs to when leaving a condition node.
 */
export function getEdgeBranch(
    edge: Pick<WorkflowEdge, 'source' | 'target' | 'source_handle'>,
    sourceNode?: Pick<WorkflowNode, 'action_type' | 'data'>
): 'true' | 'false' | null {
    if (!sourceNode || sourceNode.action_type !== 'condition') return null
    if (edge.source_handle === 'true' || edge.source_handle === 'false') {
        return edge.source_handle
    }
    const mapped = sourceNode.data?.branches?.[edge.target]
    if (mapped === 'true' || mapped === 'false') return mapped
    return 'true' // Default fallback for legacy untagged outgoing edges
}

/**
 * Computes clean non-overlapping coordinates for nodes using Dagre.
 */
export function computeAutoLayout(
    nodes: WorkflowNode[],
    edges: WorkflowEdge[],
    direction: 'LR' | 'TB' = 'LR'
): Record<string, { x: number; y: number }> {
    const g = new dagre.graphlib.Graph()
    g.setDefaultEdgeLabel(() => ({}))

    const NODE_WIDTH = 260
    const NODE_HEIGHT = 112

    g.setGraph({
        rankdir: direction,
        nodesep: direction === 'LR' ? 60 : 80,
        ranksep: direction === 'LR' ? 110 : 95,
        marginx: 60,
        marginy: 60,
    })

    for (const node of nodes) {
        g.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT })
    }

    for (const edge of edges) {
        if (g.hasNode(edge.source) && g.hasNode(edge.target)) {
            g.setEdge(edge.source, edge.target)
        }
    }

    dagre.layout(g)

    const positions: Record<string, { x: number; y: number }> = {}
    for (const node of nodes) {
        const pos = g.node(node.id)
        if (pos) {
            positions[node.id] = {
                x: Math.round(pos.x - NODE_WIDTH / 2),
                y: Math.round(pos.y - NODE_HEIGHT / 2),
            }
        }
    }

    return positions
}
