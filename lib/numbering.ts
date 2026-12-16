import type { SupabaseClient } from '@supabase/supabase-js'

export type DocumentPrefix = 'DEV' | 'FAC' | 'AC' | 'AV'

/**
 * Génère un numéro séquentiel chronologique sans trou pour l'année en cours :
 * ex: FAC-2026-0001, FAC-2026-0002, AC-2026-0001, AV-2026-0001, DEV-2026-0001.
 */
export async function getNextSequentialReference(
    supabase: SupabaseClient,
    table: 'devis' | 'factures',
    prefix: DocumentPrefix,
    companyId?: string | null
): Promise<string> {
    const year = new Date().getFullYear()
    const pattern = `${prefix}-${year}-`

    let query = supabase
        .from(table)
        .select('reference')
        .ilike('reference', `${pattern}%`)

    if (companyId) {
        query = query.eq('company_id', companyId)
    }

    let { data, error } = await query

    // Fallback si la colonne company_id n'existe pas encore
    if (error && (error.code === 'PGRST204' || error.message?.includes('company_id'))) {
        const retry = await supabase
            .from(table)
            .select('reference')
            .ilike('reference', `${pattern}%`)
        data = retry.data
    }

    let maxNum = 0
    const regex = new RegExp(`^${prefix}-${year}-(\\d+)$`, 'i')
    for (const row of data || []) {
        const ref = String((row as any)?.reference || '').trim()
        const match = ref.match(regex)
        if (match && match[1]) {
            const parsed = parseInt(match[1], 10)
            // Ignorer d'anciens timestamps > 999999 pour ne pas sauter la séquence
            if (!Number.isNaN(parsed) && parsed < 100000 && parsed > maxNum) {
                maxNum = parsed
            }
        }
    }

    const nextSeq = String(maxNum + 1).padStart(4, '0')
    return `${pattern}${nextSeq}`
}
