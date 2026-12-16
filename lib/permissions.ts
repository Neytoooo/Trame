import type { UserRole } from '@/types/users'

export interface RolePermissions {
    canViewCompanyFinancials: boolean
    canViewMargins: boolean
    canAccessDevis: boolean
    canEditDevis: boolean
    canAccessFactures: boolean
    canManageFactures: boolean
    canAccessClients: boolean
    canAccessArticles: boolean
    canAccessEquipe: boolean
    canManageSettings: boolean
    canManageUsers: boolean
}

const ROLE_PERMISSIONS_MAP: Record<UserRole, RolePermissions> = {
    admin: {
        canViewCompanyFinancials: true,
        canViewMargins: true,
        canAccessDevis: true,
        canEditDevis: true,
        canAccessFactures: true,
        canManageFactures: true,
        canAccessClients: true,
        canAccessArticles: true,
        canAccessEquipe: true,
        canManageSettings: true,
        canManageUsers: true,
    },
    charge_affaires: {
        canViewCompanyFinancials: true,
        canViewMargins: true,
        canAccessDevis: true,
        canEditDevis: true,
        canAccessFactures: true,
        canManageFactures: true,
        canAccessClients: true,
        canAccessArticles: true,
        canAccessEquipe: true,
        canManageSettings: false,
        canManageUsers: false,
    },
    metreur: {
        canViewCompanyFinancials: false,
        canViewMargins: true,
        canAccessDevis: true,
        canEditDevis: true,
        canAccessFactures: false,
        canManageFactures: false,
        canAccessClients: true,
        canAccessArticles: true,
        canAccessEquipe: false,
        canManageSettings: false,
        canManageUsers: false,
    },
    conducteur_travaux: {
        canViewCompanyFinancials: false,
        canViewMargins: false,
        canAccessDevis: true,
        canEditDevis: false,
        canAccessFactures: true,
        canManageFactures: false,
        canAccessClients: true,
        canAccessArticles: true,
        canAccessEquipe: true,
        canManageSettings: false,
        canManageUsers: false,
    },
    chef_chantier: {
        canViewCompanyFinancials: false,
        canViewMargins: false,
        canAccessDevis: false,
        canEditDevis: false,
        canAccessFactures: false,
        canManageFactures: false,
        canAccessClients: false,
        canAccessArticles: false,
        canAccessEquipe: false,
        canManageSettings: false,
        canManageUsers: false,
    },
    comptabilite: {
        canViewCompanyFinancials: true,
        canViewMargins: true,
        canAccessDevis: true,
        canEditDevis: false,
        canAccessFactures: true,
        canManageFactures: true,
        canAccessClients: true,
        canAccessArticles: false,
        canAccessEquipe: false,
        canManageSettings: false,
        canManageUsers: false,
    },
}

export function getRolePermissions(role?: string | null): RolePermissions {
    if (!role) return ROLE_PERMISSIONS_MAP.admin
    return ROLE_PERMISSIONS_MAP[role as UserRole] || ROLE_PERMISSIONS_MAP.chef_chantier
}

export function canAccessNavRoute(role: string | undefined | null, href: string): boolean {
    const perms = getRolePermissions(role)
    if (href.startsWith('/dashboard/utilisateurs')) return perms.canManageUsers
    if (href.startsWith('/dashboard/settings')) return perms.canManageSettings
    if (href.startsWith('/dashboard/abonnement')) return perms.canManageSettings
    if (href.startsWith('/dashboard/factures')) return perms.canAccessFactures
    if (href.startsWith('/dashboard/devis')) return perms.canAccessDevis
    if (href.startsWith('/dashboard/clients')) return perms.canAccessClients
    if (href.startsWith('/dashboard/articles')) return perms.canAccessArticles
    if (href.startsWith('/dashboard/equipe')) return perms.canAccessEquipe
    // Dashboard, Chantiers, Dépôt, Planning, Tâches, Annonces accessibles à tous les rôles autorisés
    return true
}
