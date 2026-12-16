import fs from 'fs'
import path from 'path'
import { StoredIntervention, formatDateKey, getMondayOfWeek } from '@/types/planning'

export type { StoredIntervention }
export { formatDateKey, getMondayOfWeek }

const DATA_DIR = path.join(process.cwd(), 'data')
const FILE_PATH = path.join(DATA_DIR, 'planning_interventions.json')

// Helper de conversion entre une ligne de base de données Supabase et StoredIntervention
export function mapDbRowToIntervention(row: any): StoredIntervention {
    return {
        id: String(row.id),
        title: row.title || 'Intervention',
        chantierName: row.chantier_name || row.chantierName || 'Chantier',
        clientName: row.client_name || row.clientName || 'Client',
        address: row.address || '',
        technicien: row.technicien || 'Technicien',
        zone: row.zone || 'Île-de-France',
        date: row.date,
        startTime: row.start_time || row.startTime || '08:00',
        endTime: row.end_time || row.endTime || '12:00',
        color: row.color || 'blue',
        status: row.status || 'planifie',
        notes: row.notes || '',
        chantier_id: row.chantier_id || null,
        client_id: row.client_id || null,
        user_id: row.user_id || null,
        company_id: row.company_id || undefined,
        created_at: row.created_at,
        updated_at: row.updated_at,
    }
}

function readAllInterventions(): StoredIntervention[] {
    try {
        if (!fs.existsSync(DATA_DIR)) {
            fs.mkdirSync(DATA_DIR, { recursive: true })
        }
        if (!fs.existsSync(FILE_PATH)) {
            try {
                fs.writeFileSync(FILE_PATH, '[]', 'utf-8')
            } catch {}
            return []
        }
        const data = fs.readFileSync(FILE_PATH, 'utf-8')
        const parsed = JSON.parse(data)
        return Array.isArray(parsed) ? (parsed as StoredIntervention[]) : []
    } catch (e) {
        console.error('Erreur lecture store planning:', e)
        return []
    }
}

function saveInterventions(items: StoredIntervention[]): void {
    try {
        if (!fs.existsSync(DATA_DIR)) {
            fs.mkdirSync(DATA_DIR, { recursive: true })
        }
        fs.writeFileSync(FILE_PATH, JSON.stringify(items, null, 2), 'utf-8')
    } catch (e) {
        console.warn('Ecriture planning_interventions.json locale ignoree:', e)
    }
}

export function getStoredInterventions(companyId?: string | null): StoredIntervention[] {
    const all = readAllInterventions()
    if (!companyId) return all
    return all.filter((i) => i.company_id === companyId)
}

export function addStoredIntervention(
    item: Omit<StoredIntervention, 'id' | 'created_at' | 'updated_at'> & { id?: string }
): StoredIntervention {
    const list = readAllInterventions()
    const now = new Date().toISOString()
    const newItem: StoredIntervention = {
        ...item,
        id: item.id || `int-${Date.now()}`,
        created_at: now,
        updated_at: now,
    }
    list.unshift(newItem)
    saveInterventions(list)
    return newItem
}

export function updateStoredInterventionStatus(
    id: string,
    status: 'planifie' | 'en_cours' | 'termine'
): StoredIntervention | null {
    const list = readAllInterventions()
    const found = list.find((i) => i.id === id)
    if (found) {
        found.status = status
        found.updated_at = new Date().toISOString()
        saveInterventions(list)
        return found
    }
    return null
}

export function deleteStoredIntervention(id: string): boolean {
    const list = readAllInterventions()
    const initialLen = list.length
    const filtered = list.filter((i) => i.id !== id)
    if (filtered.length !== initialLen) {
        saveInterventions(filtered)
        return true
    }
    return false
}
