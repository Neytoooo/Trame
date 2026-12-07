import { createClient } from '@/utils/supabase/server'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import {
    CheckCircle2,
    Clock,
    Circle,
    MapPin,
    Phone,
    Mail,
    HardHat,
    ShieldAlert,
    Calendar,
} from 'lucide-react'
import { getActionMeta } from '@/lib/workflow/types'

export const dynamic = 'force-dynamic'

type PublicTrackingPayload = {
    chantier: {
        id: string
        name: string
        status: string
        address?: string | null
        date_debut?: string | null
        client_name?: string | null
    }
    company: {
        name: string
        logo_url?: string | null
        phone?: string | null
        email?: string | null
    }
    nodes: {
        id: string
        label: string
        action_type: string
        status: string
        position_x: number
        position_y: number
        client_visible: boolean
        branch_skipped: boolean
    }[]
}

async function fetchTrackingData(
    chantierId: string,
    token: string
): Promise<PublicTrackingPayload | null> {
    if (!chantierId || !token) return null

    const supabase = await createClient()

    // 1. Primary path: SECURITY DEFINER RPC (safe for anonymous clients once migration applied)
    const { data: rpcData, error: rpcError } = await supabase.rpc(
        'get_public_chantier_tracking',
        {
            p_chantier_id: chantierId,
            p_token: token,
        }
    )
    if (!rpcError && rpcData) {
        return rpcData as PublicTrackingPayload
    }

    // 2. Fallback path: authenticated owner preview OR service role read (strictly token-gated)
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    const reader = serviceKey
        ? createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey)
        : supabase

    const { data: chantier } = await reader
        .from('chantiers')
        .select('id, name, status, address_line1, date_debut, created_by, share_enabled, share_token, clients(name)')
        .eq('id', chantierId)
        .maybeSingle()

    if (!chantier) return null

    const { data: nodes } = await reader
        .from('chantier_nodes')
        .select('id, label, action_type, status, position_x, position_y, data')
        .eq('chantier_id', chantierId)
        .order('position_x', { ascending: true })

    const playNode = (nodes || []).find((n: any) => n.action_type === 'play')
    const enabled = Boolean(
        (chantier as any).share_enabled ?? playNode?.data?.client_share_enabled ?? false
    )
    const storedToken =
        (chantier as any).share_token || playNode?.data?.client_share_token || null

    if (!enabled || !storedToken || storedToken !== token) {
        return null
    }

    const { data: company } = await reader
        .from('company_settings')
        .select('name, logo_url, phone, email')
        .eq('user_id', chantier.created_by)
        .maybeSingle()

    const clientName = Array.isArray(chantier.clients)
        ? (chantier.clients[0] as any)?.name
        : (chantier.clients as any)?.name

    return {
        chantier: {
            id: chantier.id,
            name: chantier.name,
            status: chantier.status,
            address: chantier.address_line1,
            date_debut: chantier.date_debut,
            client_name: clientName,
        },
        company: {
            name: company?.name || 'Trame',
            logo_url: company?.logo_url || null,
            phone: company?.phone || null,
            email: company?.email || null,
        },
        nodes: (nodes || []).map((n: any) => {
            const meta = getActionMeta(n.action_type)
            return {
                id: n.id,
                label: n.label,
                action_type: n.action_type,
                status: n.status,
                position_x: n.position_x,
                position_y: n.position_y,
                client_visible:
                    typeof n.data?.client_visible === 'boolean'
                        ? n.data.client_visible
                        : meta.defaultClientVisible,
                branch_skipped: Boolean(n.data?.branch_skipped),
            }
        }),
    }
}

