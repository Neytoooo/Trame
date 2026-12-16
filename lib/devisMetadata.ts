export interface DevisBtpMetadata {
    metier?: string
    missionType?: string
    payeurName?: string
    payeurAddress?: string
    technicien?: string
    commercial?: string
    acomptePct?: number
}

const META_MARKER_REGEX = /\n?<!--TRAME_BTP_META:([\s\S]*?)-->/

export function stripDevisMetadataMarker(notes?: string | null): string {
    if (!notes) return ''
    return notes.replace(META_MARKER_REGEX, '').trim()
}

export function extractDevisBtpMetadata(devis: any): DevisBtpMetadata {
    if (!devis) return {}

    // 1. Colonne JSONB dédiée si la migration SQL est appliquée
    if (
        devis.btp_metadata &&
        typeof devis.btp_metadata === 'object' &&
        !Array.isArray(devis.btp_metadata) &&
        Object.keys(devis.btp_metadata).length > 0
    ) {
        return devis.btp_metadata as DevisBtpMetadata
    }

    // 2. Fallback transparent dans le champ notes si la colonne n'est pas encore créée
    if (typeof devis.notes === 'string') {
        const match = devis.notes.match(META_MARKER_REGEX)
        if (match && match[1]) {
            try {
                const parsed = JSON.parse(match[1])
                if (parsed && typeof parsed === 'object') {
                    return parsed as DevisBtpMetadata
                }
            } catch {
                // ignore malformed marker
            }
        }
    }

    return {}
}

export function mergeDevisMetadataIntoNotes(
    existingNotes: string | null | undefined,
    metadata: DevisBtpMetadata
): string {
    const cleanNotes = stripDevisMetadataMarker(existingNotes)
    const serialized = JSON.stringify(metadata)
    return cleanNotes
        ? `${cleanNotes}\n<!--TRAME_BTP_META:${serialized}-->`
        : `<!--TRAME_BTP_META:${serialized}-->`
}
