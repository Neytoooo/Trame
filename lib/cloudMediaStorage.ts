import fs from 'fs'
import path from 'path'
import { createClient } from '@/utils/supabase/server'

/**
 * Stocke une image de manière cloud-first (Supabase Storage) afin de garantir
 * la persistance en production serverless (Vercel), avec repli automatique
 * vers le disque local en développement ou dataURL si le filesystem est en lecture seule.
 */
export async function uploadImageCloudFirst(params: {
    buffer: Buffer
    fileName: string
    contentType?: string
    bucket?: string
    localSubDir?: string
}): Promise<string> {
    const contentType = params.contentType || 'image/jpeg'
    const primaryBucket = params.bucket || 'devis-media'
    const localSubDir = params.localSubDir || 'devis'

    // 1. Tentative cloud Supabase Storage (bucket dédié puis repli company-assets)
    try {
        const supabase = await createClient()
        for (const bucketName of [primaryBucket, 'company-assets']) {
            const objectPath = `${localSubDir}/${params.fileName}`
            const { error } = await supabase.storage
                .from(bucketName)
                .upload(objectPath, params.buffer, {
                    contentType,
                    upsert: true,
                })

            if (!error) {
                const {
                    data: { publicUrl },
                } = supabase.storage.from(bucketName).getPublicUrl(objectPath)
                if (publicUrl) return publicUrl
            }
        }
    } catch {
        // Fallback local si Storage indisponible ou bucket non configuré
    }

    // 2. Repli local disque (développement / serveur auto-hébergé)
    try {
        const uploadsDir = path.join(process.cwd(), 'public', 'uploads', localSubDir)
        if (!fs.existsSync(uploadsDir)) {
            fs.mkdirSync(uploadsDir, { recursive: true })
        }
        const targetPath = path.join(uploadsDir, params.fileName)
        fs.writeFileSync(targetPath, params.buffer)
        return `/uploads/${localSubDir}/${params.fileName}`
    } catch {
        // 3. Ultime repli (ex: environnement serverless read-only sans bucket configuré)
        return `data:${contentType};base64,${params.buffer.toString('base64')}`
    }
}
