import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { BILLING_PLANS, type PlanId } from '@/lib/billingPlans'

export const dynamic = 'force-dynamic'

function verifyStripeSignature(payload: string, sigHeader: string, secret: string): boolean {
    const parts = sigHeader.split(',').reduce<Record<string, string>>((acc, item) => {
        const [k, v] = item.split('=')
        if (k && v) acc[k.trim()] = v.trim()
        return acc
    }, {})

    const timestamp = parts.t
    const signature = parts.v1
    if (!timestamp || !signature) return false

    // Tolérance 5 minutes anti-rejeu
    const ageSec = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp))
    if (Number.isNaN(ageSec) || ageSec > 300) return false

    const signedPayload = `${timestamp}.${payload}`
    const expected = crypto
        .createHmac('sha256', secret)
        .update(signedPayload, 'utf8')
        .digest('hex')

    const a = Buffer.from(signature, 'utf8')
    const b = Buffer.from(expected, 'utf8')
    return a.length === b.length && crypto.timingSafeEqual(a, b)
}

/**
 * POST /api/billing/webhook
 * Synchronise automatiquement l'abonnement Stripe -> public.companies.
 * Nécessite STRIPE_WEBHOOK_SECRET et SUPABASE_SERVICE_ROLE_KEY.
 */
export async function POST(request: Request) {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

    if (!webhookSecret) {
        return NextResponse.json(
            { error: 'STRIPE_WEBHOOK_SECRET non configuré sur le serveur.' },
            { status: 503 }
        )
    }

    const rawBody = await request.text()
    const sigHeader = request.headers.get('stripe-signature') || ''

    if (!verifyStripeSignature(rawBody, sigHeader, webhookSecret)) {
        return NextResponse.json({ error: 'Signature Stripe invalide.' }, { status: 400 })
    }

    if (!supabaseUrl || !serviceRoleKey) {
        return NextResponse.json(
            { error: 'SUPABASE_SERVICE_ROLE_KEY requise pour traiter les webhooks Stripe.' },
            { status: 503 }
        )
    }

    let event: any
    try {
        event = JSON.parse(rawBody)
    } catch {
        return NextResponse.json({ error: 'JSON webhook invalide.' }, { status: 400 })
    }

    const admin = createAdminClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
    })

    const obj = event?.data?.object || {}

    try {
        if (event.type === 'checkout.session.completed') {
            const planId = (obj.metadata?.plan_id || 'pme') as PlanId
            const planDef = BILLING_PLANS.find((p) => p.id === planId)
            const companyId = obj.metadata?.company_id || null
            const userId = obj.metadata?.user_id || null

            const updatePayload = {
                plan: planId,
                subscription_status: 'active',
                max_users: planDef?.maxUsers || 10,
                stripe_customer_id: obj.customer || null,
                stripe_subscription_id: obj.subscription || null,
            }

            if (companyId) {
                await admin.from('companies').update(updatePayload).eq('id', companyId)
            } else if (userId) {
                await admin.from('companies').update(updatePayload).eq('owner_id', userId)
            }
        } else if (event.type === 'customer.subscription.updated') {
            const stripeSubId = obj.id
            const stripeCustomerId = obj.customer
            const status = obj.status || 'active'

            if (stripeSubId) {
                await admin
                    .from('companies')
                    .update({ subscription_status: status })
                    .eq('stripe_subscription_id', stripeSubId)
            } else if (stripeCustomerId) {
                await admin
                    .from('companies')
                    .update({ subscription_status: status })
                    .eq('stripe_customer_id', stripeCustomerId)
            }
        } else if (event.type === 'customer.subscription.deleted') {
            const stripeSubId = obj.id
            if (stripeSubId) {
                await admin
                    .from('companies')
                    .update({ subscription_status: 'canceled', max_users: 1 })
                    .eq('stripe_subscription_id', stripeSubId)
            }
        } else if (event.type === 'invoice.payment_failed') {
            const stripeCustomerId = obj.customer
            if (stripeCustomerId) {
                await admin
                    .from('companies')
                    .update({ subscription_status: 'past_due' })
                    .eq('stripe_customer_id', stripeCustomerId)
            }
        }

        return NextResponse.json({ received: true })
    } catch (err: any) {
        console.error('[Stripe Webhook Error]', err)
        return NextResponse.json(
            { error: err?.message || 'Erreur traitement webhook Stripe' },
            { status: 500 }
        )
    }
}
