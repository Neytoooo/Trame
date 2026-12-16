'use client'

import { useEffect, useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/utils/supabase/client'
import KotaSignatureLogo from '@/components/ui/KotaSignatureLogo'

function MobileGoogleAuthContent() {
    const searchParams = useSearchParams()
    const handoffId = searchParams.get('handoff') || ''
    const [error, setError] = useState<string | null>(null)
    const [started, setStarted] = useState(false)

    const launchGoogleOAuth = async () => {
        if (!handoffId) {
            setError('Lien de connexion mobile invalide. Réessayez depuis KOTA Mobile.')
            return
        }

        setError(null)
        setStarted(true)

        // Sauvegarder aussi dans un cookie au cas où Supabase nettoie les query params
        document.cookie = `kota_mobile_handoff=${encodeURIComponent(handoffId)}; path=/; max-age=600; SameSite=Lax`

        const supabase = createClient()
        const origin = window.location.origin.replace('://0.0.0.0', '://localhost')
        const redirectTo = `${origin}/auth/callback?mobile_handoff=${encodeURIComponent(handoffId)}`

        const { error: oauthErr } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo,
                queryParams: {
                    prompt: 'select_account',
                },
            },
        })

        if (oauthErr) {
            setError(oauthErr.message || 'Impossible de démarrer la connexion Google.')
            setStarted(false)
        }
    }

    useEffect(() => {
        if (handoffId) {
            launchGoogleOAuth()
        } else {
            setError('Identifiant de session mobile manquant.')
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [handoffId])

    return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#070B12] p-6 text-white">
            <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0F1623] p-8 text-center shadow-2xl">
                <div className="mb-6 flex justify-center">
                    <KotaSignatureLogo showTagline={false} />
                </div>

                <h1 className="text-xl font-bold text-white">Connexion Google • KOTA Mobile</h1>
                <p className="mt-2 text-sm text-slate-400">
                    {error
                        ? 'Une erreur est survenue lors de la redirection.'
                        : 'Redirection sécurisée vers votre compte Google en cours…'}
                </p>

                {error ? (
                    <div className="mt-5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                        {error}
                    </div>
                ) : (
                    <div className="mt-6 flex justify-center">
                        <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
                    </div>
                )}

                <button
                    type="button"
                    onClick={launchGoogleOAuth}
                    disabled={started && !error}
                    className="mt-6 w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
                >
                    Continuer avec Google
                </button>
            </div>
        </div>
    )
}

export default function MobileGoogleAuthPage() {
    return (
        <Suspense
            fallback={
                <div className="flex min-h-screen items-center justify-center bg-[#070B12] text-white">
                    Chargement…
                </div>
            }
        >
            <MobileGoogleAuthContent />
        </Suspense>
    )
}
