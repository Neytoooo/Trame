import fs from 'fs'
import path from 'path'
import { revalidatePath } from 'next/cache'
import { DepotPhoto, DepotStats, DepotPhotoCategory } from '@/types/depot'
import { createClient } from '@/utils/supabase/server'
import { DEFAULT_COMPANY_ID, getCurrentCompanyId } from '@/lib/company'
import { getAppSupabaseClient, getCachedServerSession } from './serverAuthCache'
import { getMobileDevis } from './mobileDevisStore'

const DATA_DIR = path.join(process.cwd(), 'data')
const DEPOT_FILE = path.join(DATA_DIR, 'depot_photos.json')
const NOTIFS_FILE = path.join(DATA_DIR, 'mobile_notifications.json')
const UPLOADS_DIR = path.join(process.cwd(), 'public', 'uploads', 'depot')

function ensureDataDir() {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true })
    }
}

function ensureUploadsDir() {
    if (!fs.existsSync(UPLOADS_DIR)) {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true })
    }
}

export function saveBase64ImageToDisk(photoId: string, base64Data: string): string {
    try {
        ensureUploadsDir()
        const cleaned = base64Data.replace(/^data:image\/\w+;base64,/, '').trim()
        const buffer = Buffer.from(cleaned, 'base64')
        const fileName = `${photoId}.jpg`
        const filePath = path.join(UPLOADS_DIR, fileName)
        fs.writeFileSync(filePath, buffer)
        return `/uploads/depot/${fileName}`
    } catch (e) {
        console.error('Erreur sauvegarde image disque:', e)
        return base64Data
    }
}

/**
 * Résout le client Supabase et l'identifiant d'entreprise (tenant) actif.
 * Priorité : session utilisateur navigateur (Next.js cookies), puis fallback session mobile.
 */
async function resolveTenantContext(
    explicitCompanyId?: string | null,
    supabaseOverride?: any,
    userIdOverride?: string | null
): Promise<{
    supabase: any
    companyId: string | null
    userId: string | null
}> {
    let supabase: any = supabaseOverride || null
    let userId: string | null = userIdOverride || null
    let companyId: string | null = explicitCompanyId || null

    if (supabase && companyId) {
        return { supabase, companyId, userId }
    }

    if (!supabase) {
        try {
            const serverClient = await createClient()
            const {
                data: { user },
            } = await serverClient.auth.getUser()
            if (user) {
                supabase = serverClient
                if (!userId) userId = user.id
                if (!companyId) {
                    const resolved = await getCurrentCompanyId(serverClient)
                    companyId = resolved
                }
            }
        } catch {
            // Hors contexte cookies (ex: appel direct mobile API)
        }
    }

    if (!supabase) {
        supabase = getAppSupabaseClient()
        const cached = getCachedServerSession()
        if (!userId) userId = cached?.userId || null
        if (!companyId) {
            companyId = cached?.companyId || null
        }
    }

    return { supabase, companyId, userId }
}

// Système d'événements temps réel sans polling (Server-Sent Events) isolé par companyId
export type DepotEvent = {
    type: 'NEW_PHOTO' | 'UPDATE_PHOTO' | 'DELETE_PHOTO' | 'CONNECTED'
    companyId?: string | null
    photo?: DepotPhoto
    stats?: DepotStats
    deletedId?: string
}

type DepotSubscriber = {
    companyId: string | null
    cb: (data: DepotEvent) => void
}
const sseSubscribers = new Set<DepotSubscriber>()

export function subscribeToDepotEvents(
    cb: (data: DepotEvent) => void,
    companyId?: string | null
) {
    const sub: DepotSubscriber = { companyId: companyId || null, cb }
    sseSubscribers.add(sub)
    return () => {
        sseSubscribers.delete(sub)
    }
}

export function notifyDepotChange(
    photo: DepotPhoto,
    stats: DepotStats,
    type: 'NEW_PHOTO' | 'UPDATE_PHOTO' = 'NEW_PHOTO'
) {
    const targetCompany = photo.company_id || null
    for (const sub of sseSubscribers) {
        if (sub.companyId && targetCompany && sub.companyId !== targetCompany) continue
        try {
            sub.cb({ type, companyId: targetCompany, photo, stats })
        } catch {
            sseSubscribers.delete(sub)
        }
    }
}

