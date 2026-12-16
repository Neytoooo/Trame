'use client'

import { useState } from 'react'
import {
    CheckCircle2,
    ShieldCheck,
    FileDown,
    HardHat,
    MapPin,
    Calendar,
    KeyRound,
    Loader2,
    AlertCircle,
    XCircle,
    Phone,
    Mail,
    Lock,
} from 'lucide-react'
import SignaturePad from './SignaturePad'
import {
    refusePublicDevis,
    requestPublicSignatureOtp,
    submitPublicDevisSignature,
} from '@/app/actions/signature'
import { generateCustomDevisPDF } from '@/utils/generatePdf'
import { DEFAULT_PDF_PRESETS } from '@/types/pdfExport'

export type PublicSignaturePayload = {
    signature: {
        id: string
        token: string
        status: 'pending' | 'signed' | 'refused' | 'expired'
        recipient_email?: string | null
        recipient_name?: string | null
        otp_required?: boolean
        otp_verified?: boolean
        signer_name?: string | null
        signer_email?: string | null
        signature_image?: string | null
        signed_at?: string | null
        document_hash?: string | null
        refusal_reason?: string | null
        expires_at?: string | null
    }
    devis: {
        id: string
        chantier_id?: string | null
        reference?: string | null
        name?: string | null
        status?: string | null
        notes?: string | null
        date_emission?: string | null
        total_ht: number
        total_ttc: number
    }
    chantier: {
        id?: string | null
        name?: string | null
        address?: string | null
    }
    client: {
        name?: string | null
        address_line1?: string | null
        city?: string | null
        zip_code?: string | null
        email?: string | null
    }
    company: {
        name: string
        logo_url?: string | null
        address?: string | null
        phone?: string | null
        email?: string | null
        siret?: string | null
        footer_text?: string | null
    }
    items: Array<{
        id: string
        description: string
        quantity: number
        unit: string
        unit_price: number
        tva: number
        item_type: string
        discount_pct?: number
        complement?: string | null
        is_sub_section?: boolean
        is_image?: boolean
        dont_totalize?: boolean
    }>
}

function fmtEur(val: number) {
    return `${Number(val || 0).toLocaleString('fr-FR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })} €`
}

