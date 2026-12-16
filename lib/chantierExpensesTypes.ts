export type ExpenseCategory =
    | 'materiaux'
    | 'fournisseur'
    | 'sous_traitance'
    | 'main_oeuvre'
    | 'location'
    | 'autre'

export interface ChantierExpense {
    id: string
    chantier_id: string
    company_id?: string | null
    category: ExpenseCategory
    label: string
    supplier_name?: string | null
    expense_date: string
    hours?: number | null
    hourly_rate?: number | null
    amount_ht: number
    notes?: string | null
    created_at: string
}

export const EXPENSE_CATEGORY_META: Record<
    ExpenseCategory,
    { label: string; color: string; bg: string }
> = {
    materiaux: { label: 'Matériaux', color: '#6366f1', bg: 'bg-indigo-500' },
    fournisseur: { label: 'Fournisseur', color: '#0ea5e9', bg: 'bg-sky-500' },
    sous_traitance: { label: 'Sous-traitance', color: '#f59e0b', bg: 'bg-amber-500' },
    main_oeuvre: { label: "Main-d'œuvre (Heures)", color: '#10b981', bg: 'bg-emerald-500' },
    location: { label: 'Location matériel', color: '#8b5cf6', bg: 'bg-violet-500' },
    autre: { label: 'Autres frais', color: '#64748b', bg: 'bg-slate-500' },
}
