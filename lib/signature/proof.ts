import crypto from 'crypto'

export function generateSignatureToken(): string {
    return crypto.randomBytes(24).toString('base64url')
}

export function generateOtpCode(): string {
    const num = crypto.randomInt(100000, 1000000)
    return String(num)
}

export function hashOtp(token: string, code: string): string {
    return crypto
        .createHash('sha256')
        .update(`${token}:${code.trim()}`)
        .digest('hex')
}

/**
 * Computes a deterministic SHA-256 fingerprint of a quote and its line items.
 * Proves that prices, quantities, and totals were not altered after signing.
 */
export function computeDevisHash(
    devis: {
        id: string
        reference?: string | null
        name?: string | null
        total_ht?: number | null
        total_ttc?: number | null
        notes?: string | null
    },
    items: Array<{
        description?: string | null
        quantity?: number | null
        unit?: string | null
        unit_price?: number | null
        tva?: number | null
        item_type?: string | null
        discount_pct?: number | null
    }>
): string {
    const canonical = {
        id: devis.id,
        reference: devis.reference || '',
        name: devis.name || '',
        total_ht: Number(devis.total_ht || 0).toFixed(2),
        total_ttc: Number(devis.total_ttc || 0).toFixed(2),
        notes: devis.notes || '',
        items: (items || []).map((it) => ({
            type: it.item_type || 'item',
            desc: (it.description || '').trim(),
            qty: Number(it.quantity || 0).toFixed(4),
            unit: it.unit || '',
            pu: Number(it.unit_price || 0).toFixed(2),
            tva: Number(it.tva ?? 20).toFixed(2),
            disc: Number(it.discount_pct || 0).toFixed(2),
        })),
    }

    return crypto
        .createHash('sha256')
        .update(JSON.stringify(canonical))
        .digest('hex')
}
