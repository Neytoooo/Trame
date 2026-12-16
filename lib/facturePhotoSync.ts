/**
 * Extrait la référence de devis potentielle depuis une référence de facture
 * (ex: "F-DEV-2026-1234" -> "DEV-2026-1234", "S1-DEV-2026-1234" -> "DEV-2026-1234", "AV-F-DEV-2026-1234" -> "DEV-2026-1234")
 */
export function extractSourceDevisRefFromFactureRef(ref?: string | null): string | null {
    if (!ref) return null
    let cleaned = ref.trim()
    cleaned = cleaned.replace(/^AV-/i, '')
    if (/^F-/i.test(cleaned)) {
        return cleaned.slice(2)
    }
    const sitMatch = cleaned.match(/^S\d+-(.+)$/i)
    if (sitMatch?.[1]) {
        return sitMatch[1]
    }
    return null
}

/**
 * Enrichit les lignes d'une facture avec les métadonnées photo/section issues du devis source
 * (assure la compatibilité même si la colonne `details` n'est pas encore migrée sur `factures_items`
 * ou pour les factures déjà générées avant la mise à jour).
 */
export function mergeDevisPhotosIntoFactureItems(
    factureItems: any[],
    devisItems: any[]
): any[] {
    if (!factureItems || factureItems.length === 0) return []

    // 1. Normaliser d'abord les métadonnées déjà présentes sur factures_items
    const normalized = factureItems.map((it) => {
        const d =
            it.details && typeof it.details === 'object' && !Array.isArray(it.details)
                ? it.details
                : {}
        const imgUrl = it.image_url || d.image_url || ''
        const isImg = it.item_type === 'image' || d.is_image === true || Boolean(imgUrl)
        const isSubSection = it.item_type === 'sub_section' || d.is_sub_section === true
        return {
            ...it,
            item_type: isImg
                ? 'image'
                : isSubSection
                ? 'sub_section'
                : it.item_type || 'item',
            image_url: imgUrl,
            caption: it.caption || d.caption || '',
            details: d,
        }
    })

    if (!devisItems || devisItems.length === 0) return normalized

    // Extraire les lignes photo du devis source
    const devisPhotoItems = devisItems
        .map((di, idx) => {
            const d =
                di.details && typeof di.details === 'object' && !Array.isArray(di.details)
                    ? di.details
                    : {}
            const imgUrl = di.image_url || d.image_url || ''
            const isImg =
                di.item_type === 'image' || d.is_image === true || Boolean(imgUrl)
            if (!isImg || !imgUrl) return null
            return {
                index: idx,
                description: (di.description || d.caption || '').trim(),
                image_url: imgUrl,
                caption: d.caption || di.description || 'Photo / Constat chantier',
                details: d,
            }
        })
        .filter(Boolean) as Array<{
        index: number
        description: string
        image_url: string
        caption: string
        details: any
    }>

    if (devisPhotoItems.length === 0) return normalized

    const usedPhotoIdx = new Set<number>()

    // 2. Associer chaque photo du devis à la ligne correspondante de la facture
    const merged = normalized.map((item, idx) => {
        if (item.image_url) return item

        const isZeroPriceLine =
            (Number(item.unit_price) || 0) === 0 && (Number(item.quantity) || 0) === 0
        if (!isZeroPriceLine) return item

        const itemDesc = (item.description || '').replace(/^Avoir\s+—\s+/i, '').trim()

        // Match prioritaire par description identique (ou même index dans le devis)
        const matchIdx = devisPhotoItems.findIndex(
            (p, pIdx) =>
                !usedPhotoIdx.has(pIdx) &&
                ((p.description &&
                    itemDesc &&
                    p.description.toLowerCase() === itemDesc.toLowerCase()) ||
                    p.index === idx)
        )

        if (matchIdx !== -1) {
            usedPhotoIdx.add(matchIdx)
            const photo = devisPhotoItems[matchIdx]
            return {
                ...item,
                item_type: 'image',
                image_url: photo.image_url,
                caption: photo.caption,
                details: {
                    ...item.details,
                    is_image: true,
                    image_url: photo.image_url,
                    caption: photo.caption,
                },
            }
        }

        return item
    })

    return merged
}