export default function PublicSignatureClient({
    payload,
}: {
    payload: PublicSignaturePayload
}) {
    const [status, setStatus] = useState(payload.signature.status)
    const [signerName, setSignerName] = useState(
        payload.signature.signer_name || payload.signature.recipient_name || ''
    )
    const [signerEmail, setSignerEmail] = useState(
        payload.signature.signer_email || payload.signature.recipient_email || ''
    )
    const [signatureImage, setSignatureImage] = useState<string | null>(
        payload.signature.signature_image || null
    )
    const [acceptedTerms, setAcceptedTerms] = useState(false)

    // OTP state
    const [otpSent, setOtpSent] = useState(Boolean(payload.signature.otp_required))
    const [otpCode, setOtpCode] = useState('')
    const [otpMessage, setOtpMessage] = useState<string | null>(null)
    const [otpLoading, setOtpLoading] = useState(false)

    // Proof state after signing
    const [signedAt, setSignedAt] = useState<string | null>(payload.signature.signed_at || null)
    const [documentHash, setDocumentHash] = useState<string | null>(
        payload.signature.document_hash || null
    )
    const [otpVerified, setOtpVerified] = useState(Boolean(payload.signature.otp_verified))

    // Refusal modal state
    const [showRefuseBox, setShowRefuseBox] = useState(false)
    const [refusalReason, setRefusalReason] = useState(payload.signature.refusal_reason || '')

    const [submitting, setSubmitting] = useState(false)
    const [errorMsg, setErrorMsg] = useState<string | null>(null)

    const handleRequestOtp = async () => {
        setOtpLoading(true)
        setErrorMsg(null)
        setOtpMessage(null)

        const res = await requestPublicSignatureOtp(payload.signature.token, signerEmail)
        if (res.success) {
            setOtpSent(true)
            setOtpMessage(res.message || 'Code envoyé par email.')
        } else {
            setErrorMsg(res.error || 'Impossible de générer le code OTP.')
        }
        setOtpLoading(false)
    }

    const handleSign = async (e: React.FormEvent) => {
        e.preventDefault()
        setErrorMsg(null)

        if (!signerName.trim()) {
            setErrorMsg('Veuillez renseigner votre nom complet.')
            return
        }
        if (!acceptedTerms) {
            setErrorMsg('Veuillez cocher la case "Bon pour accord".')
            return
        }
        if (!signatureImage) {
            setErrorMsg('Veuillez dessiner votre signature dans le cadre ci-dessus.')
            return
        }
        if (otpSent && otpCode.trim().length !== 6) {
            setErrorMsg('Veuillez saisir le code de vérification à 6 chiffres reçu par email.')
            return
        }

        setSubmitting(true)
        const res = await submitPublicDevisSignature({
            token: payload.signature.token,
            signerName,
            signerEmail,
            signatureImage,
            otpCode: otpSent ? otpCode : undefined,
            acceptedTerms,
        })

        if (res.success) {
            setStatus('signed')
            setSignedAt(res.signedAt || new Date().toISOString())
            setDocumentHash(res.documentHash || null)
            setOtpVerified(Boolean(res.otpVerified))
            try {
                const msg = { devisId: payload.devis.id, status: 'signed', ts: Date.now() }
                if (typeof BroadcastChannel !== 'undefined') {
                    const bc = new BroadcastChannel('trame_devis_signature')
                    bc.postMessage(msg)
                    bc.close()
                }
                localStorage.setItem('trame_devis_signature_updated', JSON.stringify(msg))
            } catch {
                // ignore cross-tab notification errors
            }
        } else {
            setErrorMsg(res.error || 'Une erreur est survenue lors de la signature.')
        }
        setSubmitting(false)
    }

    const handleRefuse = async () => {
        setSubmitting(true)
        setErrorMsg(null)
        const res = await refusePublicDevis({
            token: payload.signature.token,
            signerName: signerName || payload.client.name || 'Client',
            signerEmail,
            reason: refusalReason,
        })
        if (res.success) {
            setStatus('refused')
            setShowRefuseBox(false)
            try {
                const msg = { devisId: payload.devis.id, status: 'refused', ts: Date.now() }
                if (typeof BroadcastChannel !== 'undefined') {
                    const bc = new BroadcastChannel('trame_devis_signature')
                    bc.postMessage(msg)
                    bc.close()
                }
                localStorage.setItem('trame_devis_signature_updated', JSON.stringify(msg))
            } catch {
                // ignore cross-tab notification errors
            }
        } else {
            setErrorMsg(res.error || 'Erreur lors du refus.')
        }
        setSubmitting(false)
    }

    const handleDownloadSignedPdf = async () => {
        const mappedItems = payload.items
            .filter((i) => !i.is_image)
            .map((i) => ({
                ...i,
                item_type: i.is_sub_section ? 'sub_section' : i.item_type,
            }))

        await generateCustomDevisPDF(
            {
                id: payload.devis.id,
                reference: payload.devis.reference,
                name: payload.devis.name,
                date_emission: payload.devis.date_emission,
                total_ht: payload.devis.total_ht,
                total_ttc: payload.devis.total_ttc,
                devis_items: mappedItems,
                chantiers: {
                    name: payload.chantier.name,
                    address_line1: payload.chantier.address,
                    clients: payload.client,
                },
                signature:
                    status === 'signed'
                        ? {
                              status: 'signed',
                              signer_name: signerName,
                              signed_at: signedAt,
                              signature_image: signatureImage,
                              document_hash: documentHash,
                              otp_verified: otpVerified,
                          }
                        : null,
            },
            DEFAULT_PDF_PRESETS.ARCHITECTE_MOE.config,
            payload.company,
            false
        )
    }

    const totalTVA = Math.max(0, Number(payload.devis.total_ttc) - Number(payload.devis.total_ht))

    return (
        <div className="min-h-screen bg-slate-100 text-slate-900 py-8 px-4 sm:px-6">
            <div className="max-w-4xl mx-auto space-y-6">
                {/* Header Banner */}
                <div className="rounded-3xl bg-white border border-slate-200 shadow-xl overflow-hidden">
                    <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 px-6 py-7 sm:px-8 text-white">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                            <div className="flex items-center gap-3.5">
                                {payload.company.logo_url ? (
                                    <img
                                        src={payload.company.logo_url}
                                        alt={payload.company.name}
                                        className="h-11 w-11 rounded-xl bg-white object-contain p-1"
                                    />
                                ) : (
                                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600">
                                        <HardHat size={22} />
                                    </div>
                                )}
                                <div>
                                    <p className="text-[11px] uppercase tracking-widest text-indigo-300 font-semibold">
                                        Signature Électronique Sécurisée
                                    </p>
                                    <h1 className="text-lg sm:text-xl font-bold">{payload.company.name}</h1>
                                </div>
                            </div>

                            {status === 'signed' ? (
                                <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-bold">
                                    <CheckCircle2 size={14} />
                                    Devis Signé
                                </span>
                            ) : status === 'refused' ? (
                                <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-300 text-xs font-bold">
                                    <XCircle size={14} />
                                    Devis Refusé
                                </span>
                            ) : status === 'expired' ? (
                                <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-bold">
                                    Lien expiré
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-blue-500/20 border border-blue-400/40 text-blue-200 text-xs font-bold">
                                    <ShieldCheck size={14} />
                                    En attente de signature
                                </span>
                            )}
                        </div>

                        <div className="mt-6 pt-6 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                            <div>
                                <span className="text-slate-400 uppercase tracking-wider text-[10px] block">
                                    Document
                                </span>
                                <span className="font-bold text-sm text-white">
                                    Devis {payload.devis.reference || ''}
                                </span>
                                {payload.devis.name && (
                                    <span className="block text-slate-300 mt-0.5">{payload.devis.name}</span>
                                )}
                            </div>
                            <div>
                                <span className="text-slate-400 uppercase tracking-wider text-[10px] block">
                                    Chantier & Client
                                </span>
                                <span className="font-semibold text-white block">
                                    {payload.client.name || 'Client'}
                                </span>
                                {payload.chantier.name && (
                                    <span className="text-slate-300 flex items-center gap-1 mt-0.5">
                                        <MapPin size={11} className="text-indigo-400 shrink-0" />
                                        {payload.chantier.name}
                                    </span>
                                )}
                            </div>
                            <div className="sm:text-right">
                                <span className="text-slate-400 uppercase tracking-wider text-[10px] block">
                                    Montant Total TTC
                                </span>
                                <span className="text-2xl font-black text-white font-mono">
                                    {fmtEur(payload.devis.total_ttc)}
                                </span>
                                {payload.devis.date_emission && (
                                    <span className="text-slate-300 inline-flex items-center gap-1 sm:justify-end mt-0.5">
                                        <Calendar size={11} />
                                        Émis le {new Date(payload.devis.date_emission).toLocaleDateString('fr-FR')}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Quote Details Table */}
                    <div className="p-6 sm:p-8">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                Détail des prestations
                            </h2>
                            <button
                                type="button"
                                onClick={handleDownloadSignedPdf}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
                            >
                                <FileDown size={14} />
                                {status === 'signed' ? 'Télécharger le PDF signé' : 'Télécharger le PDF'}
                            </button>
                        </div>

                        <div className="overflow-x-auto rounded-2xl border border-slate-200">
                            <table className="w-full text-left border-collapse text-sm">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                                        <th className="py-3 px-4 font-bold">Désignation</th>
                                        <th className="py-3 px-3 text-right font-bold">Qté</th>
                                        <th className="py-3 px-3 text-center font-bold">Unité</th>
                                        <th className="py-3 px-3 text-right font-bold">PU HT</th>
                                        <th className="py-3 px-3 text-center font-bold">TVA</th>
                                        <th className="py-3 px-4 text-right font-bold">Total HT</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {payload.items
                                        .filter((i) => !i.is_image)
                                        .map((item) => {
                                            if (item.item_type === 'section') {
                                                return (
                                                    <tr key={item.id} className="bg-slate-100/90">
                                                        <td
                                                            colSpan={6}
                                                            className="py-2.5 px-4 font-bold text-xs uppercase tracking-wide text-slate-800"
                                                        >
                                                            {item.description}
                                                        </td>
                                                    </tr>
                                                )
                                            }
                                            if (item.is_sub_section || item.item_type === 'sub_section') {
                                                return (
                                                    <tr key={item.id} className="bg-slate-50/70">
                                                        <td
                                                            colSpan={6}
                                                            className="py-2 px-6 font-semibold text-xs text-slate-600"
                                                        >
                                                            {item.description}
                                                        </td>
                                                    </tr>
                                                )
                                            }
                                            const rawHT =
                                                Number(item.quantity || 0) *
                                                Number(item.unit_price || 0)
                                            const disc = Number(item.discount_pct || 0)
                                            const netHT = item.dont_totalize
                                                ? 0
                                                : rawHT * (1 - disc / 100)

                                            return (
                                                <tr key={item.id} className="hover:bg-slate-50/60">
                                                    <td className="py-3 px-4">
                                                        <div className="font-medium text-slate-900">
                                                            {item.description}
                                                        </div>
                                                        {item.complement && (
                                                            <div className="text-xs text-slate-500 mt-0.5">
                                                                {item.complement}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-700">
                                                        {item.quantity}
                                                    </td>
                                                    <td className="py-3 px-3 text-center text-xs text-slate-500">
                                                        {item.unit}
                                                    </td>
                                                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-700">
                                                        {fmtEur(item.unit_price)}
                                                    </td>
                                                    <td className="py-3 px-3 text-center text-xs text-slate-500">
                                                        {item.tva}%
                                                    </td>
                                                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                                                        {item.dont_totalize ? 'Pour mémoire' : fmtEur(netHT)}
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                </tbody>
                            </table>
                        </div>

                        {/* Totals Summary */}
                        <div className="mt-5 flex justify-end">
                            <div className="w-full sm:w-80 rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-sm">
                                <div className="flex justify-between text-slate-600">
                                    <span>Total HT</span>
                                    <span className="font-mono font-semibold">{fmtEur(payload.devis.total_ht)}</span>
                                </div>
                                <div className="flex justify-between text-slate-500 text-xs">
                                    <span>TVA</span>
                                    <span className="font-mono">{fmtEur(totalTVA)}</span>
                                </div>
                                <div className="pt-2 border-t border-slate-200 flex justify-between items-center text-base font-black text-slate-900">
                                    <span>Net à payer TTC</span>
                                    <span className="font-mono text-indigo-700">
                                        {fmtEur(payload.devis.total_ttc)}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {payload.devis.notes && (
                            <div className="mt-5 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 whitespace-pre-line">
                                <strong className="block text-slate-800 mb-1">Conditions & Notes :</strong>
                                {payload.devis.notes}
                            </div>
                        )}
                    </div>
                </div>

                {/* Signature Area / Certificate Card */}
                {status === 'signed' ? (
                    <div className="rounded-3xl bg-white border-2 border-emerald-200 shadow-xl p-6 sm:p-8 space-y-5">
                        <div className="flex items-start gap-4">
                            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600 shrink-0">
                                <CheckCircle2 size={26} />
                            </div>
                            <div>
                                <h2 className="text-xl font-bold text-slate-900">
                                    Devis signé et validé avec succès
                                </h2>
                                <p className="text-sm text-slate-600 mt-0.5">
                                    Merci {signerName} ! Votre accord a bien été enregistré et transmis à{' '}
                                    <strong>{payload.company.name}</strong>.
                                </p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                            {signatureImage && (
                                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex flex-col items-center justify-center">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                                        Signature enregistrée
                                    </span>
                                    <img
                                        src={signatureImage}
                                        alt="Signature"
                                        className="max-h-28 object-contain"
                                    />
                                </div>
                            )}

                            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs text-slate-600">
                                <div className="flex items-center gap-1.5 font-bold text-emerald-700 uppercase tracking-wider text-[11px]">
                                    <Lock size={13} />
                                    Certificat d&apos;intégrité (eIDAS)
                                </div>
                                <p>
                                    <strong>Signataire :</strong> {signerName}
                                </p>
                                {signedAt && (
                                    <p>
                                        <strong>Horodatage :</strong>{' '}
                                        {new Date(signedAt).toLocaleString('fr-FR')}
                                    </p>
                                )}
                                <p>
                                    <strong>Vérification OTP :</strong>{' '}
                                    {otpVerified ? 'Code email vérifié ✓' : 'Signature électronique simple'}
                                </p>
                                {documentHash && (
                                    <p className="break-all">
                                        <strong>SHA-256 :</strong>{' '}
                                        <code className="text-[11px] bg-white px-1.5 py-0.5 rounded border border-slate-200">
                                            {documentHash}
                                        </code>
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="flex justify-end pt-2">
                            <button
                                onClick={handleDownloadSignedPdf}
                                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold shadow-lg shadow-emerald-600/20 transition-all"
                            >
                                <FileDown size={16} />
                                Télécharger mon devis signé (PDF)
                            </button>
                        </div>
                    </div>
                ) : status === 'refused' ? (
                    <div className="rounded-3xl bg-white border border-rose-200 shadow-lg p-6 sm:p-8 text-center space-y-3">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
                            <XCircle size={24} />
                        </div>
                        <h2 className="text-lg font-bold text-slate-900">Devis refusé</h2>
                        <p className="text-sm text-slate-600">
                            Votre refus a été transmis à {payload.company.name}.
                        </p>
                        {refusalReason && (
                            <p className="text-xs text-slate-500 italic">
                                Motif indiqué : « {refusalReason} »
                            </p>
                        )}
                    </div>
                ) : status === 'expired' ? (
                    <div className="rounded-3xl bg-white border border-amber-200 shadow-lg p-6 sm:p-8 text-center space-y-2">
                        <h2 className="text-lg font-bold text-slate-900">Ce lien de signature a expiré</h2>
                        <p className="text-sm text-slate-600">
                            Veuillez contacter {payload.company.name} pour recevoir un nouveau lien.
                        </p>
                    </div>
                ) : (
                    <form
                        onSubmit={handleSign}
                        className="rounded-3xl bg-white border border-slate-200 shadow-xl p-6 sm:p-8 space-y-6"
                    >
                        <div>
                            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                                <ShieldCheck className="text-blue-600" size={20} />
                                Bon pour accord & Signature électronique
                            </h2>
                            <p className="text-xs text-slate-500 mt-1">
                                Conformément aux articles 1366 et 1367 du Code civil, votre signature horodatée et l&apos;empreinte SHA-256 du document seront archivées comme preuve d&apos;engagement.
                            </p>
                        </div>

                        {errorMsg && (
                            <div className="flex items-center gap-2 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                                <AlertCircle size={15} className="shrink-0" />
                                <span>{errorMsg}</span>
                            </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                                    Nom complet du signataire *
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={signerName}
                                    onChange={(e) => setSignerName(e.target.value)}
                                    placeholder="Prénom Nom"
                                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                                    Email (pour le reçu signé & OTP)
                                </label>
                                <input
                                    type="email"
                                    value={signerEmail}
                                    onChange={(e) => setSignerEmail(e.target.value)}
                                    placeholder="vous@exemple.fr"
                                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                                />
                            </div>
                        </div>

                        {/* Signature Canvas */}
                        <SignaturePad onChange={setSignatureImage} disabled={submitting} />

                        {/* Optional OTP Email Verification */}
                        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5">
                                    <KeyRound size={17} className="text-indigo-600 shrink-0" />
                                    <div>
                                        <p className="text-xs font-bold text-slate-800">
                                            Vérification renforcée par code email (OTP)
                                        </p>
                                        <p className="text-[11px] text-slate-500">
                                            Optionnel : recevez un code à 6 chiffres pour renforcer la valeur probante.
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={otpLoading || !signerEmail.trim()}
                                    onClick={handleRequestOtp}
                                    className="px-3.5 py-1.5 rounded-xl bg-white border border-slate-300 hover:border-indigo-500 text-xs font-semibold text-slate-700 hover:text-indigo-600 disabled:opacity-40 transition-colors"
                                >
                                    {otpLoading ? (
                                        <Loader2 size={13} className="animate-spin inline mr-1" />
                                    ) : null}
                                    {otpSent ? 'Renvoyer un code' : 'Recevoir un code OTP'}
                                </button>
                            </div>

                            {otpMessage && (
                                <p className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                                    {otpMessage}
                                </p>
                            )}

                            {otpSent && (
                                <div>
                                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                                        Code à 6 chiffres reçu par email
                                    </label>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={6}
                                        value={otpCode}
                                        onChange={(e) =>
                                            setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                                        }
                                        placeholder="123456"
                                        className="w-44 rounded-xl border border-indigo-300 bg-white px-4 py-2 text-center font-mono text-lg font-bold tracking-[0.25em] text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                                    />
                                </div>
                            )}
                        </div>

                        {/* Consent Checkbox */}
                        <label className="flex items-start gap-3 p-4 rounded-2xl bg-blue-50/70 border border-blue-200/80 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={acceptedTerms}
                                onChange={(e) => setAcceptedTerms(e.target.checked)}
                                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                            />
                            <span className="text-xs text-slate-700 leading-relaxed">
                                <strong>Bon pour accord :</strong> Je déclare avoir pris connaissance du devis{' '}
                                <strong>{payload.devis.reference}</strong> d&apos;un montant de{' '}
                                <strong>{fmtEur(payload.devis.total_ttc)} TTC</strong> et j&apos;en accepte les conditions.
                            </span>
                        </label>

                        {/* Actions */}
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                            <button
                                type="button"
                                onClick={() => setShowRefuseBox((v) => !v)}
                                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            >
                                Refuser ce devis
                            </button>

                            <button
                                type="submit"
                                disabled={submitting}
                                className="inline-flex items-center gap-2 px-7 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold shadow-lg shadow-blue-600/25 disabled:opacity-50 transition-all active:scale-[0.98]"
                            >
                                {submitting ? (
                                    <Loader2 size={16} className="animate-spin" />
                                ) : (
                                    <CheckCircle2 size={16} />
                                )}
                                Signer et valider le devis
                            </button>
                        </div>

                        {/* Inline refusal box */}
                        {showRefuseBox && (
                            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 space-y-3">
                                <label className="block text-xs font-bold text-rose-800">
                                    Motif du refus (optionnel)
                                </label>
                                <textarea
                                    value={refusalReason}
                                    onChange={(e) => setRefusalReason(e.target.value)}
                                    placeholder="Ex: Délai trop long, ajustement souhaité sur le lot peinture..."
                                    className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs text-slate-800 min-h-[70px] focus:outline-none focus:border-rose-400"
                                />
                                <div className="flex justify-end gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowRefuseBox(false)}
                                        className="px-3 py-1.5 rounded-lg text-xs text-slate-600 hover:bg-white"
                                    >
                                        Annuler
                                    </button>
                                    <button
                                        type="button"
                                        disabled={submitting}
                                        onClick={handleRefuse}
                                        className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
                                    >
                                        Confirmer le refus
                                    </button>
                                </div>
                            </div>
                        )}
                    </form>
                )}

                {/* Company Contact Footer */}
                {(payload.company.phone || payload.company.email) && (
                    <div className="flex flex-wrap items-center justify-center gap-5 text-xs text-slate-500 pt-2">
                        {payload.company.phone && (
                            <a
                                href={`tel:${payload.company.phone}`}
                                className="inline-flex items-center gap-1.5 hover:text-slate-900"
                            >
                                <Phone size={13} />
                                {payload.company.phone}
                            </a>
                        )}
                        {payload.company.email && (
                            <a
                                href={`mailto:${payload.company.email}`}
                                className="inline-flex items-center gap-1.5 hover:text-slate-900"
                            >
                                <Mail size={13} />
                                {payload.company.email}
                            </a>
                        )}
                        {payload.company.siret && <span>SIRET : {payload.company.siret}</span>}
                    </div>
                )}
            </div>
        </div>
    )
}
