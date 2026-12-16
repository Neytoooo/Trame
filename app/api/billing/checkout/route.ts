import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { getURL } from '@/utils/getURL'
import { getCurrentCompanyId } from '@/lib/company'
import { BILLING_PLANS, type PlanId } from '@/lib/billingPlans'

export const dynamic = 'force-dynamic'

/**
 * POST /api/billing/checkout
 * Crée une session Stripe Checkout pour souscrire ou changer d'offre SaaS.
 * Nécessite STRIPE_SECRET_KEY et STRIPE_PRICE_<PLAN> dans les variables d'environnement.
 */
export async function POST(request: Request) {
    try {
        const supabase = await createClient()
        const {
            data: { user },
        } = await supabase.auth.getUser()

        if (!user) {
            return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
        }

        const body = await request.json()
        const planId = body?.planId as PlanId
        const plan = BILLING_PLANS.find((p) => p.id === planId)
        if (!plan) {
            return NextResponse.json({ error: 'Offre invalide' }, { status: 400 })
        }

        const stripeSecretKey = process.env.STRIPE_SECRET_KEY
        const priceId = plan.stripePriceEnvKey
            ? process.env[plan.stripePriceEnvKey]
            : undefined

        if (!stripeSecretKey || !priceId) {
            return NextResponse.json(
                {
                    configured: false,
                    error: `Stripe n'est pas encore configuré sur ce serveur (ajoutez STRIPE_SECRET_KEY et ${
                        plan.stripePriceEnvKey || 'STRIPE_PRICE_ID'
                    } dans .env.local).`,
                },
                { status: 503 }
            )
        }

        const baseUrl = getURL().replace(/\/$/, '')
        const companyId = await getCurrentCompanyId(supabase).catch(() => '')
        const formBody = new URLSearchParams({
            mode: 'subscription',
            'line_items[0][price]': priceId,
            'line_items[0][quantity]': '1',
            customer_email: user.email || '',
            success_url: `${baseUrl}/dashboard/abonnement?checkout=success&plan=${plan.id}`,
            cancel_url: `${baseUrl}/dashboard/abonnement?checkout=cancelled`,
            'metadata[user_id]': user.id,
            'metadata[company_id]': companyId || '',
            'metadata[plan_id]': plan.id,
        })

        const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${stripeSecretKey}`,
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: formBody.toString(),
        })

        const sessionData = await stripeRes.json()
        if (!stripeRes.ok || !sessionData.url) {
            return NextResponse.json(
                { error: sessionData?.error?.message || 'Erreur Stripe Checkout' },
                { status: 500 }
            )
        }

        return NextResponse.json({ configured: true, url: sessionData.url })
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || 'Erreur serveur Stripe' },
            { status: 500 }
        )
    }
}
