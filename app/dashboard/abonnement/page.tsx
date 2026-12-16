import { redirect } from 'next/navigation'
import { createClient, getCachedUser } from '@/utils/supabase/server'
import { getAuthorizedUsersAction, getCurrentUserRoleAction } from '@/app/actions/users'
import { getCompanySettings } from '@/app/actions/settings'
import { getRolePermissions } from '@/lib/permissions'
import type { PlanId } from '@/lib/billingPlans'
import BillingClient, { type SubscriptionSummary } from '@/components/billing/BillingClient'

export const dynamic = 'force-dynamic'

export default async function AbonnementPage({
    searchParams,
}: {
    searchParams: Promise<{ checkout?: string; plan?: string }>
}) {
    const user = await getCachedUser()
    if (!user?.email) redirect('/')

    const roleInfo = await getCurrentUserRoleAction(user.email)
    const perms = getRolePermissions(roleInfo.role)
    if (!perms.canManageSettings) {
        redirect('/dashboard')
    }

    const params = await searchParams
    const supabase = await createClient()

    const [settings, authorizedUsers] = await Promise.all([
        getCompanySettings(),
        getAuthorizedUsersAction(),
    ])

    let plan: PlanId = 'trial'
    let subscriptionStatus = 'trialing'
    let trialEndsAt: string | null = null
    let maxUsers = 5
    let hasStripeCustomer = false
    let companyName = settings?.name || 'Votre entreprise'

    try {
        const { data: comp, error } = await supabase
            .from('companies')
            .select('name, plan, subscription_status, trial_ends_at, max_users, stripe_customer_id')
            .eq('owner_id', user.id)
            .maybeSingle()

        if (!error && comp) {
            if (comp.name) companyName = comp.name
            if (comp.plan) plan = comp.plan as PlanId
            if (comp.subscription_status) subscriptionStatus = comp.subscription_status
            if (comp.trial_ends_at) trialEndsAt = comp.trial_ends_at
            if (typeof comp.max_users === 'number' && comp.max_users > 0) maxUsers = comp.max_users
            hasStripeCustomer = Boolean(comp.stripe_customer_id)
        } else if (error && (error.code === 'PGRST204' || error.code === '42703')) {
            // Migration Stripe non encore appliquée : lire uniquement le nom de la société
            const { data: baseComp } = await supabase
                .from('companies')
                .select('name')
                .eq('owner_id', user.id)
                .maybeSingle()
            if (baseComp?.name) companyName = baseComp.name
        }
    } catch {
        // Fallback gracieux si table companies absente
    }

    const usersList = authorizedUsers?.users || []
    const activeUsersCount = Math.max(
        1,
        usersList.filter((u) => u.status !== 'suspendu').length
    )

    const summary: SubscriptionSummary = {
        companyName,
        plan,
        subscriptionStatus,
        trialEndsAt,
        maxUsers,
        activeUsersCount,
        stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
        hasStripeCustomer,
    }

    return (
        <BillingClient
            summary={summary}
            checkoutStatus={params?.checkout}
            checkoutPlan={params?.plan}
        />
    )
}
