import fs from 'fs'
import path from 'path'
import crypto from 'crypto'

export interface MobileHandoffUser {
    id: string
    email: string
    fullName: string
    role: string
    companyId: string
    companyName: string
}

export interface MobileHandoffRecord {
    id: string
    status: 'pending' | 'completed' | 'error'
    accessToken?: string
    refreshToken?: string
    user?: MobileHandoffUser
    error?: string
    createdAt: number
    expiresAt: number
}

const TTL_MS = 5 * 60 * 1000 // 5 minutes
const HANDOFF_FILE = path.join(process.cwd(), 'data', 'mobile_auth_handoffs.json')

const globalStore = globalThis as unknown as {
    __kotaMobileAuthHandoffs?: Map<string, MobileHandoffRecord>
}

function getMemoryMap(): Map<string, MobileHandoffRecord> {
    if (!globalStore.__kotaMobileAuthHandoffs) {
        globalStore.__kotaMobileAuthHandoffs = new Map()
    }
    return globalStore.__kotaMobileAuthHandoffs
}

function readDiskRecords(): Record<string, MobileHandoffRecord> {
    try {
        if (!fs.existsSync(HANDOFF_FILE)) return {}
        const raw = fs.readFileSync(HANDOFF_FILE, 'utf8')
        const parsed = JSON.parse(raw)
        return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
        return {}
    }
}

function writeDiskRecords(records: Record<string, MobileHandoffRecord>) {
    try {
        const dir = path.dirname(HANDOFF_FILE)
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true })
        }
        const now = Date.now()
        const pruned: Record<string, MobileHandoffRecord> = {}
        for (const [k, v] of Object.entries(records)) {
            if (v && v.expiresAt > now) {
                pruned[k] = v
            }
        }
        fs.writeFileSync(HANDOFF_FILE, JSON.stringify(pruned), 'utf8')
    } catch {
        // Non-bloquant en environnement read-only
    }
}

function upsertRecord(record: MobileHandoffRecord) {
    const map = getMemoryMap()
    map.set(record.id, record)
    const disk = readDiskRecords()
    disk[record.id] = record
    writeDiskRecords(disk)
}

function deleteRecord(id: string) {
    const map = getMemoryMap()
    map.delete(id)
    const disk = readDiskRecords()
    if (disk[id]) {
        delete disk[id]
        writeDiskRecords(disk)
    }
}

function getRecord(id: string): MobileHandoffRecord | null {
    const now = Date.now()
    const map = getMemoryMap()
    let rec = map.get(id) || null

    if (!rec) {
        const disk = readDiskRecords()
        rec = disk[id] || null
        if (rec) {
            map.set(id, rec)
        }
    }

    if (!rec) return null
    if (rec.expiresAt <= now) {
        deleteRecord(id)
        return null
    }
    return rec
}

export function createMobileAuthHandoff(customId?: string): MobileHandoffRecord {
    const id =
        customId && /^[a-zA-Z0-9_-]{8,80}$/.test(customId)
            ? customId
            : `kh_${crypto.randomBytes(16).toString('hex')}`
    const now = Date.now()
    const record: MobileHandoffRecord = {
        id,
        status: 'pending',
        createdAt: now,
        expiresAt: now + TTL_MS,
    }
    upsertRecord(record)
    return record
}

export function completeMobileAuthHandoff(
    id: string,
    payload: {
        accessToken: string
        refreshToken: string
        user: MobileHandoffUser
    }
) {
    const now = Date.now()
    const record: MobileHandoffRecord = {
        id,
        status: 'completed',
        accessToken: payload.accessToken,
        refreshToken: payload.refreshToken,
        user: payload.user,
        createdAt: now,
        expiresAt: now + TTL_MS,
    }
    upsertRecord(record)
}

export function failMobileAuthHandoff(id: string, error: string) {
    const now = Date.now()
    const record: MobileHandoffRecord = {
        id,
        status: 'error',
        error,
        createdAt: now,
        expiresAt: now + TTL_MS,
    }
    upsertRecord(record)
}

export function pollMobileAuthHandoff(id: string): MobileHandoffRecord | null {
    const rec = getRecord(id)
    if (!rec) return null
    // Suppression immédiate après lecture si terminé ou en erreur (usage unique)
    if (rec.status === 'completed' || rec.status === 'error') {
        deleteRecord(id)
    }
    return rec
}
