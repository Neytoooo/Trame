export type PaymentMethod = 'virement' | 'cheque' | 'cb' | 'especes' | 'autre'

export interface FacturePayment {
    id: string
    date: string
    amount: number
    method: PaymentMethod
    note?: string
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
    virement: 'Virement bancaire',
    cheque: 'Chèque',
    cb: 'Carte bancaire',
    especes: 'Espèces',
    autre: 'Autre',
}

export function extractFacturePayments(facture: any): FacturePayment[] {
    if (!facture) return []
    if (Array.isArray(facture.payments)) {
        return facture.payments.filter(
            (p: any) => p && typeof p.amount === 'number' && p.amount > 0
        )
    }
    return []
}

export function computePaidTotal(payments: FacturePayment[]): number {
    return payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
}
