import fs from 'fs'
import path from 'path'
import type { AuthorizedUser, UserRole, UserAccessStatus } from '@/types/users'

const DATA_DIR = path.join(process.cwd(), 'data')
const FILE_PATH = path.join(DATA_DIR, 'authorized_users.json')

function ensureInitialized(): AuthorizedUser[] {
    try {
        if (!fs.existsSync(DATA_DIR)) {
            fs.mkdirSync(DATA_DIR, { recursive: true })
        }
        if (!fs.existsSync(FILE_PATH)) {
            fs.writeFileSync(FILE_PATH, '[]', 'utf-8')
            return []
        }
        const content = fs.readFileSync(FILE_PATH, 'utf-8')
        const parsed = JSON.parse(content)
        return Array.isArray(parsed) ? (parsed as AuthorizedUser[]) : []
    } catch (e) {
        console.error('Erreur lecture store authorized users:', e)
        return []
    }
}

function saveUsers(users: AuthorizedUser[]): void {
    try {
        if (!fs.existsSync(DATA_DIR)) {
            fs.mkdirSync(DATA_DIR, { recursive: true })
        }
        fs.writeFileSync(FILE_PATH, JSON.stringify(users, null, 2), 'utf-8')
    } catch (e) {
        console.error('Erreur écriture store authorized users:', e)
    }
}

export function getStoredUsers(): AuthorizedUser[] {
    return ensureInitialized()
}

export function getStoredUserByEmail(rawEmail: string): AuthorizedUser | null {
    const email = (rawEmail || '').trim().toLowerCase()
    if (!email) return null
    const users = ensureInitialized()
    return users.find((u) => u.email.toLowerCase() === email) || null
}

export function addStoredUser(user: {
    id?: string
    email: string
    role: UserRole
    first_name?: string | null
    last_name?: string | null
    phone?: string | null
    company_id?: string | null
    manager_id?: string | null
    status?: UserAccessStatus
    created_by?: string | null
    invited_at?: string | null
    last_login_at?: string | null
    created_at?: string
    updated_at?: string
}): AuthorizedUser {
    const users = ensureInitialized()
    const email = user.email.trim().toLowerCase()
    const existing = users.find((u) => u.email.toLowerCase() === email)
    if (existing) {
        existing.role = user.role
        existing.first_name = user.first_name || existing.first_name
        existing.last_name = user.last_name || existing.last_name
        existing.phone = user.phone || existing.phone
        if (user.company_id !== undefined) {
            existing.company_id = user.company_id
        }
        if (user.manager_id !== undefined) {
            existing.manager_id = user.manager_id
        }
        if (user.status) {
            existing.status = user.status
        }
        existing.updated_at = new Date().toISOString()
        saveUsers(users)
        return existing
    }

    const newUser: AuthorizedUser = {
        id: user.id || 'usr-' + Date.now(),
        email,
        role: user.role,
        first_name: user.first_name || null,
        last_name: user.last_name || null,
        phone: user.phone || null,
        status: user.status || 'invite',
        company_id: user.company_id || null,
        manager_id: user.manager_id !== undefined ? user.manager_id : null,
        created_by: user.created_by || null,
        invited_at: user.invited_at || new Date().toISOString(),
        last_login_at: user.last_login_at || null,
        created_at: user.created_at || new Date().toISOString(),
        updated_at: user.updated_at || new Date().toISOString(),
    }
    users.unshift(newUser)
    saveUsers(users)
    return newUser
}

export function updateStoredUserManager(identifier: string, newManagerId: string | null): boolean {
    const users = ensureInitialized()
    const user = users.find(
        (u) => u.id === identifier || u.email.toLowerCase() === identifier.toLowerCase()
    )
    if (!user) return false
    user.manager_id = newManagerId
    user.updated_at = new Date().toISOString()
    saveUsers(users)
    return true
}

export function recordStoredUserLogin(rawEmail: string): boolean {
    const email = (rawEmail || '').trim().toLowerCase()
    if (!email) return false
    const users = ensureInitialized()
    const user = users.find((u) => u.email.toLowerCase() === email)
    if (!user) return false

    const now = new Date().toISOString()
    user.last_login_at = now
    if (user.status === 'invite') {
        user.status = 'actif'
    }
    user.updated_at = now
    saveUsers(users)
    return true
}

export function updateStoredUserRole(identifier: string, newRole: UserRole): boolean {
    const users = ensureInitialized()
    const target = identifier.trim().toLowerCase()
    const user = users.find((u) => u.id === identifier || u.email.toLowerCase() === target)
    if (!user) return false
    user.role = newRole
    user.updated_at = new Date().toISOString()
    saveUsers(users)
    return true
}

export function updateStoredUserStatus(identifier: string, newStatus: UserAccessStatus): boolean {
    const users = ensureInitialized()
    const target = identifier.trim().toLowerCase()
    const user = users.find((u) => u.id === identifier || u.email.toLowerCase() === target)
    if (!user) return false
    user.status = newStatus
    user.updated_at = new Date().toISOString()
    saveUsers(users)
    return true
}

export function removeStoredUser(identifier: string): boolean {
    const users = ensureInitialized()
    const target = identifier.trim().toLowerCase()
    const filtered = users.filter(
        (u) => u.id !== identifier && u.email.toLowerCase() !== target
    )
    if (filtered.length === users.length) return false
    saveUsers(filtered)
    return true
}