export function notifyDepotDelete(
    deletedId: string,
    stats: DepotStats,
    companyId?: string | null
) {
    for (const sub of sseSubscribers) {
        if (sub.companyId && companyId && sub.companyId !== companyId) continue
        try {
            sub.cb({ type: 'DELETE_PHOTO', companyId: companyId || null, deletedId, stats })
        } catch {
            sseSubscribers.delete(sub)
        }
    }
}

export function getStoredDepotPhotos(companyId?: string | null): DepotPhoto[] {
    try {
        ensureDataDir()
        if (!fs.existsSync(DEPOT_FILE)) return []
        const raw = fs.readFileSync(DEPOT_FILE, 'utf8')
        const parsed = JSON.parse(raw)
        const all: DepotPhoto[] = Array.isArray(parsed) ? parsed : []
        if (!companyId) return all
        return all.filter((p) => p.company_id === companyId)
    } catch {
        return []
    }
}

function saveStoredDepotPhotos(photos: DepotPhoto[]) {
    try {
        ensureDataDir()
        fs.writeFileSync(DEPOT_FILE, JSON.stringify(photos.slice(0, 500), null, 2), 'utf8')
    } catch (err) {
        console.error('Erreur écriture depot_photos.json:', err)
    }
}

/**
 * Récupère les photos du dépôt STRICTEMENT isolées pour l'entreprise connectée.
 */
export async function getDepotPhotos(filters?: {
    devis_reference?: string
    category?: string
    search?: string
    companyId?: string | null
    supabase?: any
}): Promise<DepotPhoto[]> {
    const { supabase, companyId } = await resolveTenantContext(
        filters?.companyId,
        filters?.supabase
    )
    if (!companyId) return []

    let dbPhotos: DepotPhoto[] = []

    try {
        let query = supabase
            .from('depot_photos')
            .select('*')
            .eq('company_id', companyId)
            .order('created_at', { ascending: false })
            .limit(100)

        if (filters?.devis_reference) {
            query = query.ilike('devis_reference', `%${filters.devis_reference.trim()}%`)
        }
        if (filters?.category && filters.category !== 'all') {
            query = query.eq('category', filters.category)
        }

        const { data } = await query
        if (data) {
            dbPhotos = data as DepotPhoto[]
        }
    } catch {
        // Fallback local filtré par companyId ci-dessous
    }

    const localPhotos = getStoredDepotPhotos(companyId)

    // Fusion sans doublon par id (uniquement pour CETTE entreprise)
    const seenIds = new Set(dbPhotos.map((p) => p.id))
    const merged = [...dbPhotos]

    for (const p of localPhotos) {
        if (!seenIds.has(p.id) && p.company_id === companyId) {
            merged.push(p)
        }
    }

    // Filtrage mémoire
    let filtered = merged

    if (filters?.devis_reference && filters.devis_reference.trim()) {
        const refQuery = filters.devis_reference.trim().toLowerCase()
        filtered = filtered.filter((p) =>
            p.devis_reference?.toLowerCase().includes(refQuery)
        )
    }

    if (filters?.category && filters.category !== 'all') {
        filtered = filtered.filter((p) => p.category === filters.category)
    }

    if (filters?.search && filters.search.trim()) {
        const q = filters.search.trim().toLowerCase()
        filtered = filtered.filter(
            (p) =>
                p.title?.toLowerCase().includes(q) ||
                p.notes?.toLowerCase().includes(q) ||
                p.chantier_name?.toLowerCase().includes(q) ||
                p.client_name?.toLowerCase().includes(q) ||
                p.devis_reference?.toLowerCase().includes(q)
        )
    }

    filtered.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )

    return filtered
}

/**
 * Récupère les métriques du Dépôt pour l'entreprise connectée
 */
export async function getDepotStats(
    companyId?: string | null,
    supabase?: any
): Promise<DepotStats> {
    const photos = await getDepotPhotos({ companyId, supabase })
    const linked = photos.filter((p) => Boolean(p.devis_reference?.trim()))
    const uniqueRefs = new Set(linked.map((p) => p.devis_reference?.trim()))

    return {
        totalPhotos: photos.length,
        linkedToDevisCount: linked.length,
        uniqueDevisCount: uniqueRefs.size,
        lastUploadedAt: photos[0]?.created_at || null,
    }
}

