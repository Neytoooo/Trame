export interface CompanyLegalFields {
    tva_number?: string
    iban?: string
    bic?: string
    assurance_decennale?: string
    zone_geographique_assurance?: string
    legal_form?: string
}

const COMPANY_LEGAL_MARKER_REGEX = /\n?<!--TRAME_COMPANY_LEGAL:([\s\S]*?)-->/

export function stripCompanyLegalMarker(footerText?: string | null): string {
    if (!footerText) return ''
    return footerText.replace(COMPANY_LEGAL_MARKER_REGEX, '').trim()
}

export function extractCompanyLegalFields(company: any): CompanyLegalFields {
    if (!company) return {}

    let fallback: CompanyLegalFields = {}
    if (typeof company.footer_text === 'string') {
        const match = company.footer_text.match(COMPANY_LEGAL_MARKER_REGEX)
        if (match && match[1]) {
            try {
                const parsed = JSON.parse(match[1])
                if (parsed && typeof parsed === 'object') {
                    fallback = parsed as CompanyLegalFields
                }
            } catch {
                // ignore malformed marker
            }
        }
    }

    return {
        tva_number: company.tva_number ?? fallback.tva_number ?? '',
        iban: company.iban ?? fallback.iban ?? '',
        bic: company.bic ?? fallback.bic ?? '',
        assurance_decennale:
            company.assurance_decennale ?? fallback.assurance_decennale ?? '',
        zone_geographique_assurance:
            company.zone_geographique_assurance ??
            fallback.zone_geographique_assurance ??
            '',
        legal_form: company.legal_form ?? fallback.legal_form ?? '',
    }
}

export function mergeCompanyLegalIntoFooter(
    footerText: string | null | undefined,
    legal: CompanyLegalFields
): string {
    const cleanFooter = stripCompanyLegalMarker(footerText)
    const serialized = JSON.stringify(legal)
    return cleanFooter
        ? `${cleanFooter}\n<!--TRAME_COMPANY_LEGAL:${serialized}-->`
        : `<!--TRAME_COMPANY_LEGAL:${serialized}-->`
}

export function hydrateCompanySettings<T extends Record<string, any> | null>(
    company: T
): T {
    if (!company) return company
    const legal = extractCompanyLegalFields(company)
    return {
        ...company,
        ...legal,
        footer_text: stripCompanyLegalMarker(company.footer_text),
    } as T
}
