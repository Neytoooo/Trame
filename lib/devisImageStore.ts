import fs from 'fs'
import path from 'path'
import { uploadImageCloudFirst } from './cloudMediaStorage'

/**
 * Crée une copie indépendante et permanente d'une photo pour un devis.
 * Utilise Supabase Storage en priorité (compatible Vercel/cloud) avec repli local en dev.
 */
export async function createDevisPhotoCopy(
    imageUrl: string,
    devisId: string
): Promise<string> {
    try {
        const safeDevisId = (devisId || 'devis').replace(/[^a-zA-Z0-9_-]/g, '_')
        let buffer: Buffer | null = null
        let contentType = 'image/jpeg'
        let ext = '.jpg'

        // 1. Fichier local sur le serveur (ex: /uploads/depot/photo-xyz.jpg)
        if (imageUrl.startsWith('/uploads/')) {
            const cleanRelative = imageUrl.replace(/^\//, '').replace(/\//g, path.sep)
            const sourcePath = path.join(process.cwd(), 'public', cleanRelative)
            if (fs.existsSync(sourcePath)) {
                buffer = fs.readFileSync(sourcePath)
                if (sourcePath.toLowerCase().endsWith('.png')) {
                    contentType = 'image/png'
                    ext = '.png'
                } else if (sourcePath.toLowerCase().endsWith('.webp')) {
                    contentType = 'image/webp'
                    ext = '.webp'
                }
            }
        }

        // 2. Image base64 dataURL
        if (!buffer && imageUrl.startsWith('data:image/')) {
            const mimeMatch = imageUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/)
            if (mimeMatch?.[1]) {
                contentType = mimeMatch[1]
                if (contentType.includes('png')) ext = '.png'
                else if (contentType.includes('webp')) ext = '.webp'
            }
            const cleaned = imageUrl.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').trim()
            buffer = Buffer.from(cleaned, 'base64')
        }

        // 3. URL distante HTTP/HTTPS (ex: Supabase Storage)
        if (!buffer && (imageUrl.startsWith('http://') || imageUrl.startsWith('https://'))) {
            try {
                const res = await fetch(imageUrl)
                if (res.ok) {
                    const ct = res.headers.get('content-type')
                    if (ct && ct.startsWith('image/')) {
                        contentType = ct.split(';')[0]
                        if (contentType.includes('png')) ext = '.png'
                        else if (contentType.includes('webp')) ext = '.webp'
                    }
                    buffer = Buffer.from(await res.arrayBuffer())
                }
            } catch {
                // fallback
            }
        }

        if (!buffer) return imageUrl

        const fileName = `devis-${safeDevisId}-${Date.now()}-${Math.random()
            .toString(36)
            .slice(2, 6)}${ext}`

        return await uploadImageCloudFirst({
            buffer,
            fileName,
            contentType,
            bucket: 'devis-media',
            localSubDir: 'devis',
        })
    } catch (e) {
        console.error('Erreur createDevisPhotoCopy:', e)
        return imageUrl
    }
}
