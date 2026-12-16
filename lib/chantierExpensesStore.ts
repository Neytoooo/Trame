import fs from 'fs'
import path from 'path'
import type { ChantierExpense, ExpenseCategory } from '@/lib/chantierExpensesTypes'
export { EXPENSE_CATEGORY_META, type ChantierExpense, type ExpenseCategory } from '@/lib/chantierExpensesTypes'

const DATA_DIR = path.join(process.cwd(), 'data')
const FILE_PATH = path.join(DATA_DIR, 'chantier_expenses.json')

function readAll(): ChantierExpense[] {
    try {
        if (!fs.existsSync(FILE_PATH)) return []
        const raw = fs.readFileSync(FILE_PATH, 'utf-8')
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed : []
    } catch {
        return []
    }
}

function writeAll(items: ChantierExpense[]): void {
    try {
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })
        fs.writeFileSync(FILE_PATH, JSON.stringify(items, null, 2), 'utf-8')
    } catch {
        // ignore en environnement read-only
    }
}

export function getLocalChantierExpenses(chantierId: string): ChantierExpense[] {
    return readAll()
        .filter((e) => e.chantier_id === chantierId)
        .sort((a, b) => new Date(b.expense_date).getTime() - new Date(a.expense_date).getTime())
}

export function addLocalChantierExpense(expense: ChantierExpense): ChantierExpense {
    const all = readAll()
    all.unshift(expense)
    writeAll(all)
    return expense
}

export function deleteLocalChantierExpense(id: string): boolean {
    const all = readAll()
    const next = all.filter((e) => e.id !== id)
    if (next.length === all.length) return false
    writeAll(next)
    return true
}
