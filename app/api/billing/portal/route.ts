import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { getURL } from '@/utils/getURL'
import { getCurrentCompanyId } from '@/lib/company'
import { getCurrentUserRoleAction } from '@/app/actions/users'
import { getRolePermissions } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

/**
 * POST /api/billing/portal
 * Ouvre le Portail Client Stripe (changement de CB, factures PDF Stripe, résiliation).
 */
export async function POST() {
    try {
        const supabase = await createClient()
        const {
            data: { user },
        } = await supabase.auth.getUser()

        if (!user?.email) {
            return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
        }

        const roleInfo = await getCurrentUserRoleAction(user.email)
        if (!getRolePermissions(roleInfo.role).canManageSettings) {
            return NextResponse.json({ error: 'Accès réservé à un administrateur' }, { status: 403 })
        }

        const stripeSecretKey = process.env.STRIPE_SECRET_KEY
        if (!stripeSecretKey) {
            return NextResponse.json(
                {
                    configured: false,
                    error: 'STRIPE_SECRET_KEY non configurée dans .env.local.',
                },
                { status: 503 }
            )
        }

        const companyId = await getCurrentCompanyId(supabase)
        const { data: comp } = await supabase
            .from('companies')
            .select('stripe_customer_id')
            .eq('id', companyId)
            .maybeSingle()

        if (!comp?.stripe_customer_id) {
            return NextResponse.json(
                {
                    error: 'Aucun profil client Stripe actif pour le moment. Souscrivez d’abord à une offre ci-dessous.',
                },
                { status: 400 }
            )
        }

        const baseUrl = getURL().replace(/\/$/, '')
        const formBody = new URLSearchParams({
            customer: comp.stripe_customer_id,
            return_url: `${baseUrl}/dashboard/abonnement`,
        })

        const stripeRes = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${stripeSecretKey}`,
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: formBody.toString(),
        })

        const data = await stripeRes.json()
        if (!stripeRes.ok || !data?.url) {
            return NextResponse.json(
                { error: data?.error?.message || 'Impossible de créer la session Portail Stripe.' },
                { status: 500 }
            )
        }

        return NextResponse.json({ url: data.url })
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || 'Erreur serveur Portail Stripe' },
            { status: 500 }
        )
    }
}
