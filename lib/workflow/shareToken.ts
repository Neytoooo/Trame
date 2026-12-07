import crypto from 'crypto'

function getSecret(): string {
    return (
        process.env.WORKFLOW_SHARE_SECRET ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
        'trame-dev-share-secret'
    )
}

/**
 * Generates a deterministic HMAC-SHA256 token for public read-only chantier tracking links,
 * salted with a revocable nonce stored on the chantier or play node.
 */
export function createShareToken(chantierId: string, nonce: string): string {
    return crypto
        .createHmac('sha256', getSecret())
        .update(`${chantierId}:${nonce}`)
        .digest('base64url')
        .slice(0, 32)
}

export function verifyShareToken(chantierId: string, nonce: string, candidate: string): boolean {
    if (!candidate || !nonce) return false
    const expected = createShareToken(chantierId, nonce)
    try {
        const a = Buffer.from(expected)
        const b = Buffer.from(candidate)
        if (a.length !== b.length) return false
        return crypto.timingSafeEqual(a, b)
    } catch {
        return false
    }
}
