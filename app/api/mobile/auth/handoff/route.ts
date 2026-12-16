import { NextResponse } from 'next/server'
import {
    createMobileAuthHandoff,
    pollMobileAuthHandoff,
} from '@/lib/mobileAuthHandoff'

// POST /api/mobile/auth/handoff - Crée un ticket temporaire de connexion Google pour KOTA Mobile
export async function POST(request: Request) {
    try {
        const body = await request.json().catch(() => ({}))
        const record = createMobileAuthHandoff(body?.handoffId)
        return NextResponse.json({
            success: true,
            handoffId: record.id,
            expiresAt: record.expiresAt,
        })
    } catch (error: any) {
        return NextResponse.json(
            { success: false, error: error?.message || 'Erreur création ticket' },
            { status: 500 }
        )
    }
}

// GET /api/mobile/auth/handoff?id=... - Récupère la session une fois Google validé (usage unique)
export async function GET(request: Request) {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')

    if (!id) {
        return NextResponse.json(
            { success: false, status: 'error', error: 'Identifiant manquant' },
            { status: 400 }
        )
    }

    const record = pollMobileAuthHandoff(id)
    if (!record) {
        return NextResponse.json({
            success: true,
            status: 'pending',
        })
    }

    if (record.status === 'completed') {
        return NextResponse.json({
            success: true,
            status: 'completed',
            access_token: record.accessToken,
            refresh_token: record.refreshToken,
            user: record.user,
        })
    }

    if (record.status === 'error') {
        return NextResponse.json({
            success: false,
            status: 'error',
            error: record.error || "Échec de l'authentification Google.",
        })
    }

    return NextResponse.json({
        success: true,
        status: 'pending',
    })
}
