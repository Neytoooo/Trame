'use client'

import { memo } from 'react'
import {
    BaseEdge,
    EdgeLabelRenderer,
    getBezierPath,
    type EdgeProps,
} from '@xyflow/react'
import { X } from 'lucide-react'

export type WorkflowEdgeData = {
    branch?: 'true' | 'false' | null
    isActive?: boolean
    isCompleted?: boolean
    isSkipped?: boolean
    onDeleteEdge?: (edgeId: string) => void
}

function WorkflowEdgeComponent({
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    selected,
    data,
    markerEnd,
}: EdgeProps) {
    const edgeData = (data || {}) as WorkflowEdgeData
    const [edgePath, labelX, labelY] = getBezierPath({
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
    })

    const strokeColor = selected
        ? '#3b82f6'
        : edgeData.isSkipped
        ? '#94a3b8'
        : edgeData.branch === 'true'
        ? '#10b981'
        : edgeData.branch === 'false'
        ? '#f43f5e'
        : edgeData.isCompleted
        ? '#22c55e'
        : edgeData.isActive
        ? '#3b82f6'
        : '#64748b'

    return (
        <>
            <BaseEdge
                id={id}
                path={edgePath}
                markerEnd={markerEnd}
                style={{
                    stroke: strokeColor,
                    strokeWidth: selected ? 3 : edgeData.isActive || edgeData.isCompleted ? 2.5 : 2,
                    strokeDasharray: edgeData.isSkipped
                        ? '6 6'
                        : edgeData.isActive
                        ? '6 4'
                        : undefined,
                    opacity: edgeData.isSkipped ? 0.45 : 0.9,
                }}
            />

            <EdgeLabelRenderer>
                <div
                    style={{
                        position: 'absolute',
                        transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
                        pointerEvents: 'all',
                    }}
                    className="nodrag nopan group flex items-center gap-1"
                >
                    {edgeData.branch && (
                        <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold shadow-sm border ${
                                edgeData.branch === 'true'
                                    ? 'bg-emerald-500/90 text-white border-emerald-400'
                                    : 'bg-rose-500/90 text-white border-rose-400'
                            } ${edgeData.isSkipped ? 'opacity-40' : ''}`}
                        >
                            {edgeData.branch === 'true' ? 'Oui' : 'Non'}
                        </span>
                    )}

                    {edgeData.onDeleteEdge && (
                        <button
                            onClick={(e) => {
                                e.stopPropagation()
                                edgeData.onDeleteEdge?.(id)
                            }}
                            title="Supprimer ce lien"
                            className={`flex h-5 w-5 items-center justify-center rounded-full bg-white dark:bg-slate-800 border border-gray-300 dark:border-white/20 text-gray-500 hover:bg-red-500 hover:text-white hover:border-red-500 shadow transition-all ${
                                selected ? 'opacity-100 scale-100' : 'opacity-0 group-hover:opacity-100 scale-90 hover:scale-105'
                            }`}
                        >
                            <X size={11} />
                        </button>
                    )}
                </div>
            </EdgeLabelRenderer>
        </>
    )
}

export default memo(WorkflowEdgeComponent)
