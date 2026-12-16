'use client'

import { useCallback, useEffect, useState } from 'react'
import {
    AlertTriangle,
    Check,
    CheckCircle2,
    ClipboardCheck,
    Copy,
    Download,
    ExternalLink,
    Loader2,
    Plus,
    Send,
    ShieldCheck,
    Trash2,
} from 'lucide-react'
import type { PvReception, PvReserveItem } from '@/lib/pvReceptionTypes'
import {
    createPvReceptionAction,
    getChantierPvReceptionsAction,
} from '@/app/actions/pvReception'
import { generatePvReceptionPDF } from '@/utils/pvReceptionPdf'

interface ChantierPvReceptionPanelProps {
    chantier: any
    initialPvs: PvReception[]
    companySettings?: any
}

export default function ChantierPvReceptionPanel({
    chantier,
    initialPvs,
    companySettings,
}: ChantierPvReceptionPanelProps) {
    const [pvs, setPvs] = useState<PvReception[]>(initialPvs)
    const [receptionDate, setReceptionDate] = useState(new Date().toISOString().slice(0, 10))
    const [hasReserves, setHasReserves] = useState(false)
    const [reserves, setReserves] = useState<PvReserveItem[]>([
        { id: 'r-1', description: '', deadline_days: 15 },
    ])
    const [observations, setObservations] = useState('')
    const [clientName, setClientName] = useState(chantier?.clients?.name || '')
    const [clientEmail, setClientEmail] = useState(chantier?.clients?.email || '')
    const [sendEmail, setSendEmail] = useState(true)

    const [creating, setCreating] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [feedback, setFeedback] = useState<string | null>(null)
    const [copiedToken, setCopiedToken] = useState<string | null>(null)

    const refreshPvs = useCallback(async () => {
        try {
            const latest = await getChantierPvReceptionsAction(chantier.id)
            setPvs(latest)
        } catch {
            // silencieux
        }
    }, [chantier.id])

    // Synchro temps réel sans rechargement dès qu'un PV est signé dans un autre onglet/fenêtre
    const hasPending = pvs.some((p) => p.status === 'pending')
    useEffect(() => {
        const handleStorage = (e: StorageEvent) => {
            if (e.key === `pv-signed-${chantier.id}`) {
                refreshPvs()
            }
        }
        const handleFocus = () => {
            if (hasPending) refreshPvs()
        }

        let bc: BroadcastChannel | null = null
        try {
            bc = new BroadcastChannel('trame-pv-signature')
            bc.onmessage = (evt) => {
                if (evt.data?.chantierId === chantier.id) {
                    refreshPvs()
                }
            }
        } catch {
            // BroadcastChannel optionnel
        }

        window.addEventListener('storage', handleStorage)
        window.addEventListener('focus', handleFocus)

        const timer = hasPending ? setInterval(refreshPvs, 4000) : null

        return () => {
            window.removeEventListener('storage', handleStorage)
            window.removeEventListener('focus', handleFocus)
            if (bc) bc.close()
            if (timer) clearInterval(timer)
        }
    }, [chantier.id, hasPending, refreshPvs])

    const handleAddReserveRow = () => {
        setReserves((prev) => [
            ...prev,
            { id: `r-${Date.now()}`, description: '', deadline_days: 15 },
        ])
    }

    const handleUpdateReserve = (id: string, field: 'description' | 'deadline_days', val: any) => {
        setReserves((prev) =>
            prev.map((r) => (r.id === id ? { ...r, [field]: val } : r))
        )
    }

    const handleRemoveReserve = (id: string) => {
        setReserves((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev))
    }

    const handleCreatePv = async (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)
        setFeedback(null)
        setCreating(true)

        try {
            const res = await createPvReceptionAction({
                chantierId: chantier.id,
                chantierName: chantier.name || 'Chantier',
                chantierAddress: [chantier.address_line1, chantier.zip_code, chantier.city]
                    .filter(Boolean)
                    .join(', '),
                receptionDate,
                hasReserves,
                reserves,
                observations,
                clientName,
                clientEmail,
                sendEmail,
            })

            if (!res.success || !res.pv) {
                setError(res.error || 'Impossible de créer le PV de réception.')
                return
            }

            setPvs((prev) => [res.pv!, ...prev])
            setObservations('')
            setHasReserves(false)
            setReserves([{ id: 'r-1', description: '', deadline_days: 15 }])

            if (res.emailWarning) {
                setFeedback(
                    `PV ${res.pv.reference} prêt ! ${res.emailWarning} Vous pouvez copier le lien ci-dessous.`
                )
            } else if (res.emailSent) {
                setFeedback(
                    `PV ${res.pv.reference} créé et envoyé par email à ${clientEmail}.`
                )
            } else {
                setFeedback(`PV ${res.pv.reference} créé. Partagez le lien de signature au client.`)
            }
        } catch (err: any) {
            setError(err?.message || 'Erreur inattendue.')
        } finally {
            setCreating(false)
        }
    }

    const copyLink = async (token: string) => {
        const url = `${window.location.origin}/reception/${token}`
        await navigator.clipboard.writeText(url)
        setCopiedToken(token)
        setTimeout(() => setCopiedToken(null), 2000)
    }

    return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
            {/* Formulaire de création d'un PV de réception */}
            <form
                onSubmit={handleCreatePv}
                className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-5 space-y-4 shadow-xs"
            >
                <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
                        <ClipboardCheck size={16} />
                    </div>
                    <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            Nouveau PV de réception
                        </h3>
                        <p className="text-[11px] text-slate-500">
                            Signature client sécurisée (OTP + SHA-256)
                        </p>
                    </div>
                </div>

                {error && (
                    <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300">
                        {error}
                    </div>
                )}

                {feedback && (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-800 dark:text-emerald-300">
                        {feedback}
                    </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                    <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Date de réception
                        </label>
                        <input
                            type="date"
                            value={receptionDate}
                            onChange={(e) => setReceptionDate(e.target.value)}
                            required
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100"
                        />
                    </div>
                    <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Décision
                        </label>
                        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-[#0E1524] p-1">
                            <button
                                type="button"
                                onClick={() => setHasReserves(false)}
                                className={`rounded-lg py-1.5 text-[11px] font-bold transition-all cursor-pointer ${
                                    !hasReserves
                                        ? 'bg-emerald-600 text-white shadow-xs'
                                        : 'text-slate-500'
                                }`}
                            >
                                Sans réserve
                            </button>
                            <button
                                type="button"
                                onClick={() => setHasReserves(true)}
                                className={`rounded-lg py-1.5 text-[11px] font-bold transition-all cursor-pointer ${
                                    hasReserves
                                        ? 'bg-amber-500 text-white shadow-xs'
                                        : 'text-slate-500'
                                }`}
                            >
                                Avec réserves
                            </button>
                        </div>
                    </div>
                </div>

                {hasReserves && (
                    <div className="space-y-2 rounded-2xl border border-amber-200/80 dark:border-amber-900/40 bg-amber-50/50 dark:bg-amber-950/20 p-3">
                        <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                                Réserves à lever ({reserves.length})
                            </span>
                            <button
                                type="button"
                                onClick={handleAddReserveRow}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                            >
                                <Plus size={12} /> Ajouter
                            </button>
                        </div>

                        {reserves.map((r, idx) => (
                            <div key={r.id} className="flex items-center gap-1.5">
                                <input
                                    type="text"
                                    value={r.description}
                                    onChange={(e) =>
                                        handleUpdateReserve(r.id, 'description', e.target.value)
                                    }
                                    placeholder={`Réserve #${idx + 1} (ex: Retouche joint SDB)`}
                                    className="flex-1 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-[#0E1524] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                                />
                                <input
                                    type="number"
                                    min={1}
                                    value={r.deadline_days}
                                    onChange={(e) =>
                                        handleUpdateReserve(
                                            r.id,
                                            'deadline_days',
                                            Number(e.target.value) || 15
                                        )
                                    }
                                    title="Délai de levée (jours)"
                                    className="w-14 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-[#0E1524] px-2 py-1.5 text-xs text-center font-semibold text-slate-800 dark:text-slate-100"
                                />
                                <span className="text-[10px] text-slate-400">j</span>
                                {reserves.length > 1 && (
                                    <button
                                        type="button"
                                        onClick={() => handleRemoveReserve(r.id)}
                                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                                    >
                                        <Trash2 size={13} />
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                )}

                <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                        Observations (optionnel)
                    </label>
                    <textarea
                        rows={2}
                        value={observations}
                        onChange={(e) => setObservations(e.target.value)}
                        placeholder="Ex: Remise des clés et notices des équipements effectuée ce jour."
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                    />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Nom du client *
                        </label>
                        <input
                            type="text"
                            value={clientName}
                            onChange={(e) => setClientName(e.target.value)}
                            required
                            placeholder="M. / Mme Client"
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100"
                        />
                    </div>
                    <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Email du signataire *
                        </label>
                        <input
                            type="email"
                            value={clientEmail}
                            onChange={(e) => setClientEmail(e.target.value)}
                            required
                            placeholder="client@email.fr"
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100"
                        />
                    </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={sendEmail}
                        onChange={(e) => setSendEmail(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Envoyer immédiatement le lien de signature par email au client
                </label>

                <button
                    type="submit"
                    disabled={creating}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-emerald-500/20 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 cursor-pointer"
                >
                    {creating ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    {creating ? 'Génération du PV...' : 'Générer & envoyer le PV de réception'}
                </button>
            </form>

            {/* Liste & suivi temps réel des PV */}
            <div className="lg:col-span-2 rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                        <ShieldCheck size={16} className="text-emerald-500" />
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            Procès-Verbaux de réception ({pvs.length})
                        </h3>
                    </div>
                    {hasPending && (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                            <span className="h-2 w-2 rounded-full bg-indigo-500 animate-pulse" />
                            Synchro signature temps réel
                        </span>
                    )}
                </div>

                {pvs.length === 0 ? (
                    <div className="text-center py-12 px-4 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0E1524]/40">
                        <ClipboardCheck size={24} className="mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Aucun PV de réception émis pour ce chantier
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5 max-w-md mx-auto">
                            En fin de chantier, créez le PV de réception (sans réserve ou avec réserves) pour le faire signer électroniquement au client et démarrer les garanties légales.
                        </p>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {pvs.map((pv) => {
                            const isSigned = pv.status === 'signed'
                            return (
                                <div
                                    key={pv.id}
                                    className={`rounded-2xl border p-4 space-y-3 transition-all ${
                                        isSigned
                                            ? 'border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20'
                                            : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1524]'
                                    }`}
                                >
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="text-sm font-black text-slate-900 dark:text-white">
                                                    {pv.reference}
                                                </span>
                                                <span
                                                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                                        isSigned
                                                            ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300'
                                                            : 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300'
                                                    }`}
                                                >
                                                    {isSigned ? (
                                                        <>
                                                            <CheckCircle2 size={11} />
                                                            Signé électroniquement
                                                        </>
                                                    ) : (
                                                        <>
                                                            <AlertTriangle size={11} />
                                                            En attente de signature client
                                                        </>
                                                    )}
                                                </span>
                                                <span
                                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                                        pv.has_reserves
                                                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                    }`}
                                                >
                                                    {pv.has_reserves
                                                        ? `Avec ${pv.reserves?.length || 0} réserve(s)`
                                                        : 'Sans réserve'}
                                                </span>
                                            </div>
                                            <p className="text-[11px] text-slate-500 mt-1">
                                                Client : <strong>{pv.client_name}</strong> ({pv.client_email}) • Date :{' '}
                                                {new Date(pv.reception_date).toLocaleDateString('fr-FR')}
                                            </p>
                                            {isSigned && pv.signed_at && (
                                                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium mt-0.5">
                                                    Signé par {pv.signer_name || pv.client_name} le{' '}
                                                    {new Date(pv.signed_at).toLocaleString('fr-FR')} • SHA-256 :{' '}
                                                    <code className="font-mono text-[10px]">
                                                        {pv.document_hash.slice(0, 14)}…
                                                    </code>
                                                </p>
                                            )}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5">
                                            {!isSigned && (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => copyLink(pv.token)}
                                                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131B2A] px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors cursor-pointer"
                                                    >
                                                        {copiedToken === pv.token ? (
                                                            <>
                                                                <Check size={12} className="text-emerald-500" />
                                                                Copié
                                                            </>
                                                        ) : (
                                                            <>
                                                                <Copy size={12} />
                                                                Copier le lien
                                                            </>
                                                        )}
                                                    </button>
                                                    <a
                                                        href={`/reception/${pv.token}`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 transition-colors"
                                                    >
                                                        <ExternalLink size={12} />
                                                        Ouvrir
                                                    </a>
                                                </>
                                            )}

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    generatePvReceptionPDF({
                                                        pv,
                                                        chantier,
                                                        companySettings,
                                                    })
                                                }
                                                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white px-3 py-1.5 text-[11px] font-bold text-white dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer"
                                            >
                                                <Download size={12} />
                                                PDF officiel
                                            </button>
                                        </div>
                                    </div>

                                    {pv.has_reserves && pv.reserves && pv.reserves.length > 0 && (
                                        <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800 space-y-1">
                                            {pv.reserves.map((r, i) => (
                                                <p
                                                    key={r.id || i}
                                                    className="text-[11px] text-slate-600 dark:text-slate-300"
                                                >
                                                    <span className="font-bold text-amber-600 dark:text-amber-400">
                                                        R{i + 1}.
                                                    </span>{' '}
                                                    {r.description}{' '}
                                                    <span className="text-slate-400">
                                                        (délai : {r.deadline_days} j)
                                                    </span>
                                                </p>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )
                        })}
                    </div>
                )}
            </div>
        </div>
    )
}
