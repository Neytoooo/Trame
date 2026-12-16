import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import type { PvReception, PvReserveItem } from '@/lib/pvReceptionTypes'
export type { PvReception, PvReserveItem } from '@/lib/pvReceptionTypes'

export function computePvHash(input: {
    chantier_id: string
    reference: string
    reception_date: string
    has_reserves: boolean
    reserves: PvReserveItem[]
    observations?: string | null
    client_name: string
    client_email: string
}): string {
    const canonical = {
        chantier_id: input.chantier_id,
        reference: input.reference,
        reception_date: input.reception_date,
        has_reserves: Boolean(input.has_reserves),
        reserves: (input.reserves || []).map((r) => ({
            description: (r.description || '').trim(),
            deadline_days: Number(r.deadline_days || 0),
        })),
        observations: (input.observations || '').trim(),
        client_name: input.client_name.trim(),
        client_email: input.client_email.trim().toLowerCase(),
    }
    return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex')
}

const DATA_DIR = path.join(process.cwd(), 'data')
const FILE_PATH = path.join(DATA_DIR, 'pv_receptions.json')

function readAll(): PvReception[] {
    try {
        if (!fs.existsSync(FILE_PATH)) return []
        const raw = fs.readFileSync(FILE_PATH, 'utf-8')
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed : []
    } catch {
        return []
    }
}

function writeAll(items: PvReception[]): void {
    try {
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })
        fs.writeFileSync(FILE_PATH, JSON.stringify(items, null, 2), 'utf-8')
    } catch {
        // ignore en environnement read-only
    }
}

export function getLocalPvReceptionsByChantier(chantierId: string): PvReception[] {
    return readAll()
        .filter((pv) => pv.chantier_id === chantierId)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
}

export function getLocalPvByToken(token: string): PvReception | null {
    return readAll().find((pv) => pv.token === token) || null
}

export function upsertLocalPvReception(pv: PvReception): PvReception {
    const all = readAll()
    const idx = all.findIndex((item) => item.id === pv.id || item.token === pv.token)
    if (idx >= 0) {
        all[idx] = { ...all[idx], ...pv, updated_at: new Date().toISOString() }
    } else {
        all.unshift(pv)
    }
    writeAll(all)
    return pv
}
