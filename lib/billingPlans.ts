export type PlanId = 'trial' | 'artisan' | 'pme' | 'entreprise'

export interface BillingPlan {
    id: PlanId
    name: string
    tagline: string
    priceMonthlyEur: number
    maxUsers: number
    stripePriceEnvKey?: string
    highlighted?: boolean
    features: string[]
}

export const BILLING_PLANS: BillingPlan[] = [
    {
        id: 'artisan',
        name: 'Artisan Solo',
        tagline: 'Idéal pour un artisan indépendant ou micro-entreprise BTP',
        priceMonthlyEur: 39,
        maxUsers: 2,
        stripePriceEnvKey: 'STRIPE_PRICE_ARTISAN',
        features: [
            'Devis & factures illimités (aperçu PDF temps réel)',
            'Signature électronique SHA-256 + OTP',
            'Attestations TVA réduite & export comptable CSV/FEC',
            'Jusqu’à 2 utilisateurs inclus',
        ],
    },
    {
        id: 'pme',
        name: 'PME BTP',
        tagline: 'Pour piloter vos équipes terrain, vos chantiers et votre trésorerie',
        priceMonthlyEur: 79,
        maxUsers: 10,
        stripePriceEnvKey: 'STRIPE_PRICE_PME',
        highlighted: true,
        features: [
            'Tout Artisan Solo + Situations de travaux & Avoirs',
            'Suivi de chantier en graphe & automatisations',
            'Planning hebdomadaire, Organigramme & Dépôt Photos mobile',
            'Permissions strictes par rôle (RBAC) jusqu’à 10 collaborateurs',
        ],
    },
    {
        id: 'entreprise',
        name: 'Entreprise',
        tagline: 'Multi-équipes, conducteurs de travaux et volume élevé',
        priceMonthlyEur: 149,
        maxUsers: 50,
        stripePriceEnvKey: 'STRIPE_PRICE_ENTREPRISE',
        features: [
            'Tout PME BTP sans limite de chantiers ni de stockage',
            'Jusqu’à 50 collaborateurs & hiérarchie multi-niveaux',
            'Support prioritaire & onboarding dédié',
            'Export comptable avancé & accompagnement migration',
        ],
    },
]
