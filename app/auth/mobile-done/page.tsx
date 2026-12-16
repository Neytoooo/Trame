'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { CheckCircle2, ShieldAlert } from 'lucide-react'
import KotaSignatureLogo from '@/components/ui/KotaSignatureLogo'

function MobileDoneContent() {
    const searchParams = useSearchParams()
    const status = searchParams.get('status') || 'ok'
    const company = searchParams.get('company') || ''
    const errorMsg = searchParams.get('message') || ''
    const isOk = status === 'ok'

    return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#070B12] p-6 text-white">
            <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0F1623] p-8 text-center shadow-2xl">
                <div className="mb-6 flex justify-center">
                    <KotaSignatureLogo showTagline={false} />
                </div>

                <div
                    className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border ${
                        isOk
                            ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400'
                            : 'border-red-500/30 bg-red-500/15 text-red-400'
                    }`}
                >
                    {isOk ? <CheckCircle2 size={32} /> : <ShieldAlert size={32} />}
                </div>

                <h1 className="mt-5 text-xl font-bold text-white">
                    {isOk ? 'Connexion réussie !' : 'Connexion refusée'}
                </h1>

                {isOk ? (
                    <>
                        <p className="mt-2 text-sm text-slate-300">
                            Votre compte Google est maintenant relié à{' '}
                            <span className="font-semibold text-[#F6EBD7]">
                                {company || 'votre entreprise KOTA'}
                            </span>
                            .
                        </p>
                        <div className="mt-5 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-4 text-xs leading-relaxed text-emerald-200">
                            Vous pouvez fermer cet onglet et revenir dans l&apos;application{' '}
                            <strong>KOTA Mobile</strong> : votre espace va s&apos;ouvrir automatiquement.
                        </div>
                    </>
                ) : (
                    <div className="mt-4 rounded-2xl border border-red-500/25 bg-red-500/10 p-4 text-xs leading-relaxed text-red-200">
                        {errorMsg || "Impossible de finaliser l'authentification Google."}
                    </div>
                )}
            </div>
        </div>
    )
}

export default function MobileDonePage() {
    return (
        <Suspense
            fallback={
                <div className="flex min-h-screen items-center justify-center bg-[#070B12] text-white">
                    Chargement…
                </div>
            }
        >
            <MobileDoneContent />
        </Suspense>
    )
}
