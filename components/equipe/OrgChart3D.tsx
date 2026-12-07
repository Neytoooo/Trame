'use client'

import React, { useState, useMemo, useRef } from 'react'
import { motion } from 'framer-motion'
import {
    RotateCcw,
    ZoomIn,
    ZoomOut,
    Box,
    Square,
    Compass,
    HardHat,
    TrendingUp,
    Building2,
    Briefcase,
    ChevronRight,
    Move,
    Users,
} from 'lucide-react'
import type { TeamMember } from '@/lib/teamData'

interface OrgChart3DProps {
    members: TeamMember[]
    onSelectMember: (member: TeamMember) => void
}

type CameraPreset = 'iso' | 'front' | 'top'

type DepartmentGroup = {
    id: string
    label: string
    subtitle: string
    accent: string
    members: TeamMember[]
}

const ACCENT_STYLES: Record<
    TeamMember['accentColor'],
    {
        topBar: string
        avatar: string
        ring: string
        glow: string
        sideEdge: string
        pill: string
    }
> = {
    indigo: {
        topBar: 'from-indigo-500 to-blue-500',
        avatar: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
        ring: 'hover:border-indigo-400/80 dark:hover:border-indigo-400/70',
        glow: 'rgba(99, 102, 241, 0.28)',
        sideEdge: 'bg-indigo-600/30 dark:bg-indigo-500/30',
        pill: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border-indigo-500/20',
    },
    emerald: {
        topBar: 'from-emerald-500 to-teal-500',
        avatar: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
        ring: 'hover:border-emerald-400/80 dark:hover:border-emerald-400/70',
        glow: 'rgba(16, 185, 129, 0.25)',
        sideEdge: 'bg-emerald-600/30 dark:bg-emerald-500/30',
        pill: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
    },
    amber: {
        topBar: 'from-amber-500 to-orange-500',
        avatar: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
        ring: 'hover:border-amber-400/80 dark:hover:border-amber-400/70',
        glow: 'rgba(245, 158, 11, 0.25)',
        sideEdge: 'bg-amber-600/30 dark:bg-amber-500/30',
        pill: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20',
    },
    sky: {
        topBar: 'from-sky-500 to-cyan-500',
        avatar: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
        ring: 'hover:border-sky-400/80 dark:hover:border-sky-400/70',
        glow: 'rgba(14, 165, 233, 0.25)',
        sideEdge: 'bg-sky-600/30 dark:bg-sky-500/30',
        pill: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20',
    },
    rose: {
        topBar: 'from-rose-500 to-pink-500',
        avatar: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
        ring: 'hover:border-rose-400/80 dark:hover:border-rose-400/70',
        glow: 'rgba(244, 63, 94, 0.25)',
        sideEdge: 'bg-rose-600/30 dark:bg-rose-500/30',
        pill: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20',
    },
    violet: {
        topBar: 'from-violet-500 to-purple-500',
        avatar: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30',
        ring: 'hover:border-violet-400/80 dark:hover:border-violet-400/70',
        glow: 'rgba(139, 92, 246, 0.25)',
        sideEdge: 'bg-violet-600/30 dark:bg-violet-500/30',
        pill: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/20',
    },
}

const STATUS_DOT: Record<TeamMember['statut'], string> = {
    Actif: 'bg-emerald-500',
    'En chantier': 'bg-amber-500',
    'En déplacement': 'bg-sky-500',
    Congés: 'bg-slate-400',
}

function fmtEur(val: number) {
    return new Intl.NumberFormat('fr-FR', {
        style: 'currency',
        currency: 'EUR',
        maximumFractionDigits: 0,
    }).format(val || 0)
}

function classifyDepartment(role: string): 'direction' | 'affaires' | 'travaux' {
    const r = (role || '').toLowerCase()
    if (
        r.includes('directeur') ||
        r.includes('direction') ||
        r.includes('gérant') ||
        r.includes('gerant') ||
        r.includes('pdg') ||
        r.includes('fondateur')
    ) {
        return 'direction'
    }
    if (
        r.includes('affaires') ||
        r.includes('commercial') ||
        r.includes('métreur') ||
        r.includes('metreur') ||
        r.includes('étude') ||
        r.includes('etude')
    ) {
        return 'affaires'
    }
    return 'travaux'
}

