import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { getCurrentUserRoleAction } from '@/app/actions/users'
import { seedProBtpDataAction } from '@/app/actions/seed_pro_data'

export async function GET() {
    return NextResponse.json(
        { error: 'Méthode non autorisée. Utilisez POST en tant qu’administrateur.' },
        { status: 405 }
    )
}

export async function POST() {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user?.email) {
        return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
    }

    const roleInfo = await getCurrentUserRoleAction(user.email)
    if (!roleInfo.isAdmin) {
        return NextResponse.json(
            { error: 'Accès refusé : réservé aux administrateurs.' },
            { status: 403 }
        )
    }

    const res = await seedProBtpDataAction()
    return NextResponse.json(res)
}