/**
 * Recherche les informations d'un devis par sa référence (dans la même entreprise)
 */
export async function lookupDevisInfo(
    reference: string,
    explicitCompanyId?: string | null,
    supabaseOverride?: any
): Promise<{
    devisId: string | null
    reference: string
    chantierName: string
    clientName: string
    chantierId: string | null
}> {
    const cleanRef = reference.trim()
    if (!cleanRef) {
        return {
            devisId: null,
            reference: '',
            chantierName: 'Chantier',
            clientName: 'Client',
            chantierId: null,
        }
    }

    const { supabase, companyId } = await resolveTenantContext(
        explicitCompanyId,
        supabaseOverride
    )

    // 1. Chercher dans les devis mobiles récents de cette entreprise
    const mobileDevis = getMobileDevis(companyId)
    const foundMobile = mobileDevis.find(
        (d) =>
            d.reference.toLowerCase() === cleanRef.toLowerCase() ||
            d.id.toLowerCase() === cleanRef.toLowerCase()
    )

    if (foundMobile) {
        return {
            devisId: foundMobile.id,
            reference: foundMobile.reference,
            chantierName:
                foundMobile.chantiers?.name || foundMobile.name.replace(/^Devis\s+/, ''),
            clientName: foundMobile.chantiers?.clients?.name || 'Client',
            chantierId: foundMobile.chantier_id || null,
        }
    }

    // 2. Chercher dans Supabase pour cette entreprise
    try {
        let query = supabase
            .from('devis')
            .select(
                `
                id,
                reference,
                name,
                chantier_id,
                chantiers (
                    id,
                    name,
                    clients ( id, name )
                )
            `
            )
            .or(`reference.ilike.%${cleanRef}%,id.eq.${cleanRef}`)
            .limit(1)

        if (companyId) {
            query = query.eq('company_id', companyId)
        }

        const { data: dbDevis } = await query.maybeSingle()

        if (dbDevis) {
            return {
                devisId: dbDevis.id,
                reference: dbDevis.reference || cleanRef,
                chantierName: (dbDevis.chantiers as any)?.name || dbDevis.name,
                clientName: (dbDevis.chantiers as any)?.clients?.name || 'Client',
                chantierId: dbDevis.chantier_id || null,
            }
        }
    } catch {
        // Ignore
    }

    return {
        devisId: null,
        reference: cleanRef.toUpperCase(),
        chantierName: 'Chantier ' + cleanRef.toUpperCase(),
        clientName: 'Client',
        chantierId: null,
    }
}

/**
 * Ajoute une photo dans le Dépôt rattachée au vrai company_id de l'entreprise active
 */
