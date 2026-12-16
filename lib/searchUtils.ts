export function normalizeSearchText(value: unknown): string {
    if (value === null || value === undefined) return ''
    return String(value)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim()
}

/**
 * Multi-word, accent-insensitive search across multiple fields.
 * Every token in `query` must match at least one of the provided fields.
 */
export function matchesMultiWordQuery(
    fields: Array<string | number | null | undefined>,
    query: string
): boolean {
    const normalizedQuery = normalizeSearchText(query)
    if (!normalizedQuery) return true

    const tokens = normalizedQuery.split(/\s+/).filter(Boolean)
    if (tokens.length === 0) return true

    const combined = fields
        .filter((f) => f !== null && f !== undefined && f !== '')
        .map((f) => normalizeSearchText(f))
        .join(' ')

    return tokens.every((token) => combined.includes(token))
}

export const DATE_RANGE_OPTIONS = [
    { label: 'Toutes les dates', value: 'all' },
    { label: '7 derniers jours', value: 'last_7_days' },
    { label: 'Ce mois-ci', value: 'this_month' },
    { label: 'Le mois dernier', value: 'last_month' },
    { label: '3 derniers mois', value: 'last_3_months' },
    { label: 'Cette année', value: 'this_year' },
]

export function isWithinDateRange(dateString: string | null | undefined, range: string): boolean {
    if (!range || range === 'all') return true
    if (!dateString) return false

    const date = new Date(dateString)
    if (Number.isNaN(date.getTime())) return false

    const now = new Date()

    if (range === 'today') {
        return (
            date.getDate() === now.getDate() &&
            date.getMonth() === now.getMonth() &&
            date.getFullYear() === now.getFullYear()
        )
    }
    if (range === 'last_7_days') {
        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
        return date >= sevenDaysAgo
    }
    if (range === 'this_month') {
        return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear()
    }
    if (range === 'last_month') {
        const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
        return (
            date.getMonth() === lastMonth.getMonth() &&
            date.getFullYear() === lastMonth.getFullYear()
        )
    }
    if (range === 'last_3_months') {
        const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, 1)
        return date >= threeMonthsAgo
    }
    if (range === 'this_year') {
        return date.getFullYear() === now.getFullYear()
    }
    return true
}

export const AMOUNT_RANGE_OPTIONS = [
    { label: 'Tous les montants', value: 'all' },
    { label: 'Moins de 1 000 €', value: 'lt_1000' },
    { label: '1 000 € – 5 000 €', value: '1000_5000' },
    { label: '5 000 € – 20 000 €', value: '5000_20000' },
    { label: 'Plus de 20 000 €', value: 'gt_20000' },
]

export function matchesAmountRange(amount: number, range: string): boolean {
    if (!range || range === 'all') return true
    const val = Number(amount) || 0
    switch (range) {
        case 'lt_1000':
            return val < 1000
        case '1000_5000':
            return val >= 1000 && val <= 5000
        case '5000_20000':
            return val > 5000 && val <= 20000
        case 'gt_20000':
            return val > 20000
        default:
            return true
    }
}

export const ARTICLE_PRICE_RANGE_OPTIONS = [
    { label: 'Tous les prix HT', value: 'all' },
    { label: 'Moins de 50 €', value: 'lt_50' },
    { label: '50 € – 200 €', value: '50_200' },
    { label: '200 € – 1 000 €', value: '200_1000' },
    { label: 'Plus de 1 000 €', value: 'gt_1000' },
]

export function matchesArticlePriceRange(price: number, range: string): boolean {
    if (!range || range === 'all') return true
    const val = Number(price) || 0
    switch (range) {
        case 'lt_50':
            return val < 50
        case '50_200':
            return val >= 50 && val <= 200
        case '200_1000':
            return val > 200 && val <= 1000
        case 'gt_1000':
            return val > 1000
        default:
            return true
    }
}
