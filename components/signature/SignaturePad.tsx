'use client'

import { useRef, useState, useEffect, useCallback } from 'react'
import { Eraser, PenTool } from 'lucide-react'

type SignaturePadProps = {
    onChange: (dataUrl: string | null) => void
    disabled?: boolean
}

export default function SignaturePad({ onChange, disabled = false }: SignaturePadProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const isDrawingRef = useRef(false)
    const lastPointRef = useRef<{ x: number; y: number } | null>(null)
    const [hasInk, setHasInk] = useState(false)

    // Configure crisp HiDPI canvas resolution
    const setupCanvas = useCallback(() => {
        const canvas = canvasRef.current
        if (!canvas) return
        const rect = canvas.getBoundingClientRect()
        const dpr = Math.max(window.devicePixelRatio || 1, 2)
        const targetW = Math.round(rect.width * dpr)
        const targetH = Math.round(rect.height * dpr)

        if (canvas.width !== targetW || canvas.height !== targetH) {
            // Preserve existing drawing if resized
            const prevData = hasInk ? canvas.toDataURL('image/png') : null
            canvas.width = targetW
            canvas.height = targetH
            const ctx = canvas.getContext('2d')
            if (ctx) {
                ctx.scale(dpr, dpr)
                ctx.lineCap = 'round'
                ctx.lineJoin = 'round'
                ctx.strokeStyle = '#0f172a'
                ctx.lineWidth = 2.4
                if (prevData) {
                    const img = new Image()
                    img.onload = () => ctx.drawImage(img, 0, 0, rect.width, rect.height)
                    img.src = prevData
                }
            }
        }
    }, [hasInk])

    useEffect(() => {
        setupCanvas()
        window.addEventListener('resize', setupCanvas)
        return () => window.removeEventListener('resize', setupCanvas)
    }, [setupCanvas])

    const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current!
        const rect = canvas.getBoundingClientRect()
        return {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
        }
    }

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (disabled) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        setupCanvas()
        isDrawingRef.current = true
        const pt = getPoint(e)
        lastPointRef.current = pt

        const ctx = canvasRef.current?.getContext('2d')
        if (ctx) {
            ctx.beginPath()
            ctx.arc(pt.x, pt.y, 1.2, 0, Math.PI * 2)
            ctx.fillStyle = '#0f172a'
            ctx.fill()
        }
        if (!hasInk) setHasInk(true)
    }

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!isDrawingRef.current || disabled) return
        e.preventDefault()
        const canvas = canvasRef.current
        const ctx = canvas?.getContext('2d')
        if (!canvas || !ctx || !lastPointRef.current) return

        const pt = getPoint(e)
        ctx.beginPath()
        ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y)
        ctx.lineTo(pt.x, pt.y)
        ctx.strokeStyle = '#0f172a'
        ctx.lineWidth = 2.4
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.stroke()

        lastPointRef.current = pt
    }

    const finishStroke = () => {
        if (!isDrawingRef.current) return
        isDrawingRef.current = false
        lastPointRef.current = null
        if (canvasRef.current) {
            onChange(canvasRef.current.toDataURL('image/png'))
        }
    }

    const handleClear = () => {
        const canvas = canvasRef.current
        const ctx = canvas?.getContext('2d')
        if (canvas && ctx) {
            ctx.clearRect(0, 0, canvas.width, canvas.height)
        }
        setHasInk(false)
        onChange(null)
    }

    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <PenTool size={13} className="text-blue-600" />
                    Votre signature manuscrite
                </label>
                {hasInk && !disabled && (
                    <button
                        type="button"
                        onClick={handleClear}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-red-600 transition-colors"
                    >
                        <Eraser size={13} />
                        Effacer
                    </button>
                )}
            </div>

            <div className="relative rounded-2xl border-2 border-dashed border-slate-300 bg-white overflow-hidden shadow-inner">
                <canvas
                    ref={canvasRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={finishStroke}
                    onPointerCancel={finishStroke}
                    className={`w-full h-44 touch-none ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-crosshair'}`}
                />

                {!hasInk && (
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-400 select-none">
                        <PenTool size={22} className="mb-1.5 opacity-40" />
                        <span className="text-xs font-medium">
                            Signez ici au doigt ou à la souris
                        </span>
                    </div>
                )}

                {/* Baseline guide */}
                <div className="pointer-events-none absolute bottom-6 left-8 right-8 border-b border-slate-200" />
            </div>
        </div>
    )
}
