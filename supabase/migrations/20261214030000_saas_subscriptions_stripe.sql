-- Migration: Fondation SaaS Abonnements & Stripe sur public.companies
ALTER TABLE public.companies
    ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'trial',
    ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL DEFAULT 'trialing',
    ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '14 days'),
    ADD COLUMN IF NOT EXISTS max_users INTEGER NOT NULL DEFAULT 5,
    ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT,
    ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT;
