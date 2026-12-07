'use client'

import { motion } from 'framer-motion'
import { MousePointer2 } from 'lucide-react'
import type { CursorData } from '@/hooks/useRealtimeGraph'

type CollaborativeCursorsProps = {
    cursors: Record<string, CursorData>
    viewport: { x: number; y: number; zoom: number }
}

export default function CollaborativeCursors({
    cursors,
    viewport,
}: CollaborativeCursorsProps) {
    return (
        <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
            {Object.values(cursors).map((cursor) => {
                const screenX = cursor.x * viewport.zoom + viewport.x
                const screenY = cursor.y * viewport.zoom + viewport.y

                return (
                    <motion.div
                        key={cursor.userId}
                        initial={{ opacity: 0, scale: 0.6 }}
                        animate={{
                            x: screenX,
                            y: screenY,
                            opacity: 1,
                            scale: 1,
                        }}
                        transition={{
                            type: 'spring',
                            damping: 32,
                            stiffness: 350,
                            mass: 0.4,
                        }}
                        className="absolute top-0 left-0 flex flex-col items-start"
                    >
                        <MousePointer2
                            size={18}
                            className="-rotate-12 drop-shadow-md"
                            style={{
                                fill: cursor.color,
                                color: '#ffffff',
                            }}
                        />
                        <div
                            className="ml-3 -mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold text-white shadow-md whitespace-nowrap"
                            style={{ backgroundColor: cursor.color }}
                        >
                            {cursor.email?.split('@')[0] || 'Collaborateur'}
                        </div>
                    </motion.div>
                )
            })}
        </div>
    )
}
