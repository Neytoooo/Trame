import { NextResponse } from 'next/server'
import { resolveMobileAuthContext } from '@/lib/mobileAuth'

// GET /api/mobile/auth/me - Vérifie le token KOTA Mobile et renvoie le profil + l'entreprise active
export async function GET(request: Request) {
    const auth = await resolveMobileAuthContext(request)

    if (!auth.authenticated) {
        return NextResponse.json(
            { success: false, error: auth.error },
            { status: auth.status }
        )
    }

    return NextResponse.json({
        success: true,
        user: {
            id: auth.userId,
            email: auth.email,
            fullName: auth.fullName,
            role: auth.role,
            companyId: auth.companyId,
            companyName: auth.companyName,
        },
    })
}