export async function addDepotPhoto(params: {
    imageUrl: string
    thumbnailUrl?: string
    title?: string
    devisReference?: string
    category?: DepotPhotoCategory
    notes?: string
    deviceInfo?: string
    clientName?: string
    chantierName?: string
    companyId?: string | null
    userId?: string | null
    supabase?: any
}): Promise<{
    success: boolean
    photo: DepotPhoto
    error?: string
}> {
    ensureDataDir()

    const { supabase, companyId, userId } = await resolveTenantContext(
        params.companyId,
        params.supabase,
        params.userId
    )
    const resolvedCompanyId = companyId || DEFAULT_COMPANY_ID

    const now = new Date().toISOString()
    const photoId = `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

    // Auto-résolution du devis (scopé à l'entreprise)
    let devisId: string | null = null
    let resolvedRef = params.devisReference?.trim().toUpperCase() || null
    let chantierName = params.chantierName?.trim() || 'Chantier'
    let clientName = params.clientName?.trim() || 'Client'
    let chantierId: string | null = null

    if (resolvedRef) {
        const info = await lookupDevisInfo(resolvedRef, resolvedCompanyId, supabase)
        devisId = info.devisId
        resolvedRef = info.reference || resolvedRef
        if (info.chantierName && info.chantierName !== 'Chantier') chantierName = info.chantierName
        if (info.clientName && info.clientName !== 'Client') clientName = info.clientName
        chantierId = info.chantierId
    }

    // Si l'image est en base64, on l'écrit comme vrai fichier image dans public/uploads/depot
    let finalImageUrl = params.imageUrl
    if (finalImageUrl && (finalImageUrl.startsWith('data:') || finalImageUrl.length > 500)) {
        finalImageUrl = saveBase64ImageToDisk(photoId, finalImageUrl)
    }

    const newPhoto: DepotPhoto = {
        id: photoId,
        title:
            params.title?.trim() ||
            (resolvedRef ? `Photo Devis ${resolvedRef}` : 'Photo de chantier'),
        devis_id: devisId,
        devis_reference: resolvedRef,
        chantier_id: chantierId,
        chantier_name: chantierName,
        client_name: clientName,
        category: params.category || 'constat',
        image_url: finalImageUrl,
        thumbnail_url: finalImageUrl,
        notes: params.notes?.trim() || '',
        device_info: params.deviceInfo || 'KOTA Web / Mobile',
        created_at: now,
        updated_at: now,
        company_id: resolvedCompanyId,
    }

    // 1. Sauvegarde locale taguée avec le vrai company_id
    const allLocal = getStoredDepotPhotos()
    allLocal.unshift(newPhoto)
    saveStoredDepotPhotos(allLocal)

    // Notification temps réel scopée à cette entreprise uniquement
    getDepotStats(resolvedCompanyId, supabase)
        .then((stats) => {
            notifyDepotChange(newPhoto, stats, 'NEW_PHOTO')
        })
        .catch(() => {})

    // 2. Synchronisation Supabase avec le vrai company_id
    try {
        const isValidUuid = (val: any) =>
            typeof val === 'string' &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)
        const safeDevisId = isValidUuid(newPhoto.devis_id) ? newPhoto.devis_id : null
        const safeChantierId = isValidUuid(newPhoto.chantier_id) ? newPhoto.chantier_id : null
        const safeCompanyId = isValidUuid(resolvedCompanyId) ? resolvedCompanyId : null

        const cloudImageUrl =
            params.imageUrl && params.imageUrl.startsWith('data:')
                ? params.imageUrl
                : newPhoto.image_url

        const { error: sbInsertError } = await supabase.from('depot_photos').insert({
            title: newPhoto.title,
            devis_id: safeDevisId,
            devis_reference: newPhoto.devis_reference,
            chantier_id: safeChantierId,
            chantier_name: newPhoto.chantier_name,
            client_name: newPhoto.client_name,
            category: newPhoto.category,
            image_url: cloudImageUrl,
            thumbnail_url: cloudImageUrl,
            notes: newPhoto.notes,
            device_info: newPhoto.device_info,
            company_id: safeCompanyId,
            created_by: userId,
        })
        if (sbInsertError) {
            console.error('Erreur insertion Supabase depot_photos:', sbInsertError)
        }
    } catch (sbErr) {
        console.warn('Sync Supabase depot_photos différée:', sbErr)
    }

    // 3. Notification dans Annonces Web (taguée company_id)
    if (resolvedRef) {
        try {
            const notifId = `notif-depot-${Date.now()}`
            const notif = {
                id: notifId,
                company_id: resolvedCompanyId,
                type: 'new_depot_photo',
                title: `Nouvelle photo au Dépôt (${resolvedRef})`,
                message: `Une photo de chantier a été ajoutée et rattachée au devis ${resolvedRef} (${chantierName}).`,
                status: 'unread',
                created_at: now,
                data: {
                    devis_reference: resolvedRef,
                    photo_id: photoId,
                    url: `/dashboard/depot?devis=${encodeURIComponent(resolvedRef)}`,
                },
            }

            if (fs.existsSync(NOTIFS_FILE)) {
                const notifs = JSON.parse(fs.readFileSync(NOTIFS_FILE, 'utf8') || '[]')
                notifs.unshift(notif)
                fs.writeFileSync(NOTIFS_FILE, JSON.stringify(notifs.slice(0, 50), null, 2), 'utf8')
            }
        } catch {
            // Non-bloquant
        }
    }

    try {
        revalidatePath('/dashboard/depot')
        revalidatePath('/dashboard/devis')
    } catch {
        // Ignore
    }

    return {
        success: true,
        photo: newPhoto,
    }
}

/**
 * Mise à jour d'une photo du Dépôt (scopée à l'entreprise active)
 */
export async function updateDepotPhoto(
    id: string,
    updates: {
        devisReference?: string | null
        title?: string
        notes?: string
        category?: DepotPhotoCategory
    },
    explicitCompanyId?: string | null,
    supabaseOverride?: any
): Promise<{ success: boolean; photo?: DepotPhoto }> {
    const { supabase, companyId } = await resolveTenantContext(
        explicitCompanyId,
        supabaseOverride
    )
    const allLocal = getStoredDepotPhotos()
    const index = allLocal.findIndex(
        (p) => p.id === id && (!companyId || p.company_id === companyId)
    )

    let target: DepotPhoto | null = index !== -1 ? allLocal[index] : null

    // Si la photo provient uniquement de Supabase, la charger depuis Supabase
    if (!target) {
        try {
            let q = supabase.from('depot_photos').select('*').eq('id', id)
            if (companyId) q = q.eq('company_id', companyId)
            const { data } = await q.maybeSingle()
            if (data) target = data as DepotPhoto
        } catch {
            // ignore
        }
    }

    if (!target) {
        return { success: false }
    }

    let devisId = target.devis_id
    let devisRef = target.devis_reference
    let chantierName = target.chantier_name
    let clientName = target.client_name

    if (updates.devisReference !== undefined) {
        if (updates.devisReference && updates.devisReference.trim()) {
            const info = await lookupDevisInfo(updates.devisReference, companyId)
            devisId = info.devisId
            devisRef = info.reference
            if (info.chantierName && info.chantierName !== 'Chantier') chantierName = info.chantierName
            if (info.clientName && info.clientName !== 'Client') clientName = info.clientName
        } else {
            devisId = null
            devisRef = null
        }
    }

    const updatedPhoto: DepotPhoto = {
        ...target,
        title: updates.title !== undefined ? updates.title : target.title,
        notes: updates.notes !== undefined ? updates.notes : target.notes,
        category: updates.category || target.category,
        devis_id: devisId,
        devis_reference: devisRef,
        chantier_name: chantierName,
        client_name: clientName,
        updated_at: new Date().toISOString(),
    }

    if (index !== -1) {
        allLocal[index] = updatedPhoto
        saveStoredDepotPhotos(allLocal)
    }

    getDepotStats(companyId || updatedPhoto.company_id)
        .then((stats) => {
            notifyDepotChange(updatedPhoto, stats, 'UPDATE_PHOTO')
        })
        .catch(() => {})

    try {
        let q = supabase
            .from('depot_photos')
            .update({
                title: updatedPhoto.title,
                notes: updatedPhoto.notes,
                category: updatedPhoto.category,
                devis_id: updatedPhoto.devis_id,
                devis_reference: updatedPhoto.devis_reference,
                chantier_name: updatedPhoto.chantier_name,
                client_name: updatedPhoto.client_name,
                updated_at: updatedPhoto.updated_at,
            })
            .eq('id', id)
        if (companyId) q = q.eq('company_id', companyId)
        await q
    } catch {
        // Ignore
    }

    try {
        revalidatePath('/dashboard/depot')
    } catch {
        // Ignore
    }

    return { success: true, photo: updatedPhoto }
}

/**
 * Suppression d'une photo du Dépôt (scopée à l'entreprise active)
 */
export async function deleteDepotPhoto(
    id: string,
    explicitCompanyId?: string | null,
    supabaseOverride?: any
): Promise<boolean> {
    const { supabase, companyId } = await resolveTenantContext(
        explicitCompanyId,
        supabaseOverride
    )

    const allLocal = getStoredDepotPhotos()
    const updated = allLocal.filter(
        (p) => !(p.id === id && (!companyId || p.company_id === companyId))
    )
    saveStoredDepotPhotos(updated)

    getDepotStats(companyId)
        .then((stats) => {
            notifyDepotDelete(id, stats, companyId)
        })
        .catch(() => {})

    try {
        let q = supabase.from('depot_photos').delete().eq('id', id)
        if (companyId) q = q.eq('company_id', companyId)
        await q
    } catch {
        // Ignore
    }

    try {
        revalidatePath('/dashboard/depot')
    } catch {
        // Ignore
    }

    return true
}
