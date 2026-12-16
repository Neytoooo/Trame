'use client'

import { useState } from 'react'
import {
    AlertTriangle,
    CheckCircle2,
    ClipboardCheck,
    Download,
    KeyRound,
    Loader2,
    ShieldCheck,
} from 'lucide-react'
import SignaturePad from '@/components/signature/SignaturePad'
import type { PvReception } from '@/lib/pvReceptionTypes'
import { requestPvOtpAction, signPvReceptionAction } from '@/app/actions/pvReception'
import { generatePvReceptionPDF } from '@/utils/pvReceptionPdf'

interface PublicPvSignatureClientProps {
    initialPv: PvReception
    chantier: {
        id: string
        name: string
        address_line1?: string | null
        city?: string | null
        zip_code?: string | null
    }
    companySettings?: any
}

export default function PublicPvSignatureClient({
    initialPv,
    chantier,
    companySettings,
}: PublicPvSignatureClientProps) {
    const [pv, setPv] = useState<PvReception>(initialPv)
    const [signerName, setSignerName] = useState(initialPv.client_name || '')
    const [otpCode, setOtpCode] = useState('')
    const [otpSent, setOtpSent] = useState(false)
    const [otpInfo, setOtpInfo] = useState<string | null>(null)
    const [signatureImage, setSignatureImage] = useState<string | null>(null)
    const [acceptedMention, setAcceptedMention] = useState(false)
    const [requestingOtp, setRequestingOtp] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const isSigned = pv.status === 'signed'

    const handleRequestOtp = async () => {
        setRequestingOtp(true)
        setError(null)
        setOtpInfo(null)
        try {
            const res = await requestPvOtpAction(pv.token)
            if (!res.success) {
                setError(res.error || "Impossible d'envoyer le code.")
            } else {
                setOtpSent(true)
                setOtpInfo(res.message || 'Code à 6 chiffres envoyé par email.')
                if (res.devCode) setOtpCode(res.devCode)
            }
        } catch (err: any) {
            setError(err?.message || 'Erreur réseau.')
        } finally {
            setRequestingOtp(false)
        }
    }

    const handleSign = async (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)
        if (!signatureImage) {
            setError('Veuillez signer dans le cadre ci-dessus.')
            return
        }
        setSubmitting(true)
        try {
            const res = await signPvReceptionAction({
                token: pv.token,
                otpCode,
                signerName,
                signatureImage,
                acceptedMention,
            })

            if (!res.success || !res.pv) {
                setError(res.error || 'Impossible de valider la signature.')
                return
            }

            setPv(res.pv)

            // Notifier en temps réel l'onglet Chantier ouvert
            try {
                localStorage.setItem(`pv-signed-${pv.chantier_id}`, String(Date.now()))
                const bc = new BroadcastChannel('trame-pv-signature')
                bc.postMessage({ chantierId: pv.chantier_id, pvId: res.pv.id })
                bc.close()
            } catch {
                // ignore
            }
        } catch (err: any) {
            setError(err?.message || 'Erreur inattendue.')
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <div className="min-h-screen bg-slate-50 py-8 px-4">
            <div className="max-w-3xl mx-auto space-y-6">
                {/* En-tête officiel */}
                <div className="rounded-3xl bg-[#0B0F17] text-white p-6 sm:p-8 shadow-lg">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                                <ClipboardCheck size={22} />
                            </div>
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-widest text-indigo-300">
                                    {companySettings?.name || pv.company_name || 'Procès-Verbal BTP'}
                                </p>
                                <h1 className="text-xl sm:text-2xl font-bold">
                                    Procès-Verbal de Réception — {pv.reference}
                                </h1>
                            </div>
                        </div>
                        <span
                            className={`rounded-full px-3 py-1 text-xs font-bold ${
                                isSigned
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            }`}
                        >
                            {isSigned ? 'Signé électroniquement' : 'En attente de signature'}
                        </span>
                    </div>
                </div>

                {/* Récapitulatif du PV */}
                <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                        <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-4">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                Chantier concerné
                            </p>
                            <p className="font-bold text-slate-900 mt-1">{chantier.name}</p>
                            <p className="text-xs text-slate-500 mt-0.5">
                                {[chantier.address_line1, chantier.zip_code, chantier.city]
                                    .filter(Boolean)
                                    .join(', ') || 'Adresse non renseignée'}
                            </p>
                        </div>
                        <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-4">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                Maître d’ouvrage & Date
                            </p>
                            <p className="font-bold text-slate-900 mt-1">{pv.client_name}</p>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Réception le {new Date(pv.reception_date).toLocaleDateString('fr-FR')}
                            </p>
                        </div>
                    </div>

                    {/* Décision */}
                    <div
                        className={`rounded-2xl border p-4 ${
                            pv.has_reserves
                                ? 'border-amber-200 bg-amber-50 text-amber-900'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        }`}
                    >
                        <p className="font-bold text-sm">
                            {pv.has_reserves
                                ? `Réception prononcée AVEC ${pv.reserves?.length || 0} RÉSERVE(S)`
                                : 'Réception prononcée SANS RÉSERVE'}
                        </p>
                        <p className="text-xs opacity-90 mt-1">
                            Conformément à l’article 1792-6 du Code civil, cette réception marque le point de départ des garanties légales (parfait achèvement 1 an, biennale 2 ans, décennale 10 ans).
                        </p>
                    </div>

                    {/* Réserves */}
                    {pv.has_reserves && pv.reserves && pv.reserves.length > 0 && (
                        <div className="space-y-2">
                            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                Réserves consignées
                            </h2>
                            <div className="space-y-2">
                                {pv.reserves.map((r, i) => (
                                    <div
                                        key={r.id || i}
                                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs"
                                    >
                                        <span className="font-medium text-slate-800">
                                            <strong className="text-amber-600">R{i + 1}.</strong>{' '}
                                            {r.description}
                                        </span>
                                        <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-0.5 font-bold text-amber-800">
                                            Délai : {r.deadline_days} j
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {pv.observations && (
                        <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5 text-xs text-slate-700">
                            <p className="font-bold text-slate-900 mb-1">Observations :</p>
                            <p className="whitespace-pre-line">{pv.observations}</p>
                        </div>
                    )}

                    {/* Zone signature OU confirmation */}
                    {isSigned ? (
                        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-4">
                            <CheckCircle2 size={36} className="mx-auto text-emerald-600" />
                            <div>
                                <h2 className="text-lg font-bold text-emerald-950">
                                    Procès-Verbal signé avec succès
                                </h2>
                                <p className="text-xs text-emerald-800 mt-1">
                                    Signé par <strong>{pv.signer_name || pv.client_name}</strong> le{' '}
                                    {pv.signed_at
                                        ? new Date(pv.signed_at).toLocaleString('fr-FR')
                                        : ''}
                                </p>
                                <p className="text-[11px] font-mono text-emerald-700/80 mt-2 break-all">
                                    SHA-256 : {pv.document_hash}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() =>
                                    generatePvReceptionPDF({
                                        pv,
                                        chantier,
                                        companySettings,
                                    })
                                }
                                className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-600 transition-colors cursor-pointer"
                            >
                                <Download size={14} />
                                Télécharger mon PV signé (PDF)
                            </button>
                        </div>
                    ) : (
                        <form onSubmit={handleSign} className="space-y-5 pt-3 border-t border-slate-100">
                            {error && (
                                <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700">
                                    <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                                    <span>{error}</span>
                                </div>
                            )}

                            {/* Étape A : Code OTP 6 chiffres */}
                            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
                                        <KeyRound size={15} className="text-indigo-600" />
                                        1. Vérification de votre identité par code à 6 chiffres
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleRequestOtp}
                                        disabled={requestingOtp}
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
                                    >
                                        {requestingOtp && <Loader2 size={13} className="animate-spin" />}
                                        {otpSent ? 'Renvoyer un code' : 'Recevoir mon code par email'}
                                    </button>
                                </div>

                                {otpInfo && (
                                    <p className="text-xs font-medium text-indigo-800">{otpInfo}</p>
                                )}

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                            Code à 6 chiffres reçu *
                                        </label>
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            maxLength={6}
                                            value={otpCode}
                                            onChange={(e) =>
                                                setOtpCode(e.target.value.replace(/\D/g, ''))
                                            }
                                            required
                                            placeholder="123456"
                                            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-base font-bold tracking-widest text-slate-900"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                            Nom et prénom du signataire *
                                        </label>
                                        <input
                                            type="text"
                                            value={signerName}
                                            onChange={(e) => setSignerName(e.target.value)}
                                            required
                                            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Étape B : Pad signature */}
                            <SignaturePad onChange={setSignatureImage} disabled={submitting} />

                            {/* Étape C : Mention légale */}
                            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={acceptedMention}
                                    onChange={(e) => setAcceptedMention(e.target.checked)}
                                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                />
                                <span className="text-xs text-slate-700 leading-relaxed">
                                    <strong>Bon pour réception des travaux</strong>{' '}
                                    {pv.has_reserves
                                        ? 'avec les réserves listées ci-dessus.'
                                        : 'sans réserve.'}{' '}
                                    Je reconnais la valeur juridique de cette signature électronique (code OTP + empreinte SHA-256).
                                </span>
                            </label>

                            <button
                                type="submit"
                                disabled={submitting}
                                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-emerald-600/20 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 cursor-pointer"
                            >
                                {submitting ? (
                                    <Loader2 size={16} className="animate-spin" />
                                ) : (
                                    <ShieldCheck size={16} />
                                )}
                                {submitting
                                    ? 'Scellement cryptographique en cours...'
                                    : 'Signer électroniquement le PV de réception'}
                            </button>
                        </form>
                    )}
                </div>
            </div>
        </div>
    )
}