function OrgCard3D({
    member,
    isRoot = false,
    isDimmed = false,
    isHovered = false,
    onHover,
    onClick,
}: {
    member: TeamMember
    isRoot?: boolean
    isDimmed?: boolean
    isHovered?: boolean
    onHover: (id: string | null) => void
    onClick: () => void
}) {
    const style = ACCENT_STYLES[member.accentColor] || ACCENT_STYLES.indigo

    return (
        <div
            onMouseEnter={() => onHover(member.id)}
            onMouseLeave={() => onHover(null)}
            onClick={(e) => {
                e.stopPropagation()
                onClick()
            }}
            style={{
                transformStyle: 'preserve-3d',
                transform: isHovered
                    ? 'translateZ(28px) scale(1.03)'
                    : isRoot
                    ? 'translateZ(14px)'
                    : 'translateZ(6px)',
                transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
            }}
            className={`relative cursor-pointer select-none ${
                isRoot ? 'w-[288px]' : 'w-[244px]'
            } ${isDimmed ? 'opacity-40' : 'opacity-100'}`}
        >
            {/* Floating soft 3D ground shadow */}
            <div
                style={{
                    transform: 'translateZ(-22px) translateY(14px)',
                    background: isHovered ? style.glow : 'rgba(15, 23, 42, 0.22)',
                    filter: 'blur(18px)',
                }}
                className="pointer-events-none absolute inset-2 rounded-2xl transition-all duration-300"
            />

            {/* Extruded 3D bottom thickness plate */}
            <div
                style={{
                    transform: 'translateZ(-6px) translateY(5px)',
                }}
                className={`pointer-events-none absolute inset-0 rounded-2xl border border-slate-300/60 dark:border-white/10 ${style.sideEdge}`}
            />

            {/* Main 3D Card Surface */}
            <div
                className={`relative rounded-2xl bg-white/95 dark:bg-[#141D2E]/95 border border-slate-200/90 dark:border-slate-700/80 ${style.ring} shadow-xl overflow-hidden transition-colors`}
            >
                {/* Top Metallic Accent Bar */}
                <div className={`h-1.5 w-full bg-gradient-to-r ${style.topBar}`} />

                {/* Subtle top specular reflection */}
                <div className="pointer-events-none absolute inset-x-0 top-1.5 h-16 bg-gradient-to-b from-white/50 dark:from-white/[0.06] to-transparent" />

                <div className="relative p-4 space-y-3">
                    {/* Identity Row */}
                    <div className="flex items-start gap-3">
                        <div className="relative shrink-0">
                            <div
                                className={`flex ${
                                    isRoot ? 'h-12 w-12 text-sm' : 'h-10 w-10 text-xs'
                                } items-center justify-center rounded-xl font-bold border shadow-xs ${style.avatar}`}
                            >
                                {member.initials}
                            </div>
                            <span
                                title={member.statut}
                                className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white dark:ring-[#141D2E] ${
                                    STATUS_DOT[member.statut] || 'bg-emerald-500'
                                }`}
                            />
                        </div>

                        <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                    {member.prenom} {member.nom}
                                </h3>
                                {isRoot && (
                                    <span className="shrink-0 px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25">
                                        Direction
                                    </span>
                                )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug mt-0.5">
                                {member.role}
                            </p>
                        </div>
                    </div>

                    {/* Compact Executive KPI Strip */}
                    <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800/90">
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 px-2.5 py-1.5 border border-slate-100 dark:border-slate-800">
                            <span className="text-[9px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                                <TrendingUp size={10} className="text-emerald-500" />
                                CA Encaissé
                            </span>
                            <span className="text-xs font-extrabold text-slate-900 dark:text-white font-mono">
                                {fmtEur(member.caEncaisse)}
                            </span>
                        </div>
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 px-2.5 py-1.5 border border-slate-100 dark:border-slate-800">
                            <span className="text-[9px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                                <HardHat size={10} className="text-indigo-500" />
                                Portefeuille
                            </span>
                            <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                                {member.nbChantiers} ch.{' '}
                                <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                    · {member.tauxConversion}%
                                </span>
                            </span>
                        </div>
                    </div>

                    {/* Footer Micro CTA */}
                    <div className="flex items-center justify-between text-[10px] text-slate-400 pt-0.5">
                        <span className="truncate">{member.statut}</span>
                        <span className="inline-flex items-center gap-0.5 font-semibold text-indigo-600 dark:text-indigo-400">
                            Détails
                            <ChevronRight size={12} />
                        </span>
                    </div>
                </div>
            </div>
        </div>
    )
}

export default function OrgChart3D({ members, onSelectMember }: OrgChart3DProps) {
    // Interactive 3D camera angles & zoom
    const [rotX, setRotX] = useState(18)
    const [rotY, setRotY] = useState(-10)
    const [zoom, setZoom] = useState(0.95)
    const [pan, setPan] = useState({ x: 0, y: 0 })
    const [preset, setPreset] = useState<CameraPreset>('iso')
    const [hoveredId, setHoveredId] = useState<string | null>(null)
    const [activeDeptFilter, setActiveDeptFilter] = useState<string | null>(null)

    const isDraggingRef = useRef(false)
    const dragModeRef = useRef<'rotate' | 'pan'>('rotate')
    const lastPointerRef = useRef({ x: 0, y: 0 })

    // Build clean 3-tier hierarchy dynamically from team members
    const { leader, departments } = useMemo(() => {
        if (members.length === 0) {
            return { leader: null as TeamMember | null, departments: [] as DepartmentGroup[] }
        }

        const dirMember =
            members.find((m) => classifyDepartment(m.role) === 'direction') || members[0]
        const others = members.filter((m) => m.id !== dirMember.id)

        const affaires = others.filter((m) => classifyDepartment(m.role) === 'affaires')
        const travaux = others.filter((m) => classifyDepartment(m.role) !== 'affaires')

        const groups: DepartmentGroup[] = []
        if (affaires.length > 0) {
            groups.push({
                id: 'affaires',
                label: "Pôle Affaires & Études",
                subtitle: 'Chiffrage, devis & relation client',
                accent: 'from-emerald-500 to-sky-500',
                members: affaires,
            })
        }
        if (travaux.length > 0) {
            groups.push({
                id: 'travaux',
                label: 'Pôle Travaux & Conduite',
                subtitle: 'Exécution terrain, gros & second œuvre',
                accent: 'from-amber-500 to-rose-500',
                members: travaux,
            })
        }

        return { leader: dirMember, departments: groups }
    }, [members])

    const applyPreset = (next: CameraPreset) => {
        setPreset(next)
        setPan({ x: 0, y: 0 })
        if (next === 'iso') {
            setRotX(18)
            setRotY(-10)
            setZoom(0.95)
        } else if (next === 'front') {
            setRotX(0)
            setRotY(0)
            setZoom(0.98)
        } else {
            setRotX(36)
            setRotY(0)
            setZoom(0.88)
        }
    }

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        // Ignore clicks on buttons/cards
        if ((e.target as HTMLElement).closest('button')) return
        isDraggingRef.current = true
        dragModeRef.current = e.shiftKey || e.button === 1 ? 'pan' : 'rotate'
        lastPointerRef.current = { x: e.clientX, y: e.clientY }
        e.currentTarget.setPointerCapture(e.pointerId)
    }

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!isDraggingRef.current) return
        const dx = e.clientX - lastPointerRef.current.x
        const dy = e.clientY - lastPointerRef.current.y
        lastPointerRef.current = { x: e.clientX, y: e.clientY }

        if (dragModeRef.current === 'pan') {
            setPan((prev) => ({
                x: Math.max(-280, Math.min(280, prev.x + dx)),
                y: Math.max(-180, Math.min(180, prev.y + dy)),
            }))
        } else {
            setRotY((prev) => Math.max(-38, Math.min(38, prev + dx * 0.22)))
            setRotX((prev) => Math.max(-8, Math.min(48, prev - dy * 0.22)))
        }
    }

    const handlePointerUp = () => {
        isDraggingRef.current = false
    }

    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
        if (!e.ctrlKey && Math.abs(e.deltaY) < 4) return
        e.preventDefault()
        setZoom((prev) => Math.max(0.6, Math.min(1.35, Number((prev - e.deltaY * 0.0008).toFixed(2)))))
    }

    if (!leader) {
        return (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-12 text-center text-sm text-slate-500">
                Aucun collaborateur à afficher dans l&apos;organigramme.
            </div>
        )
    }

    return (
        <div className="space-y-3">
            {/* Top Bar: Camera Controls + Department Focus Pills */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                    <button
                        onClick={() => setActiveDeptFilter(null)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                            activeDeptFilter === null
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                : 'bg-white dark:bg-[#131B2A] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                        }`}
                    >
                        Toute l&apos;organisation ({members.length})
                    </button>
                    {departments.map((dept) => (
                        <button
                            key={dept.id}
                            onClick={() =>
                                setActiveDeptFilter((prev) => (prev === dept.id ? null : dept.id))
                            }
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                                activeDeptFilter === dept.id
                                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                    : 'bg-white dark:bg-[#131B2A] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                            }`}
                        >
                            {dept.label} ({dept.members.length})
                        </button>
                    ))}
                </div>

                {/* 3D Camera Presets & Zoom */}
                <div className="flex items-center gap-1.5 bg-white dark:bg-[#131B2A] border border-slate-200/90 dark:border-slate-800 rounded-xl p-1 shadow-xs">
                    <button
                        onClick={() => applyPreset('iso')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                            preset === 'iso'
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                        title="Perspective 3D isométrique"
                    >
                        <Box size={13} />
                        3D Iso
                    </button>
                    <button
                        onClick={() => applyPreset('front')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                            preset === 'front'
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                        title="Vue de face (2D)"
                    >
                        <Square size={13} />
                        Face
                    </button>
                    <button
                        onClick={() => applyPreset('top')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                            preset === 'top'
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                        title="Vue plongeante architecturale"
                    >
                        <Compass size={13} />
                        Plongée
                    </button>

                    <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

                    <button
                        onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(2))))}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Dézoomer"
                    >
                        <ZoomOut size={14} />
                    </button>
                    <span className="text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300 w-10 text-center">
                        {Math.round(zoom * 100)}%
                    </span>
                    <button
                        onClick={() => setZoom((z) => Math.min(1.35, Number((z + 0.1).toFixed(2))))}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Zoomer"
                    >
                        <ZoomIn size={14} />
                    </button>
                    <button
                        onClick={() => applyPreset('iso')}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Recentrer la caméra"
                    >
                        <RotateCcw size={14} />
                    </button>
                </div>
            </div>

            {/* Interactive 3D Viewport Stage */}
            <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onWheel={handleWheel}
                style={{ perspective: '1500px' }}
                className="relative min-h-[590px] w-full rounded-[24px] border border-slate-200/90 dark:border-slate-800 bg-gradient-to-b from-slate-100/90 via-white to-indigo-50/40 dark:from-[#0A0F1C] dark:via-[#0E1525] dark:to-[#111B30] overflow-hidden shadow-inner cursor-grab active:cursor-grabbing flex items-center justify-center py-10 px-6"
            >
                {/* Ambient Architectural Glow */}
                <div className="pointer-events-none absolute top-1/4 left-1/2 -translate-x-1/2 h-72 w-[520px] rounded-full bg-indigo-500/10 dark:bg-indigo-500/15 blur-[90px]" />

                {/* Helper hint badge */}
                <div className="pointer-events-none absolute bottom-4 left-4 z-20 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/85 dark:bg-[#131B2A]/85 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400 shadow-xs">
                    <Move size={12} className="text-indigo-500" />
                    <span>Glisser pour pivoter en 3D · Shift + glisser pour déplacer · Cliquer sur une carte pour ouvrir la fiche</span>
                </div>

                {/* Live angle telemetry pill */}
                <div className="pointer-events-none absolute top-4 right-4 z-20 hidden sm:inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/80 dark:bg-[#131B2A]/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    <span>X {Math.round(rotX)}°</span>
                    <span className="opacity-40">|</span>
                    <span>Y {Math.round(rotY)}°</span>
                </div>

                {/* 3D Transformed World Container */}
                <motion.div
                    animate={{
                        rotateX: rotX,
                        rotateY: rotY,
                        scale: zoom,
                        x: pan.x,
                        y: pan.y,
                    }}
                    transition={{
                        type: 'spring',
                        stiffness: 180,
                        damping: 26,
                        mass: 0.6,
                    }}
                    style={{ transformStyle: 'preserve-3d' }}
                    className="relative flex flex-col items-center"
                >
                    {/* 3D Architectural Grid Floor Plane */}
                    <div
                        style={{
                            transform: 'translateZ(-42px) scale(1.18)',
                            backgroundImage:
                                'radial-gradient(circle, rgba(99,102,241,0.22) 1.2px, transparent 1.2px)',
                            backgroundSize: '28px 28px',
                        }}
                        className="pointer-events-none absolute -inset-12 rounded-[36px] border border-indigo-500/15 dark:border-indigo-400/15 bg-gradient-to-br from-indigo-500/[0.03] to-sky-500/[0.03]"
                    />

                    {/* LEVEL 1: DIRECTION (ROOT) */}
                    <div style={{ transformStyle: 'preserve-3d' }} className="relative z-10 flex flex-col items-center">
                        <OrgCard3D
                            member={leader}
                            isRoot
                            isHovered={hoveredId === leader.id}
                            isDimmed={false}
                            onHover={setHoveredId}
                            onClick={() => onSelectMember(leader)}
                        />

                        {/* Vertical trunk connector down to departments */}
                        {departments.length > 0 && (
                            <div className="relative flex flex-col items-center">
                                <div className="w-0.5 h-10 bg-gradient-to-b from-indigo-500 to-indigo-400/60" />
                                <div className="h-2.5 w-2.5 rounded-full bg-indigo-500 ring-4 ring-indigo-500/20" />
                            </div>
                        )}
                    </div>

                    {/* LEVEL 2: DEPARTMENTS HORIZONTAL BRIDGE + BRANCHES */}
                    {departments.length > 0 && (
                        <div style={{ transformStyle: 'preserve-3d' }} className="relative w-full">
                            {/* Horizontal connecting bar across department pillars */}
                            {departments.length > 1 && (
                                <div className="mx-auto w-[68%] h-0.5 bg-gradient-to-r from-emerald-500/60 via-indigo-500/80 to-amber-500/60 -mt-1.5" />
                            )}

                            <div
                                style={{ transformStyle: 'preserve-3d' }}
                                className="flex flex-col lg:flex-row items-start justify-center gap-10 lg:gap-12 pt-0"
                            >
                                {departments.map((dept) => {
                                    const deptDimmed =
                                        activeDeptFilter !== null && activeDeptFilter !== dept.id
                                    const deptCa = dept.members.reduce(
                                        (sum, m) => sum + (m.caEncaisse || 0),
                                        0
                                    )

                                    return (
                                        <div
                                            key={dept.id}
                                            style={{ transformStyle: 'preserve-3d' }}
                                            className={`flex flex-col items-center transition-opacity duration-300 ${
                                                deptDimmed ? 'opacity-35' : 'opacity-100'
                                            }`}
                                        >
                                            {/* Drop line into department header */}
                                            <div className="w-0.5 h-7 bg-gradient-to-b from-indigo-400/70 to-slate-300 dark:to-slate-600" />

                                            {/* 3D Department Node Pill */}
                                            <div
                                                style={{ transform: 'translateZ(10px)' }}
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    setActiveDeptFilter((prev) =>
                                                        prev === dept.id ? null : dept.id
                                                    )
                                                }}
                                                className="cursor-pointer flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-white/95 dark:bg-[#162033]/95 border border-slate-200 dark:border-slate-700/80 shadow-md hover:border-indigo-400 transition-colors"
                                            >
                                                <div
                                                    className={`flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br ${dept.accent} text-white shadow-sm`}
                                                >
                                                    {dept.id === 'affaires' ? (
                                                        <Briefcase size={15} />
                                                    ) : (
                                                        <Building2 size={15} />
                                                    )}
                                                </div>
                                                <div>
                                                    <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                                        {dept.label}
                                                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 inline-flex items-center gap-1">
                                                            <Users size={10} />
                                                            {dept.members.length}
                                                        </span>
                                                    </div>
                                                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                                        {dept.subtitle} ·{' '}
                                                        <strong className="text-slate-700 dark:text-slate-200 font-mono">
                                                            {fmtEur(deptCa)}
                                                        </strong>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Connector down to team cards */}
                                            <div className="w-0.5 h-7 bg-slate-300 dark:bg-slate-700" />
                                            {dept.members.length > 1 && (
                                                <div className="w-[72%] h-0.5 bg-slate-300 dark:bg-slate-700" />
                                            )}

                                            {/* LEVEL 3: TEAM MEMBERS CARDS */}
                                            <div
                                                style={{ transformStyle: 'preserve-3d' }}
                                                className="flex flex-wrap justify-center gap-6"
                                            >
                                                {dept.members.map((member) => (
                                                    <div
                                                        key={member.id}
                                                        style={{ transformStyle: 'preserve-3d' }}
                                                        className="flex flex-col items-center"
                                                    >
                                                        <div className="w-0.5 h-5 bg-slate-300 dark:bg-slate-700" />
                                                        <OrgCard3D
                                                            member={member}
                                                            isHovered={hoveredId === member.id}
                                                            isDimmed={
                                                                deptDimmed ||
                                                                (hoveredId !== null &&
                                                                    hoveredId !== member.id &&
                                                                    hoveredId !== leader.id)
                                                            }
                                                            onHover={setHoveredId}
                                                            onClick={() => onSelectMember(member)}
                                                        />
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    )}
                </motion.div>
            </div>
        </div>
    )
}
