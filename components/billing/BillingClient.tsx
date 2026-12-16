'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
    AlertTriangle,
    ArrowLeft,
    Check,
    CheckCircle2,
    Clock,
    CreditCard,
    Loader2,
    ShieldCheck,
    Sparkles,
    Users,
} from 'lucide-react'
import { BILLING_PLANS, type PlanId } from '@/lib/billingPlans'

export interface SubscriptionSummary {
    companyName: string
    plan: PlanId
    subscriptionStatus: string
    trialEndsAt: string | null
    maxUsers: number
    activeUsersCount: number
    stripeConfigured: boolean
    hasStripeCustomer?: boolean
}

interface BillingClientProps {
    summary: SubscriptionSummary
    checkoutStatus?: string
    checkoutPlan?: string
}

const PLAN_LABELS: Record<string, string> = {
    trial: 'Essai gratuit (14 jours)',
    artisan: 'Artisan Solo',
    pme: 'PME BTP',
    entreprise: 'Entreprise',
}

export default function BillingClient({
    summary,
    checkoutStatus,
    checkoutPlan,
}: BillingClientProps) {
    const [loadingPlan, setLoadingPlan] = useState<PlanId | null>(null)
    const [openingPortal, setOpeningPortal] = useState(false)
    const [feedback, setFeedback] = useState<{ type: 'error' | 'info'; message: string } | null>(null)

    const handleOpenPortal = async () => {
        setOpeningPortal(true)
        setFeedback(null)
        try {
            const res = await fetch('/api/billing/portal', { method: 'POST' })
            const data = await res.json()
            if (res.ok && data?.url) {
                window.location.href = data.url
                return
            }
            setFeedback({
                type: data?.configured === false ? 'info' : 'error',
                message: data?.error || "Impossible d'ouvrir le portail de facturation Stripe.",
            })
        } catch (err: any) {
            setFeedback({ type: 'error', message: err?.message || 'Erreur réseau.' })
        } finally {
            setOpeningPortal(false)
        }
    }

    const trialDaysLeft = summary.trialEndsAt
        ? Math.max(
              0,
              Math.ceil((new Date(summary.trialEndsAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
          )
        : 14

    const usagePct = Math.min(
        100,
        Math.round((summary.activeUsersCount / Math.max(1, summary.maxUsers)) * 100)
    )

    const handleSelectPlan = async (planId: PlanId) => {
        setLoadingPlan(planId)
        setFeedback(null)

        try {
            const res = await fetch('/api/billing/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ planId }),
            })
            const data = await res.json()

            if (res.ok && data?.url) {
                window.location.href = data.url
                return
            }

            setFeedback({
                type: data?.configured === false ? 'info' : 'error',
                message:
                    data?.error ||
                    "Impossible d'initier la session de paiement Stripe pour le moment.",
            })
        } catch (err: any) {
            setFeedback({
                type: 'error',
                message: err?.message || 'Erreur réseau lors de la connexion à Stripe.',
            })
        } finally {
            setLoadingPlan(null)
        }
    }

    return (
        <div className="max-w-6xl mx-auto space-y-6 pb-12">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <Link
                        href="/dashboard/settings"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors mb-2"
                    >
                        <ArrowLeft size={13} />
                        Retour aux paramètres entreprise
                    </Link>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">
                            <CreditCard size={19} />
                        </span>
                        Abonnement & Offres SaaS
                    </h1>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                        Gérez le forfait de <strong>{summary.companyName}</strong>, votre quota d’utilisateurs et votre facturation Stripe.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                    {summary.hasStripeCustomer && (
                        <button
                            type="button"
                            onClick={handleOpenPortal}
                            disabled={openingPortal}
                            className="inline-flex items-center gap-2 rounded-full border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 px-3.5 py-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 transition-colors cursor-pointer disabled:opacity-50"
                        >
                            {openingPortal ? (
                                <Loader2 size={13} className="animate-spin" />
                            ) : (
                                <CreditCard size={13} />
                            )}
                            Gérer ma CB / Factures Stripe
                        </button>
                    )}
                    <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B2A] px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-xs">
                        <ShieldCheck size={14} className="text-emerald-500" />
                        Paiement sécurisé par Stripe
                    </div>
                </div>
            </div>

            {/* Retour Stripe Checkout */}
            {checkoutStatus === 'success' && (
                <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/30 p-4 text-emerald-800 dark:text-emerald-200">
                    <CheckCircle2 size={18} className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                    <div className="text-sm">
                        <p className="font-bold">Paiement confirmé — merci pour votre confiance !</p>
                        <p className="text-xs opacity-90 mt-0.5">
                            Votre souscription à l’offre{' '}
                            <strong>{PLAN_LABELS[checkoutPlan || ''] || checkoutPlan || 'choisie'}</strong> est enregistrée.
                        </p>
                    </div>
                </div>
            )}

            {checkoutStatus === 'cancelled' && (
                <div className="flex items-start gap-3 rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-4 text-amber-800 dark:text-amber-200">
                    <AlertTriangle size={18} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <p className="text-xs font-medium leading-relaxed">
                        La procédure de paiement a été annulée. Aucun montant n’a été débité — vous pouvez choisir une offre à tout moment ci-dessous.
                    </p>
                </div>
            )}

            {/* Statut actuel + Quota utilisateurs */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                Forfait actif
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-0.5 text-[11px] font-bold text-indigo-600 dark:text-indigo-300">
                                <Sparkles size={11} />
                                {summary.subscriptionStatus === 'trialing' ? 'En essai' : 'Actif'}
                            </span>
                        </div>
                        <p className="text-xl font-bold text-slate-900 dark:text-white">
                            {PLAN_LABELS[summary.plan] || summary.plan}
                        </p>
                        {summary.subscriptionStatus === 'trialing' && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                                <Clock size={13} className="text-amber-500" />
                                {trialDaysLeft > 0
                                    ? `${trialDaysLeft} jour${trialDaysLeft > 1 ? 's' : ''} restant${trialDaysLeft > 1 ? 's' : ''} d'essai gratuit sans engagement`
                                    : "Période d'essai terminée — sélectionnez une offre pour continuer"}
                            </p>
                        )}
                    </div>

                    {!summary.stripeConfigured && (
                        <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50/70 dark:bg-amber-950/20 px-3.5 py-2.5 text-[11px] text-amber-800 dark:text-amber-300 max-w-xs">
                            <p className="font-bold">Mode préparation Stripe</p>
                            <p className="mt-0.5 opacity-90">
                                Renseignez <code className="font-mono">STRIPE_SECRET_KEY</code> et les{' '}
                                <code className="font-mono">STRIPE_PRICE_*</code> dans <code className="font-mono">.env.local</code> pour activer l’encaissement réel.
                            </p>
                        </div>
                    )}
                </div>

                <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-5 shadow-xs flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                            <Users size={14} className="text-indigo-500" />
                            Collaborateurs actifs
                        </span>
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                            {summary.activeUsersCount} / {summary.maxUsers}
                        </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                            className={`h-full rounded-full transition-all ${
                                usagePct >= 90 ? 'bg-rose-500' : 'bg-indigo-600'
                            }`}
                            style={{ width: `${usagePct}%` }}
                        />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>{usagePct}% du quota utilisé</span>
                        <Link
                            href="/dashboard/utilisateurs"
                            className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                            Gérer l’équipe
                        </Link>
                    </div>
                </div>
            </div>

            {/* Feedback API Stripe */}
            {feedback && (
                <div
                    className={`flex items-start gap-3 rounded-2xl border p-4 text-xs leading-relaxed ${
                        feedback.type === 'info'
                            ? 'border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                            : 'border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                    }`}
                >
                    <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                    <p className="font-medium">{feedback.message}</p>
                </div>
            )}

            {/* Cartes des 3 offres SaaS */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {BILLING_PLANS.map((plan) => {
                    const isCurrent = summary.plan === plan.id && summary.subscriptionStatus === 'active'
                    const isLoading = loadingPlan === plan.id

                    return (
                        <div
                            key={plan.id}
                            className={`relative flex flex-col justify-between rounded-3xl border p-6 transition-all ${
                                plan.highlighted
                                    ? 'border-indigo-500/70 bg-white dark:bg-[#131B2A] shadow-xl shadow-indigo-500/10 ring-1 ring-indigo-500/20'
                                    : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#131B2A] shadow-xs'
                            }`}
                        >
                            {plan.highlighted && (
                                <span className="absolute -top-3 right-5 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white shadow-sm">
                                    Recommandé BTP
                                </span>
                            )}

                            <div>
                                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                                    {plan.name}
                                </h2>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 min-h-[32px]">
                                    {plan.tagline}
                                </p>

                                <div className="mt-5 pb-5 border-b border-slate-100 dark:border-slate-800 flex items-baseline gap-1">
                                    <span className="text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                                        {plan.priceMonthlyEur}€
                                    </span>
                                    <span className="text-xs font-medium text-slate-500">HT / mois</span>
                                </div>

                                <ul className="mt-5 space-y-2.5">
                                    {plan.features.map((feat) => (
                                        <li
                                            key={feat}
                                            className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300"
                                        >
                                            <Check
                                                size={15}
                                                className="shrink-0 mt-0.5 text-emerald-500"
                                            />
                                            <span>{feat}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>

                            <button
                                type="button"
                                disabled={isCurrent || loadingPlan !== null}
                                onClick={() => handleSelectPlan(plan.id)}
                                className={`mt-7 w-full flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                                    isCurrent
                                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                        : plan.highlighted
                                        ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25 hover:from-indigo-500 hover:to-violet-500'
                                        : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90'
                                }`}
                            >
                                {isLoading ? (
                                    <>
                                        <Loader2 size={15} className="animate-spin" />
                                        Redirection Stripe...
                                    </>
                                ) : isCurrent ? (
                                    <>
                                        <CheckCircle2 size={15} />
                                        Offre actuelle
                                    </>
                                ) : (
                                    <>Choisir {plan.name}</>
                                )}
                            </button>
                        </div>
                    )
                })}
            </div>

            {/* Mentions légales & résiliation */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0D1320] px-5 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                <span>
                    Sans engagement de durée — facturation mensuelle résiliable en 1 clic avant renouvellement.
                </span>
                <div className="flex items-center gap-4">
                    <Link href="/legal/cgu" className="hover:text-indigo-600 dark:hover:text-indigo-400 underline">
                        CGU
                    </Link>
                    <Link
                        href="/legal/confidentialite"
                        className="hover:text-indigo-600 dark:hover:text-indigo-400 underline"
                    >
                        RGPD & Confidentialité
                    </Link>
                </div>
            </div>
        </div>
    )
}
