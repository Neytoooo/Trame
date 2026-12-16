export interface PvReserveItem {
    id: string
    description: string
    deadline_days: number
    resolved?: boolean
}

export interface PvReception {
    id: string
    chantier_id: string
    company_id?: string | null
    reference: string
    token: string
    status: 'draft' | 'pending' | 'signed'
    reception_date: string
    has_reserves: boolean
    reserves: PvReserveItem[]
    observations?: string | null
    client_name: string
    client_email: string
    document_hash: string
    otp_hash?: string | null
    otp_expires_at?: string | null
    otp_verified_at?: string | null
    signature_image?: string | null
    signed_at?: string | null
    signer_name?: string | null
    signer_ip?: string | null
    signer_user_agent?: string | null
    created_at: string
    updated_at: string
    // Contexte enrichi pour la page publique et le PDF
    chantier_name?: string
    chantier_address?: string
    company_name?: string
}
