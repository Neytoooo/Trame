import { useEffect, useState, useRef, useCallback, useMemo } from 'react'
import { createClient } from '@/utils/supabase/client'

const CURSOR_COLORS = [
    '#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6', '#EC4899', '#06B6D4',
]

export type CursorData = {
    x: number
    y: number
    userId: string
    email: string
    color: string
    lastUpdate: number
}

export const useRealtimeGraph = (
    chantierId: string,
    user: any,
    onGraphReloadRequested?: () => void
) => {
    const supabase = useMemo(() => createClient(), [])
    const [cursors, setCursors] = useState<Record<string, CursorData>>({})
    const [presenceState, setPresenceState] = useState<Record<string, any[]>>({})
    const [remoteNodePositions, setRemoteNodePositions] = useState<
        Record<string, { x: number; y: number }>
    >({})

    const myColor = useRef(
        CURSOR_COLORS[Math.floor(Math.random() * CURSOR_COLORS.length)]
    ).current
    const channelRef = useRef<any>(null)
    const reloadCallbackRef = useRef(onGraphReloadRequested)
    reloadCallbackRef.current = onGraphReloadRequested

    const lastCursorSentRef = useRef(0)
    const lastDragSentRef = useRef(0)

    const clearRemoteNodePosition = useCallback((nodeId: string) => {
        setRemoteNodePositions((prev) => {
            if (!(nodeId in prev)) return prev
            const next = { ...prev }
            delete next[nodeId]
            return next
        })
    }, [])

    useEffect(() => {
        if (!user?.id || !chantierId) return

        const channel = supabase.channel(`tracking_${chantierId}`, {
            config: {
                presence: {
                    key: user.id,
                },
            },
        })
        channelRef.current = channel

        channel
            .on('presence', { event: 'sync' }, () => {
                setPresenceState(channel.presenceState())
            })
            .on('presence', { event: 'leave' }, ({ key }) => {
                if (!key) return
                setCursors((prev) => {
                    if (!(key in prev)) return prev
                    const next = { ...prev }
                    delete next[key]
                    return next
                })
            })
            .on('broadcast', { event: 'cursor-move' }, ({ payload }) => {
                if (!payload || payload.userId === user.id) return
                setCursors((prev) => ({
                    ...prev,
                    [payload.userId]: {
                        ...payload,
                        lastUpdate: Date.now(),
                    },
                }))
            })
            .on('broadcast', { event: 'node-drag' }, ({ payload }) => {
                if (!payload || payload.userId === user.id) return
                const { nodeId, x, y } = payload
                setRemoteNodePositions((prev) => ({
                    ...prev,
                    [nodeId]: { x, y },
                }))
            })
            .on('broadcast', { event: 'node-drag-end' }, ({ payload }) => {
                if (!payload || payload.userId === user.id) return
                clearRemoteNodePosition(payload.nodeId)
            })
            .on('broadcast', { event: 'graph-reload' }, ({ payload }) => {
                if (payload?.userId === user.id) return
                setRemoteNodePositions({})
                reloadCallbackRef.current?.()
            })
            .subscribe(async (status) => {
                if (status === 'SUBSCRIBED') {
                    await channel.track({
                        online_at: new Date().toISOString(),
                        email: user.email,
                        color: myColor,
                    })
                }
            })

        // Prune stale cursors every 5 seconds
        const pruneTimer = setInterval(() => {
            const cutoff = Date.now() - 12_000
            setCursors((prev) => {
                let changed = false
                const next: Record<string, CursorData> = {}
                for (const [uid, c] of Object.entries(prev)) {
                    if (c.lastUpdate >= cutoff) {
                        next[uid] = c
                    } else {
                        changed = true
                    }
                }
                return changed ? next : prev
            })
        }, 5_000)

        return () => {
            clearInterval(pruneTimer)
            supabase.removeChannel(channel)
            channelRef.current = null
        }
    }, [chantierId, user?.id, user?.email, supabase, myColor, clearRemoteNodePosition])

    const emitCursorMove = useCallback(
        (x: number, y: number) => {
            if (!channelRef.current || !user?.id) return
            const now = Date.now()
            if (now - lastCursorSentRef.current < 35) return
            lastCursorSentRef.current = now
            channelRef.current.send({
                type: 'broadcast',
                event: 'cursor-move',
                payload: {
                    x,
                    y,
                    userId: user.id,
                    email: user.email,
                    color: myColor,
                },
            })
        },
        [user?.id, user?.email, myColor]
    )

    const emitNodeDrag = useCallback(
        (nodeId: string, x: number, y: number) => {
            if (!channelRef.current || !user?.id) return
            const now = Date.now()
            if (now - lastDragSentRef.current < 24) return
            lastDragSentRef.current = now
            channelRef.current.send({
                type: 'broadcast',
                event: 'node-drag',
                payload: {
                    nodeId,
                    x,
                    y,
                    userId: user.id,
                },
            })
        },
        [user?.id]
    )

    const emitNodeDragEnd = useCallback(
        (nodeId: string) => {
            if (!channelRef.current || !user?.id) return
            channelRef.current.send({
                type: 'broadcast',
                event: 'node-drag-end',
                payload: {
                    nodeId,
                    userId: user.id,
                },
            })
        },
        [user?.id]
    )

    const emitGraphReload = useCallback(() => {
        if (!channelRef.current || !user?.id) return
        channelRef.current.send({
            type: 'broadcast',
            event: 'graph-reload',
            payload: { userId: user.id },
        })
    }, [user?.id])

    const presentUsers = useMemo(
        () => Object.values(presenceState).flat() as any[],
        [presenceState]
    )

    return {
        cursors,
        remoteNodePositions,
        presentUsers,
        emitCursorMove,
        emitNodeDrag,
        emitNodeDragEnd,
        emitGraphReload,
        clearRemoteNodePosition,
    }
}
