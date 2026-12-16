'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    Building2,
    CheckCircle2,
    KeyRound,
    Loader2,
    MailCheck,
    RefreshCw,
    ShieldAlert,
    ShieldCheck,
    Sparkles,
    Users,
} from 'lucide-react'
import InteractiveDotGrid from '@/components/ui/InteractiveDotGrid'
import KotaSignatureLogo from '@/components/ui/KotaSignatureLogo'
import {
    requestSignupOtpAction,
    resendSignupOtpAction,
    verifySignupOtpAndCreateCompanyAction,
} from '@/app/actions/onboarding'

export default function SignupPage() {
    const router = useRouter()
    const [step, setStep] = useState<1 | 2 | 3>(1)

    // Étape 1 : Dirigeant
    const [firstName, setFirstName] = useState('')
    const [lastName, setLastName] = useState('')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')

    // Étape 2 : Entreprise
    const [companyName, setCompanyName] = useState('')
    const [siret, setSiret] = useState('')
    const [phone, setPhone] = useState('')
    const [acceptedTerms, setAcceptedTerms] = useState(false)

    // Étape 3 : Code à 6 chiffres
    const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', ''])
    const inputRefs = useRef<Array<HTMLInputElement | null>>([])

    const [loading, setLoading] = useState(false)
    const [resending, setResending] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [infoMessage, setInfoMessage] = useState<string | null>(null)
    const [supabaseConfirmNotice, setSupabaseConfirmNotice] = useState(false)

    const handleStep1Next = (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)

        if (!firstName.trim() || !lastName.trim()) {
            setError('Veuillez renseigner votre prénom et votre nom.')
            return
        }
        if (!email.trim() || !email.includes('@')) {
            setError('Veuillez saisir une adresse email professionnelle valide.')
            return
        }
        if (password.length < 8) {
            setError('Le mot de passe doit contenir au moins 8 caractères.')
            return
        }

        setStep(2)
    }

    const handleSendOtp = async (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)
        setInfoMessage(null)

        if (!companyName.trim()) {
            setError("Veuillez renseigner le nom de votre entreprise.")
            return
        }
        if (!acceptedTerms) {
            setError('Veuillez accepter les CGU et la Politique de confidentialité.')
            return
        }

        setLoading(true)
        try {
            const res = await requestSignupOtpAction({
                firstName,
                lastName,
                email,
                password,
                companyName,
                siret,
                phone,
                acceptedTerms,
            })

            if (!res.success) {
                setError(res.error || "Impossible d'envoyer le code de validation.")
                setLoading(false)
                return
            }

            setOtpDigits(['', '', '', '', '', ''])
            setInfoMessage(`Un code à 6 chiffres vient d’être envoyé à ${email.trim().toLowerCase()}.`)
            setStep(3)
            setLoading(false)
            setTimeout(() => inputRefs.current[0]?.focus(), 80)
        } catch (err: any) {
            setError(err?.message || "Erreur lors de l'envoi du code.")
            setLoading(false)
        }
    }

    const handleDigitChange = (index: number, value: string) => {
        const cleaned = value.replace(/\D/g, '')
        if (!cleaned) {
            const next = [...otpDigits]
            next[index] = ''
            setOtpDigits(next)
            return
        }

        // Support du copier-coller d'un code complet à 6 chiffres
        if (cleaned.length > 1) {
            const next = [...otpDigits]
            for (let i = 0; i < 6; i++) {
                next[i] = cleaned[i] || ''
            }
            setOtpDigits(next)
            const focusIdx = Math.min(cleaned.length, 5)
            inputRefs.current[focusIdx]?.focus()
            return
        }

        const next = [...otpDigits]
        next[index] = cleaned
        setOtpDigits(next)
        if (index < 5) {
            inputRefs.current[index + 1]?.focus()
        }
    }

    const handleDigitKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
            inputRefs.current[index - 1]?.focus()
        }
    }

    const handleVerifyOtp = async (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)
        setInfoMessage(null)

        const fullCode = otpDigits.join('')
        if (fullCode.length !== 6) {
            setError('Veuillez saisir les 6 chiffres du code reçu par email.')
            return
        }

        setLoading(true)
        try {
            const res = await verifySignupOtpAndCreateCompanyAction(fullCode)
            if (!res.success) {
                setError(res.error || 'Code incorrect ou expiré.')
                setLoading(false)
                return
            }

            if (res.readyToEnter) {
                router.refresh()
                router.push('/dashboard')
                return
            }

            // Cas où Supabase a encore son propre toggle "Confirm email" activé sans service_role
            setSupabaseConfirmNotice(true)
            setLoading(false)
        } catch (err: any) {
            setError(err?.message || 'Erreur lors de la validation du code.')
            setLoading(false)
        }
    }

    const handleResendOtp = async () => {
        setResending(true)
        setError(null)
        setInfoMessage(null)
        try {
            const res = await resendSignupOtpAction()
            if (res.success) {
                setOtpDigits(['', '', '', '', '', ''])
                setInfoMessage('Un nouveau code à 6 chiffres vient d’être renvoyé par email.')
                setTimeout(() => inputRefs.current[0]?.focus(), 80)
            } else {
                setError(res.error || 'Impossible de renvoyer un nouveau code.')
            }
        } catch (err: any) {
            setError(err?.message || 'Erreur lors du renvoi du code.')
        } finally {
            setResending(false)
        }
    }

    return (
        <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#060A10] p-4">
            <InteractiveDotGrid />

            <div className="relative z-10 grid w-full max-w-5xl grid-cols-1 overflow-hidden rounded-3xl border border-white/[0.08] shadow-[0_0_80px_rgba(0,0,0,0.6)] md:grid-cols-2 backdrop-blur-xs">
                {/* COLONNE GAUCHE : Proposition de valeur */}
                <div className="relative hidden flex-col justify-between bg-[#0B0F17]/95 p-10 md:flex border-r border-white/[0.04]">
                    <div>
                        <div className="mb-8">
                            <KotaSignatureLogo />
                        </div>

                        <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-[11px] font-semibold text-indigo-300 mb-5">
                            <Sparkles size={12} />
                            Essai gratuit 14 jours — Sans carte bancaire
                        </div>

                        <h1 className="text-3xl font-bold leading-[1.18] tracking-tight text-white">
                            Lancez votre espace <br />
                            <span className="bg-gradient-to-r from-blue-400 to-indigo-400 bg-clip-text text-transparent">
                                BTP en 2 minutes.
                            </span>
                        </h1>
                        <p className="mt-4 text-sm leading-relaxed text-gray-400">
                            Créez votre environnement multi-utilisateurs isolé : devis PDF temps réel,
                            signature électronique SHA-256, facturation conforme et suivi de chantier.
                        </p>
                    </div>

                    <div className="space-y-3 mt-8">
                        <div className="flex items-center gap-3.5 rounded-2xl border border-white/[0.07] bg-white/[0.04] p-3.5">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                                <CheckCircle2 size={17} />
                            </div>
                            <div>
                                <p className="text-xs font-semibold text-white">Validation simple par code à 6 chiffres</p>
                                <p className="text-[11px] text-gray-500">Reçu instantanément par email via Resend</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-3.5 rounded-2xl border border-white/[0.07] bg-white/[0.04] p-3.5">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-blue-400">
                                <Users size={17} />
                            </div>
                            <div>
                                <p className="text-xs font-semibold text-white">Équipe & permissions par rôle</p>
                                <p className="text-[11px] text-gray-500">Invitez métreurs, conducteurs, chefs de chantier et compta</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-3.5 rounded-2xl border border-white/[0.07] bg-white/[0.04] p-3.5">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
                                <ShieldCheck size={17} />
                            </div>
                            <div>
                                <p className="text-xs font-semibold text-white">Données isolées & RGPD</p>
                                <p className="text-[11px] text-gray-500">Espace dédié à votre société, résiliable à tout moment</p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* COLONNE DROITE : Formulaire d'inscription 3 étapes (avec code à 6 chiffres) */}
                <div className="flex flex-col justify-center bg-[#111827] p-8 md:p-11">
                    <div className="mb-6 flex items-center justify-center md:hidden">
                        <KotaSignatureLogo showTagline={false} />
                    </div>

                    {supabaseConfirmNotice ? (
                        <div className="text-center py-4 space-y-4 animate-in fade-in duration-300">
                            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                                <MailCheck size={28} />
                            </div>
                            <div>
                                <h2 className="text-xl font-bold text-white">Code validé & compte créé !</h2>
                                <p className="mt-2 text-xs text-gray-400 leading-relaxed">
                                    Votre code à 6 chiffres est validé et votre espace{' '}
                                    <span className="font-semibold text-white">{companyName}</span> est créé.
                                </p>
                            </div>
                            <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-left text-xs text-amber-200 leading-relaxed">
                                <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-400" />
                                <div>
                                    <strong>Dernier réglage Supabase :</strong> l’option{' '}
                                    <em>Confirm email</em> est encore activée dans Supabase Auth, ce qui bloque la
                                    connexion immédiate après notre code à 6 chiffres.
                                    <br />
                                    Désactivez <strong>Confirm email</strong> dans{' '}
                                    <em>Supabase → Authentication → Providers → Email</em> (ou ajoutez{' '}
                                    <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> dans{' '}
                                    <code className="font-mono">.env.local</code>) pour entrer instantanément après le
                                    code à 6 chiffres !
                                </div>
                            </div>
                            <Link
                                href="/"
                                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 transition hover:from-blue-500 hover:to-indigo-500"
                            >
                                Aller à la connexion
                                <ArrowRight size={16} />
                            </Link>
                        </div>
                    ) : (
                        <>
                            <div className="mb-6 flex items-center justify-between gap-2">
                                <div>
                                    <h2 className="text-2xl font-bold tracking-tight text-white">
                                        {step === 3 ? 'Vérifiez votre email' : 'Créer votre espace'}
                                    </h2>
                                    <p className="mt-1 text-xs text-gray-400">
                                        Étape {step} sur 3 —{' '}
                                        {step === 1
                                            ? 'Vos identifiants dirigeant'
                                            : step === 2
                                            ? 'Votre entreprise BTP'
                                            : 'Code de validation à 6 chiffres'}
                                    </p>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    {[1, 2, 3].map((s) => (
                                        <span
                                            key={s}
                                            className={`h-2 w-6 rounded-full transition-colors ${
                                                step >= s ? 'bg-indigo-500' : 'bg-white/10'
                                            }`}
                                        />
                                    ))}
                                </div>
                            </div>

                            {error && (
                                <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-500/20 bg-red-500/10 p-3.5 text-red-400 animate-in fade-in duration-200">
                                    <ShieldAlert className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                                    <p className="text-xs leading-relaxed font-medium">{error}</p>
                                </div>
                            )}

                            {infoMessage && (
                                <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3.5 text-emerald-300 animate-in fade-in duration-200">
                                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                                    <p className="text-xs leading-relaxed font-medium">{infoMessage}</p>
                                </div>
                            )}

                            {step === 1 && (
                                <form onSubmit={handleStep1Next} className="space-y-4">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                                                Prénom *
                                            </label>
                                            <input
                                                type="text"
                                                value={firstName}
                                                onChange={(e) => setFirstName(e.target.value)}
                                                required
                                                placeholder="Jean"
                                                className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-gray-600 outline-none transition focus:border-blue-500/60 focus:bg-white/[0.07] focus:ring-2 focus:ring-blue-500/20"
                                            />
                                        </div>
                                        <div>
                                            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                                                Nom *
                                            </label>
                                            <input
                                                type="text"
                                                value={lastName}
                                                onChange={(e) => setLastName(e.target.value)}
                                                required
                                                placeholder="Dupont"
                                                className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-gray-600 outline-none transition focus:border-blue-500/60 focus:bg-white/[0.07] focus:ring-2 focus:ring-blue-500/20"
                                            />
                                        </div>
                                    </div>

                                    <div>
                                        <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                                            Email professionnel *
                                        </label>
                                        <input
                                            type="email"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            required
                                            placeholder="contact@mon-entreprise-btp.fr"
                                            className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-gray-600 outline-none transition focus:border-blue-500/60 focus:bg-white/[0.07] focus:ring-2 focus:ring-blue-500/20"
                                        />
                                    </div>

                                    <div>
                                        <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                                            Mot de passe (8 caractères min.) *
                                        </label>
                                        <input
                                            type="password"
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            required
                                            minLength={8}
                                            placeholder="••••••••"
                                            className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-gray-600 outline-none transition focus:border-blue-500/60 focus:bg-white/[0.07] focus:ring-2 focus:ring-blue-500/20"
                                        />
                                    </div>

                                    <button
                                        type="submit"
                                        className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 transition-all hover:from-blue-500 hover:to-indigo-500 active:scale-[0.98] cursor-pointer"
                                    >
                                        Continuer vers l’entreprise
                                        <ArrowRight size={16} />
                                    </button>
                                </form>
                            )}

                            {step === 2 && (
                                <form onSubmit={handleSendOtp} className="space-y-4">
                                    <div>
                                        <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                                            Raison sociale / Nom de l’entreprise *
                                        </label>
                                        <div className="relative">
                                            <Building2
                                                size={15}
                                                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500"
                                            />
                                            <input
                                                type="text"
                                                value={companyName}
                                                onChange={(e) => setCompanyName(e.target.value)}
                                                required
                                                placeholder="Ex: Bâtiment & Rénovation SAS"
                                                className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder-gray-600 outline-none transition focus:border-blue-500/60 focus:bg-white/[0.07] focus:ring-2 focus:ring-blue-500/20"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                                                SIRET (optionnel)
                                            </label>
                                            <input
                                                type="text"
                                                value={siret}
                                                onChange={(e) => setSiret(e.target.value)}
                                                placeholder="123 456 789 00012"
                                                className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-gray-600 outline-none transition focus:border-blue-500/60 focus:bg-white/[0.07] focus:ring-2 focus:ring-blue-500/20"
                                            />
                                        </div>
                                        <div>
                                            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                                                Téléphone (optionnel)
                                            </label>
                                            <input
                                                type="tel"
                                                value={phone}
                                                onChange={(e) => setPhone(e.target.value)}
                                                placeholder="06 12 34 56 78"
                                                className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-gray-600 outline-none transition focus:border-blue-500/60 focus:bg-white/[0.07] focus:ring-2 focus:ring-blue-500/20"
                                            />
                                        </div>
                                    </div>

                                    <label className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={acceptedTerms}
                                            onChange={(e) => setAcceptedTerms(e.target.checked)}
                                            className="mt-0.5 h-4 w-4 rounded border-white/20 bg-white/10 text-indigo-500 focus:ring-indigo-500"
                                        />
                                        <span className="text-xs leading-relaxed text-gray-400">
                                            J’accepte les{' '}
                                            <Link
                                                href="/legal/cgu"
                                                target="_blank"
                                                className="text-indigo-400 underline hover:text-indigo-300"
                                            >
                                                Conditions Générales d’Utilisation
                                            </Link>{' '}
                                            et la{' '}
                                            <Link
                                                href="/legal/confidentialite"
                                                target="_blank"
                                                className="text-indigo-400 underline hover:text-indigo-300"
                                            >
                                                Politique de confidentialité (RGPD)
                                            </Link>
                                            .
                                        </span>
                                    </label>

                                    <div className="flex items-center gap-2.5 pt-1">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setError(null)
                                                setStep(1)
                                            }}
                                            disabled={loading}
                                            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.05] px-4 py-3 text-xs font-semibold text-gray-300 transition hover:bg-white/[0.1] cursor-pointer"
                                        >
                                            <ArrowLeft size={14} />
                                            Retour
                                        </button>
                                        <button
                                            type="submit"
                                            disabled={loading}
                                            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 transition-all hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 cursor-pointer"
                                        >
                                            {loading ? (
                                                <>
                                                    <Loader2 size={16} className="animate-spin" />
                                                    Envoi du code...
                                                </>
                                            ) : (
                                                <>
                                                    Recevoir mon code à 6 chiffres
                                                    <KeyRound size={15} />
                                                </>
                                            )}
                                        </button>
                                    </div>
                                </form>
                            )}

                            {step === 3 && (
                                <form onSubmit={handleVerifyOtp} className="space-y-5">
                                    <p className="text-xs leading-relaxed text-gray-400">
                                        Saisissez le code à 6 chiffres envoyé à{' '}
                                        <span className="font-semibold text-white">{email}</span> pour activer votre
                                        espace <span className="font-semibold text-indigo-300">{companyName}</span>.
                                    </p>

                                    <div className="flex items-center justify-between gap-2">
                                        {otpDigits.map((digit, idx) => (
                                            <input
                                                key={idx}
                                                ref={(el) => {
                                                    inputRefs.current[idx] = el
                                                }}
                                                type="text"
                                                inputMode="numeric"
                                                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                                                maxLength={6}
                                                value={digit}
                                                onChange={(e) => handleDigitChange(idx, e.target.value)}
                                                onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                                                className="h-13 w-full rounded-xl border border-white/[0.14] bg-white/[0.06] text-center font-mono text-2xl font-bold text-white outline-none transition focus:border-indigo-400 focus:bg-white/[0.1] focus:ring-2 focus:ring-indigo-500/30"
                                            />
                                        ))}
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={loading || otpDigits.join('').length !== 6}
                                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 transition-all hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 cursor-pointer"
                                    >
                                        {loading ? (
                                            <>
                                                <Loader2 size={16} className="animate-spin" />
                                                Vérification & création...
                                            </>
                                        ) : (
                                            <>
                                                Valider le code & créer mon espace
                                                <ArrowRight size={16} />
                                            </>
                                        )}
                                    </button>

                                    <div className="flex items-center justify-between gap-2 pt-1">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setError(null)
                                                setInfoMessage(null)
                                                setStep(2)
                                            }}
                                            className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-400 hover:text-white transition-colors cursor-pointer"
                                        >
                                            <ArrowLeft size={13} />
                                            Modifier l’email
                                        </button>

                                        <button
                                            type="button"
                                            onClick={handleResendOtp}
                                            disabled={resending}
                                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-400 hover:text-indigo-300 transition-colors disabled:opacity-50 cursor-pointer"
                                        >
                                            {resending ? (
                                                <Loader2 size={13} className="animate-spin" />
                                            ) : (
                                                <RefreshCw size={13} />
                                            )}
                                            {resending ? 'Envoi...' : 'Renvoyer un code'}
                                        </button>
                                    </div>
                                </form>
                            )}

                            <div className="mt-7 pt-5 border-t border-white/[0.08] text-center space-y-3">
                                <p className="text-xs text-gray-400">
                                    Vous avez déjà un compte ?{' '}
                                    <Link
                                        href="/"
                                        className="font-semibold text-indigo-400 hover:text-indigo-300 transition-colors"
                                    >
                                        Se connecter
                                    </Link>
                                </p>
                                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-gray-500">
                                    <Link href="/legal/mentions-legales" className="hover:text-gray-300 transition-colors">
                                        Mentions légales
                                    </Link>
                                    <span>·</span>
                                    <Link href="/legal/cgu" className="hover:text-gray-300 transition-colors">
                                        CGU
                                    </Link>
                                    <span>·</span>
                                    <Link href="/legal/confidentialite" className="hover:text-gray-300 transition-colors">
                                        Confidentialité
                                    </Link>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    )
}
