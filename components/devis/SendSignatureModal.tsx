'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
    X,
    PenTool,
    Send,
    Copy,
    Check,
    ExternalLink,
    RefreshCw,
    Loader2,
    ShieldCheck,
    CheckCircle2,
    AlertCircle,
    Lock,
} from 'lucide-react'
import { createSignatureRequest } from '@/app/actions/signature'

export type DevisSignatureRecord = {
    id: string
    devis_id: string
    token: string
    status: 'pending' | 'signed' | 'refused' | 'expired'
    recipient_email?: string | null
    recipient_name?: string | null
    otp_verified?: boolean
    signer_name?: string | null
    signer_email?: string | null
    signature_image?: string | null
    signed_at?: string | null
    signer_ip?: string | null
    document_hash?: string | null
    refusal_reason?: string | null
    expires_at?: string | null
}

type SendSignatureModalProps = {
    isOpen: boolean
    onClose: () => void
    devisId: string
    devisReference?: string
    clientName?: string
    clientEmail?: string
    signature: DevisSignatureRecord | null
    onBeforeSend?: () => Promise<void>
    onSignatureUpdated?: (token: string, url: string) => void
}

export default function SendSignatureModal({
    isOpen,
    onClose,
    devisId,
    devisReference,
    clientName,
    clientEmail,
    signature,
    onBeforeSend,
    onSignatureUpdated,
}: SendSignatureModalProps) {
    const [email, setEmail] = useState(signature?.recipient_email || clientEmail || '')
    const [recipientName, setRecipientName] = useState(
        signature?.recipient_name || clientName || ''
    )
    const [signUrl, setSignUrl] = useState<string>('')
    const [loading, setLoading] = useState(false)
    const [copied, setCopied] = useState(false)
    const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
        null
    )

    useEffect(() => {
        if (isOpen) {
            setFeedback(null)
            setEmail(signature?.recipient_email || clientEmail || '')
            setRecipientName(signature?.recipient_name || clientName || '')
            if (signature?.token && typeof window !== 'undefined') {
                setSignUrl(`${window.location.origin}/signer/${signature.token}`)
            } else {
                setSignUrl('')
            }
        }
    }, [isOpen, signature, clientEmail, clientName])

    const handleGenerate = async (sendEmail: boolean, regenerate = false) => {
        if (signature?.status === 'signed') return
        setLoading(true)
        setFeedback(null)

        try {
            if (onBeforeSend) {
                await onBeforeSend()
            }

            const res = await createSignatureRequest({
                devisId,
                recipientEmail: email,
                recipientName,
                sendEmail,
                regenerate,
            })

            if (!res.success) {
                setFeedback({ type: 'error', text: res.error || 'Erreur lors de la création du lien.' })
            } else {
                const url =
                    res.url ||
                    (res.token && typeof window !== 'undefined'
                        ? `${window.location.origin}/signer/${res.token}`
                        : '')
                setSignUrl(url)
                if (res.token) onSignatureUpdated?.(res.token, url)

                if (sendEmail) {
                    if (res.emailSent) {
                        setFeedback({
                            type: 'success',
                            text: `Lien de signature envoyé par email à ${email} !`,
                        })
                    } else if (res.simulated) {
                        setFeedback({
                            type: 'success',
                            text: 'Lien généré (mode simulation locale sans RESEND_API_KEY). Copiez le lien ci-dessous pour tester !',
                        })
                    } else if (res.error) {
                        setFeedback({ type: 'error', text: res.error })
                    }
                } else {
                    setFeedback({
                        type: 'success',
                        text: regenerate
                            ? 'Nouveau lien de signature généré (l’ancien est invalidé).'
                            : 'Lien de signature prêt à être partagé.',
                    })
                }
            }
        } catch (err: any) {
            setFeedback({ type: 'error', text: err?.message || 'Erreur inattendue' })
        } finally {
            setLoading(false)
        }
    }

    const handleCopy = () => {
        if (!signUrl) return
        navigator.clipboard.writeText(signUrl)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
    }

    const isSigned = signature?.status === 'signed'

    return (
        <AnimatePresence>
            {isOpen && (
                <div
                    className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                    onClick={onClose}
                >
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 10 }}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white dark:bg-[#131B2A] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
                    >
                        {/* Header */}
                        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
                            <div className="flex items-center gap-3">
                                <div
                                    className={`p-2 rounded-xl ${
                                        isSigned
                                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                            : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                                    }`}
                                >
                                    {isSigned ? <CheckCircle2 size={18} /> : <PenTool size={18} />}
                                </div>
                                <div>
                                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                                        {isSigned
                                            ? 'Certificat de Signature Électronique'
                                            : 'Signature Électronique Client'}
                                    </h2>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        Devis {devisReference || ''} · Preuve horodatée SHA-256 + OTP
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={onClose}
                                className="p-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {/* Body */}
                        <div className="p-6 space-y-5">
                            {isSigned && signature ? (
                                <div className="space-y-4">
                                    <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 flex items-center gap-3">
                                        <ShieldCheck
                                            size={22}
                                            className="text-emerald-600 dark:text-emerald-400 shrink-0"
                                        />
                                        <div className="text-xs text-emerald-800 dark:text-emerald-200">
                                            <strong>Devis signé électroniquement</strong> — la signature et le cachet d&apos;intégrité sont automatiquement inclus dans vos exports PDF.
                                        </div>
                                    </div>

                                    {signature.signature_image && (
                                        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white p-4 flex flex-col items-center">
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                                                Signature du client
                                            </span>
                                            <img
                                                src={signature.signature_image}
                                                alt="Signature client"
                                                className="max-h-28 object-contain"
                                            />
                                        </div>
                                    )}

                                    <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                                        <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-white uppercase tracking-wider text-[10px]">
                                            <Lock size={12} className="text-emerald-500" />
                                            Dossier de preuve immuable
                                        </div>
                                        <p>
                                            <strong>Signataire :</strong> {signature.signer_name}
                                            {signature.signer_email ? ` (${signature.signer_email})` : ''}
                                        </p>
                                        {signature.signed_at && (
                                            <p>
                                                <strong>Horodatage :</strong>{' '}
                                                {new Date(signature.signed_at).toLocaleString('fr-FR')}
                                            </p>
                                        )}
                                        {signature.signer_ip && (
                                            <p>
                                                <strong>Adresse IP :</strong> {signature.signer_ip}
                                            </p>
                                        )}
                                        <p>
                                            <strong>Code OTP email :</strong>{' '}
                                            {signature.otp_verified
                                                ? 'Vérifié ✓'
                                                : 'Non demandé (Signature simple)'}
                                        </p>
                                        {signature.document_hash && (
                                            <p className="break-all">
                                                <strong>Empreinte SHA-256 :</strong>{' '}
                                                <code className="text-[10px] bg-white dark:bg-black/30 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                                                    {signature.document_hash}
                                                </code>
                                            </p>
                                        )}
                                    </div>

                                    {signUrl && (
                                        <a
                                            href={signUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                                        >
                                            <ExternalLink size={13} />
                                            Ouvrir la page de certificat client
                                        </a>
                                    )}
                                </div>
                            ) : (
                                <>
                                    {feedback && (
                                        <div
                                            className={`flex items-start gap-2 p-3 rounded-xl text-xs font-medium border ${
                                                feedback.type === 'success'
                                                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                                    : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                                            }`}
                                        >
                                            {feedback.type === 'success' ? (
                                                <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
                                            ) : (
                                                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                                            )}
                                            <span>{feedback.text}</span>
                                        </div>
                                    )}

                                    <div className="space-y-3">
                                        <div>
                                            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                                                Nom du destinataire
                                            </label>
                                            <input
                                                type="text"
                                                value={recipientName}
                                                onChange={(e) => setRecipientName(e.target.value)}
                                                placeholder="Nom du client ou syndic"
                                                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                                                Email du client
                                            </label>
                                            <input
                                                type="email"
                                                value={email}
                                                onChange={(e) => setEmail(e.target.value)}
                                                placeholder="client@exemple.fr"
                                                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                                            />
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap gap-2.5">
                                        <button
                                            type="button"
                                            disabled={loading}
                                            onClick={() => handleGenerate(true, false)}
                                            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/20 disabled:opacity-50 transition-all"
                                        >
                                            {loading ? (
                                                <Loader2 size={14} className="animate-spin" />
                                            ) : (
                                                <Send size={14} />
                                            )}
                                            Envoyer par email
                                        </button>
                                        <button
                                            type="button"
                                            disabled={loading}
                                            onClick={() => handleGenerate(false, false)}
                                            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold disabled:opacity-50 transition-colors"
                                        >
                                            Générer le lien seul
                                        </button>
                                    </div>

                                    {signUrl && (
                                        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                                            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                Lien de signature sécurisé (valable 30 jours)
                                            </label>
                                            <div className="flex items-center gap-2">
                                                <input
                                                    readOnly
                                                    value={signUrl}
                                                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-black/30 px-3 py-2 text-xs font-mono text-slate-700 dark:text-slate-300"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={handleCopy}
                                                    className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold flex items-center gap-1.5 shrink-0"
                                                >
                                                    {copied ? <Check size={13} /> : <Copy size={13} />}
                                                    {copied ? 'Copié' : 'Copier'}
                                                </button>
                                            </div>
                                            <div className="flex items-center justify-between pt-1">
                                                <a
                                                    href={signUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                                                >
                                                    <ExternalLink size={13} />
                                                    Ouvrir / Tester la page client
                                                </a>
                                                <button
                                                    type="button"
                                                    disabled={loading}
                                                    onClick={() => handleGenerate(false, true)}
                                                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                                                >
                                                    <RefreshCw size={12} />
                                                    Régénérer
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    )
}
