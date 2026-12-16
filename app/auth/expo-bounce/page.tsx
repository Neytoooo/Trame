'use client'

import { useEffect } from 'react'

/**
 * Pont invisible 0ms pour Expo Go sur Wi-Fi local :
 * Supabase bloque les redirections directes vers des IP locales (ex: exp://192.168.x.x:8081).
 * Cette page reçoit le retour OAuth HTTPS (hash #access_token=... ou query ?code=...)
 * et renvoie immédiatement le navigateur intégré vers le schéma natif Expo Go (`exp://` / `kotamobile://`).
 */
export default function ExpoAuthBouncePage() {
    useEffect(() => {
        const params = new URLSearchParams(window.location.search)
        const target = params.get('to') || ''

        // Sécurité : n'autoriser que les schémas mobiles KOTA / Expo
        const isSafeMobileScheme =
            target.startsWith('exp://') ||
            target.startsWith('exps://') ||
            target.startsWith('kotamobile://')

        if (!isSafeMobileScheme) return

        // Conserver les éventuels paramètres OAuth (?code=..., ?error=...) sans dupliquer `to`
        params.delete('to')
        const remainingQuery = params.toString()
        const hash = window.location.hash || ''
        const separator = target.includes('?') ? '&' : '?'
        const finalUrl = `${target}${remainingQuery ? `${separator}${remainingQuery}` : ''}${hash}`

        window.location.replace(finalUrl)
    }, [])

    return (
        <div className="flex min-h-screen items-center justify-center bg-[#070B12] text-slate-400">
            <div className="flex flex-col items-center gap-3">
                <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#F6EBD7] border-t-transparent" />
                <p className="text-xs font-medium tracking-wide">Retour vers KOTA Mobile…</p>
            </div>
        </div>
    )
}