export default async function PublicClientTrackingPage({
    params,
    searchParams,
}: {
    params: Promise<{ chantierId: string }>
    searchParams: Promise<{ token?: string }>
}) {
    const { chantierId } = await params
    const { token } = await searchParams

    const payload = token ? await fetchTrackingData(chantierId, token) : null

    if (!payload) {
        return (
            <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
                <div className="max-w-md w-full rounded-3xl bg-slate-900 border border-white/10 p-8 text-center space-y-4 shadow-2xl">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
                        <ShieldAlert size={28} />
                    </div>
                    <h1 className="text-xl font-bold">Lien de suivi invalide ou expir├®</h1>
                    <p className="text-sm text-slate-400 leading-relaxed">
                        Ce portail de suivi chantier n&apos;est pas activ├® ou le lien a ├®t├® r├®g├®n├®r├® par votre artisan.
                        Contactez votre interlocuteur pour obtenir un lien ├á jour.
                    </p>
                </div>
            </div>
        )
    }

    const milestones = payload.nodes.filter(
        (n) => n.client_visible && !n.branch_skipped && n.action_type !== 'play'
    )
    const doneCount = milestones.filter((m) => m.status === 'done').length
    const progress =
        milestones.length > 0 ? Math.round((doneCount / milestones.length) * 100) : 0

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 text-slate-900 dark:text-slate-100 py-10 px-4 sm:px-6">
            <div className="max-w-2xl mx-auto space-y-6">
                {/* Brand & Chantier Header Card */}
                <div className="rounded-3xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-white/10 shadow-xl overflow-hidden">
                    <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 p-6 sm:p-8 text-white">
                        <div className="flex items-center justify-between gap-4 mb-6">
                            <div className="flex items-center gap-3">
                                {payload.company.logo_url ? (
                                    <img
                                        src={payload.company.logo_url}
                                        alt={payload.company.name}
                                        className="h-10 w-10 rounded-xl bg-white object-contain p-1"
                                    />
                                ) : (
                                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
                                        <HardHat size={20} />
                                    </div>
                                )}
                                <div>
                                    <p className="text-[11px] uppercase tracking-widest text-blue-300 font-semibold">
                                        Suivi de chantier en direct
                                    </p>
                                    <p className="text-sm font-bold">{payload.company.name}</p>
                                </div>
                            </div>
                            <span className="px-3 py-1 rounded-full text-xs font-bold bg-white/10 border border-white/15">
                                {progress}% termin├®
                            </span>
                        </div>

                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                            {payload.chantier.name}
                        </h1>
                        {payload.chantier.client_name && (
                            <p className="text-sm text-slate-300 mt-1">
                                Pour {payload.chantier.client_name}
                            </p>
                        )}

                        <div className="flex flex-wrap gap-4 mt-4 text-xs text-slate-300">
                            {payload.chantier.address && (
                                <span className="inline-flex items-center gap-1.5">
                                    <MapPin size={13} className="text-blue-400" />
                                    {payload.chantier.address}
                                </span>
                            )}
                            {payload.chantier.date_debut && (
                                <span className="inline-flex items-center gap-1.5">
                                    <Calendar size={13} className="text-blue-400" />
                                    D├®but : {new Date(payload.chantier.date_debut).toLocaleDateString('fr-FR')}
                                </span>
                            )}
                        </div>

                        {/* Progress Bar */}
                        <div className="mt-6">
                            <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
                                <div
                                    className="h-full rounded-full bg-gradient-to-r from-blue-400 to-emerald-400 transition-all duration-700"
                                    style={{ width: `${progress}%` }}
                                />
                            </div>
                            <div className="flex justify-between text-[11px] text-slate-300 mt-2">
                                <span>
                                    {doneCount} ├®tape{doneCount > 1 ? 's' : ''} termin├®e{doneCount > 1 ? 's' : ''} sur {milestones.length}
                                </span>
                                <span>Mis ├á jour en temps r├®el</span>
                            </div>
                        </div>
                    </div>

                    {/* Timeline */}
                    <div className="p-6 sm:p-8">
                        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-6">
                            ├ëtapes de votre projet
                        </h2>

                        {milestones.length === 0 ? (
                            <p className="text-sm text-slate-500 text-center py-8">
                                Les ├®tapes de suivi seront publi├®es prochainement.
                            </p>
                        ) : (
                            <ol className="relative border-l-2 border-slate-200 dark:border-slate-800 ml-3 space-y-6">
                                {milestones.map((step, idx) => {
                                    const isDone = step.status === 'done'
                                    const isWaiting = step.status === 'waiting'
                                    const isCurrent =
                                        !isDone &&
                                        (isWaiting ||
                                            idx === 0 ||
                                            milestones[idx - 1]?.status === 'done')

                                    return (
                                        <li key={step.id} className="ml-7 relative">
                                            <span
                                                className={`absolute -left-[39px] top-0.5 flex h-7 w-7 items-center justify-center rounded-full ring-4 ring-white dark:ring-slate-900 ${
                                                    isDone
                                                        ? 'bg-emerald-500 text-white'
                                                        : isCurrent
                                                        ? 'bg-blue-600 text-white'
                                                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400'
                                                }`}
                                            >
                                                {isDone ? (
                                                    <CheckCircle2 size={15} />
                                                ) : isCurrent ? (
                                                    <Clock size={14} />
                                                ) : (
                                                    <Circle size={12} />
                                                )}
                                            </span>

                                            <div
                                                className={`rounded-2xl border p-4 transition-all ${
                                                    isDone
                                                        ? 'bg-emerald-50/50 dark:bg-emerald-500/5 border-emerald-200/70 dark:border-emerald-500/20'
                                                        : isCurrent
                                                        ? 'bg-blue-50/60 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30 shadow-sm'
                                                        : 'bg-slate-50/50 dark:bg-white/[0.02] border-slate-200/70 dark:border-white/5 opacity-75'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <h3 className="font-semibold text-sm sm:text-base text-slate-900 dark:text-white">
                                                        {step.label}
                                                    </h3>
                                                    <span
                                                        className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                                            isDone
                                                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                                                : isCurrent
                                                                ? 'bg-blue-500/15 text-blue-700 dark:text-blue-400'
                                                                : 'bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-slate-400'
                                                        }`}
                                                    >
                                                        {isDone
                                                            ? 'Termin├®'
                                                            : isCurrent
                                                            ? 'En cours'
                                                            : '├Ç venir'}
                                                    </span>
                                                </div>
                                            </div>
                                        </li>
                                    )
                                })}
                            </ol>
                        )}
                    </div>

                    {/* Footer Contact */}
                    {(payload.company.phone || payload.company.email) && (
                        <div className="px-6 sm:px-8 py-4 bg-slate-50 dark:bg-white/[0.03] border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                            <span>Une question sur votre chantier ?</span>
                            <div className="flex items-center gap-4">
                                {payload.company.phone && (
                                    <a
                                        href={`tel:${payload.company.phone}`}
                                        className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:text-blue-600"
                                    >
                                        <Phone size={13} />
                                        {payload.company.phone}
                                    </a>
                                )}
                                {payload.company.email && (
                                    <a
                                        href={`mailto:${payload.company.email}`}
                                        className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:text-blue-600"
                                    >
                                        <Mail size={13} />
                                        {payload.company.email}
                                    </a>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                <p className="text-center text-xs text-slate-400">
                    Propuls├® par <strong className="text-slate-600 dark:text-slate-300">Trame</strong>
                </p>
            </div>
        </div>
    )
}