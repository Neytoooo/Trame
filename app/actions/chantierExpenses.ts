'use server'

import crypto from 'crypto'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/utils/supabase/server'
import { getCurrentCompanyId } from '@/lib/company'
import {
    addLocalChantierExpense,
    deleteLocalChantierExpense,
    getLocalChantierExpenses,
    type ChantierExpense,
    type ExpenseCategory,
} from '@/lib/chantierExpensesStore'

export async function getChantierExpensesAction(chantierId: string): Promise<ChantierExpense[]> {
    if (!chantierId) return []
    const supabase = await createClient()

    try {
        const { data, error } = await supabase
            .from('chantier_expenses')
            .select('*')
            .eq('chantier_id', chantierId)
            .order('expense_date', { ascending: false })
            .order('created_at', { ascending: false })

        if (!error && Array.isArray(data)) {
            return data.map((row: any) => ({
                id: row.id,
                chantier_id: row.chantier_id,
                company_id: row.company_id || null,
                category: (row.category || 'autre') as ExpenseCategory,
                label: row.label || '',
                supplier_name: row.supplier_name || null,
                expense_date: row.expense_date || new Date().toISOString().slice(0, 10),
                hours: row.hours !== null && row.hours !== undefined ? Number(row.hours) : null,
                hourly_rate:
                    row.hourly_rate !== null && row.hourly_rate !== undefined
                        ? Number(row.hourly_rate)
                        : null,
                amount_ht: Number(row.amount_ht) || 0,
                notes: row.notes || null,
                created_at: row.created_at || new Date().toISOString(),
            }))
        }
    } catch {
        // fallback local store si migration pas encore exécutée
    }

    return getLocalChantierExpenses(chantierId)
}

export async function addChantierExpenseAction(input: {
    chantierId: string
    category: ExpenseCategory
    label: string
    supplierName?: string
    expenseDate?: string
    hours?: number | null
    hourlyRate?: number | null
    amountHt: number
    notes?: string
}): Promise<{ success: boolean; expense?: ChantierExpense; error?: string }> {
    const label = input.label?.trim()
    if (!input.chantierId || !label) {
        return { success: false, error: 'Veuillez renseigner un libellé pour la dépense.' }
    }

    const hours =
        input.hours !== undefined && input.hours !== null && !Number.isNaN(Number(input.hours))
            ? Number(input.hours)
            : null
    const hourlyRate =
        input.hourlyRate !== undefined &&
        input.hourlyRate !== null &&
        !Number.isNaN(Number(input.hourlyRate))
            ? Number(input.hourlyRate)
            : null

    let amountHt = Number(input.amountHt) || 0
    if (input.category === 'main_oeuvre' && hours && hourlyRate && amountHt <= 0) {
        amountHt = Math.round(hours * hourlyRate * 100) / 100
    }
    if (amountHt <= 0) {
        return { success: false, error: 'Le montant HT doit être supérieur à 0 €.' }
    }

    const expenseDate = input.expenseDate || new Date().toISOString().slice(0, 10)
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()
    const companyId = await getCurrentCompanyId().catch(() => null)

    const payload: Record<string, any> = {
        chantier_id: input.chantierId,
        category: input.category || 'materiaux',
        label,
        supplier_name: input.supplierName?.trim() || null,
        expense_date: expenseDate,
        hours,
        hourly_rate: hourlyRate,
        amount_ht: Math.round(amountHt * 100) / 100,
        notes: input.notes?.trim() || null,
        created_by: user?.id || null,
    }
    if (companyId) payload.company_id = companyId

    try {
        const { data, error } = await supabase
            .from('chantier_expenses')
            .insert(payload)
            .select('*')
            .single()

        if (!error && data) {
            revalidatePath(`/dashboard/chantiers/${input.chantierId}`)
            return {
                success: true,
                expense: {
                    ...data,
                    amount_ht: Number(data.amount_ht) || 0,
                    hours: data.hours !== null ? Number(data.hours) : null,
                    hourly_rate: data.hourly_rate !== null ? Number(data.hourly_rate) : null,
                } as ChantierExpense,
            }
        }
    } catch {
        // fallback local store ci-dessous
    }

    const localExpense: ChantierExpense = {
        id: crypto.randomUUID(),
        chantier_id: input.chantierId,
        company_id: companyId,
        category: input.category || 'materiaux',
        label,
        supplier_name: input.supplierName?.trim() || null,
        expense_date: expenseDate,
        hours,
        hourly_rate: hourlyRate,
        amount_ht: Math.round(amountHt * 100) / 100,
        notes: input.notes?.trim() || null,
        created_at: new Date().toISOString(),
    }
    addLocalChantierExpense(localExpense)
    revalidatePath(`/dashboard/chantiers/${input.chantierId}`)
    return { success: true, expense: localExpense }
}

export async function deleteChantierExpenseAction(
    id: string,
    chantierId: string
): Promise<{ success: boolean; error?: string }> {
    if (!id) return { success: false, error: 'Identifiant manquant.' }
    const supabase = await createClient()

    try {
        const { error } = await supabase.from('chantier_expenses').delete().eq('id', id)
        if (!error) {
            deleteLocalChantierExpense(id)
            revalidatePath(`/dashboard/chantiers/${chantierId}`)
            return { success: true }
        }
    } catch {
        // fallback local
    }

    deleteLocalChantierExpense(id)
    revalidatePath(`/dashboard/chantiers/${chantierId}`)
    return { success: true }
}
