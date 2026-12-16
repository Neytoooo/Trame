'use server'

import crypto from 'crypto'
import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { Resend } from 'resend'
import { createClient } from '@/utils/supabase/server'
import { getURL } from '@/utils/getURL'
import { getCurrentCompanyId } from '@/lib/company'
import { getCompanySettings } from '@/app/actions/settings'
import { generateOtpCode, generateSignatureToken, hashOtp } from '@/lib/signature/proof'
import {
    computePvHash,
    getLocalPvByToken,
    getLocalPvReceptionsByChantier,
    upsertLocalPvReception,
    type PvReception,
    type PvReserveItem,
} from '@/lib/pvReceptionStore'

function getResendClient(): Resend | null {
    const key = process.env.RESEND_API_KEY
    if (!key) return null
    return new Resend(key)
}

function getFromEmail(): string {
    return process.env.RESEND_FROM_EMAIL || 'Trame <onboarding@resend.dev>'
}

async function resolveOrigin(): Promise<string> {
    try {
        const hdrs = await headers()
        const origin = hdrs.get('origin')
        if (origin && origin.startsWith('http')) return origin.replace(/\/$/, '')
        const host = hdrs.get('x-forwarded-host') || hdrs.get('host')
        if (host) {
            const proto =
                hdrs.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https')
            return `${proto}://${host}`.replace(/\/$/, '')
        }
    } catch {
        // fallback
    }
    return getURL().replace(/\/$/, '')
}

export async function getChantierPvReceptionsAction(chantierId: string): Promise<PvReception[]> {
    if (!chantierId) return []
    const supabase = await createClient()

    try {
        const { data, error } = await supabase
            .from('pv_receptions')
            .select('*')
            .eq('chantier_id', chantierId)
            .order('created_at', { ascending: false })

        if (!error && Array.isArray(data)) {
            return data.map((row: any) => ({
                ...row,
                reserves: Array.isArray(row.reserves) ? row.reserves : [],
            })) as PvReception[]
        }
    } catch {
        // fallback local store
    }

    return getLocalPvReceptionsByChantier(chantierId)
}

export async function createPvReceptionAction(input: {
    chantierId: string
    chantierName: string
    chantierAddress?: string
    receptionDate: string
    hasReserves: boolean
    reserves: PvReserveItem[]
    observations?: string
    clientName: string
    clientEmail: string
    sendEmail?: boolean
}): Promise<{
    success: boolean
    pv?: PvReception
    signingUrl?: string
    emailSent?: boolean
    emailWarning?: string
    error?: string
}> {
    const clientName = input.clientName?.trim()
    const clientEmail = input.clientEmail?.trim().toLowerCase()
    if (!input.chantierId || !clientName || !clientEmail || !clientEmail.includes('@')) {
        return {
            success: false,
            error: 'Veuillez renseigner le nom et une adresse email valide pour le client.',
        }
    }

    const cleanReserves = input.hasReserves
        ? (input.reserves || [])
              .filter((r) => r.description?.trim())
              .map((r) => ({
                  id: r.id || crypto.randomUUID(),
                  description: r.description.trim(),
                  deadline_days: Math.max(1, Number(r.deadline_days) || 15),
                  resolved: Boolean(r.resolved),
              }))
        : []

    if (input.hasReserves && cleanReserves.length === 0) {
        return {
            success: false,
            error: 'Ajoutez au moins une réserve précise ou sélectionnez « Sans réserve ».',
        }
    }

    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()
    const companyId = await getCurrentCompanyId().catch(() => null)
    const companySettings = await getCompanySettings().catch(() => null)

    const existingList = await getChantierPvReceptionsAction(input.chantierId)
    const year = new Date().getFullYear()
    const seq = String(existingList.length + 1).padStart(4, '0')
    const reference = `PV-${year}-${seq}`
    const token = generateSignatureToken()
    const receptionDate = input.receptionDate || new Date().toISOString().slice(0, 10)

    const documentHash = computePvHash({
        chantier_id: input.chantierId,
        reference,
        reception_date: receptionDate,
        has_reserves: input.hasReserves,
        reserves: cleanReserves,
        observations: input.observations || '',
        client_name: clientName,
        client_email: clientEmail,
    })

    const nowIso = new Date().toISOString()
    let savedPv: PvReception | null = null

    try {
        const dbPayload: Record<string, any> = {
            chantier_id: input.chantierId,
            reference,
            token,
            status: 'pending',
            reception_date: receptionDate,
            has_reserves: input.hasReserves,
            reserves: cleanReserves,
            observations: input.observations?.trim() || null,
            client_name: clientName,
            client_email: clientEmail,
            document_hash: documentHash,
            created_by: user?.id || null,
        }
        if (companyId) dbPayload.company_id = companyId

        const { data, error } = await supabase
            .from('pv_receptions')
            .insert(dbPayload)
            .select('*')
            .single()

        if (!error && data) {
            savedPv = {
                ...data,
                reserves: Array.isArray(data.reserves) ? data.reserves : cleanReserves,
                chantier_name: input.chantierName,
                chantier_address: input.chantierAddress,
                company_name: companySettings?.name || undefined,
            } as PvReception
        }
    } catch {
        // fallback local store ci-dessous
    }

    if (!savedPv) {
        savedPv = {
            id: crypto.randomUUID(),
            chantier_id: input.chantierId,
            company_id: companyId,
            reference,
            token,
            status: 'pending',
            reception_date: receptionDate,
            has_reserves: input.hasReserves,
            reserves: cleanReserves,
            observations: input.observations?.trim() || null,
            client_name: clientName,
            client_email: clientEmail,
            document_hash: documentHash,
            created_at: nowIso,
            updated_at: nowIso,
            chantier_name: input.chantierName,
            chantier_address: input.chantierAddress,
            company_name: companySettings?.name || undefined,
        }
        upsertLocalPvReception(savedPv)
    } else {
        // Aussi miroir local pour la résolution publique si RLS/session diffère
        upsertLocalPvReception(savedPv)
    }

    const origin = await resolveOrigin()
    const signingUrl = `${origin}/reception/${token}`

    let emailSent = false
    let emailWarning: string | undefined

    if (input.sendEmail !== false) {
        const resend = getResendClient()
        if (!resend) {
            emailWarning = 'RESEND_API_KEY absente — partagez le lien manuellement.'
        } else {
            try {
                const { error: mailErr } = await resend.emails.send({
                    from: getFromEmail(),
                    to: [clientEmail],
                    subject: `Procès-Verbal de Réception à signer — ${input.chantierName} (${reference})`,
                    html: `
                        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
                            <div style="background: #0B0F17; padding: 22px 26px; color: #ffffff;">
                                <p style="margin: 0; font-size: 16px; font-weight: 800;">${
                                    companySettings?.name || 'Votre entreprise BTP'
                                }</p>
                                <p style="margin: 4px 0 0 0; font-size: 12px; color: #94a3b8;">Procès-Verbal de Réception de Travaux (${reference})</p>
                            </div>
                            <div style="padding: 26px;">
                                <h2 style="margin: 0 0 12px 0; font-size: 18px;">Bonjour ${clientName},</h2>
                                <p style="font-size: 14px; line-height: 1.6; color: #334155;">
                                    Les travaux du chantier <strong>${input.chantierName}</strong> sont prêts pour réception
                                    (${
                                        input.hasReserves
                                            ? `avec ${cleanReserves.length} réserve(s) consignée(s)`
                                            : 'sans réserve'
                                    }).
                                </p>
                                <p style="font-size: 14px; line-height: 1.6; color: #334155;">
                                    Cliquez ci-dessous pour consulter le procès-verbal et le signer électroniquement (sécurisé par code à 6 chiffres + empreinte SHA-256) :
                                </p>
                                <div style="margin: 22px 0;">
                                    <a href="${signingUrl}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 12px 22px; border-radius: 10px;">
                                        Consulter & signer le PV de réception
                                    </a>
                                </div>
                                <p style="font-size: 11px; color: #94a3b8;">Lien direct : <a href="${signingUrl}" style="color: #4f46e5;">${signingUrl}</a></p>
                            </div>
                        </div>
                    `,
                })
                if (mailErr) {
                    emailWarning = `PV créé, mais email Resend non envoyé : ${mailErr.message}`
                } else {
                    emailSent = true
                }
            } catch (err: any) {
                emailWarning = err?.message || "Erreur d'envoi email"
            }
        }
    }

    revalidatePath(`/dashboard/chantiers/${input.chantierId}`)
    return {
        success: true,
        pv: savedPv,
        signingUrl,
        emailSent,
        emailWarning,
    }
}

export async function getPublicPvByTokenAction(token: string): Promise<{
    pv: PvReception | null
    chantier: { id: string; name: string; address_line1?: string | null; city?: string | null; zip_code?: string | null } | null
    company: any | null
}> {
    if (!token) return { pv: null, chantier: null, company: null }
    const supabase = await createClient()

    let pv: PvReception | null = null
    try {
        const { data, error } = await supabase
            .from('pv_receptions')
            .select('*')
            .eq('token', token)
            .maybeSingle()
        if (!error && data) {
            pv = {
                ...data,
                reserves: Array.isArray(data.reserves) ? data.reserves : [],
            } as PvReception
        }
    } catch {
        // fallback
    }

    if (!pv) {
        pv = getLocalPvByToken(token)
    }
    if (!pv) return { pv: null, chantier: null, company: null }

    let chantier: any = null
    try {
        const { data: ch } = await supabase
            .from('chantiers')
            .select('id, name, address_line1, city, zip_code')
            .eq('id', pv.chantier_id)
            .maybeSingle()
        if (ch) chantier = ch
    } catch {
        // fallback
    }

    if (!chantier) {
        chantier = {
            id: pv.chantier_id,
            name: pv.chantier_name || 'Chantier',
            address_line1: pv.chantier_address || null,
        }
    }

    let company: any = null
    try {
        if (pv.company_id) {
            const { data: cs } = await supabase
                .from('company_settings')
                .select('*')
                .eq('company_id', pv.company_id)
                .maybeSingle()
            if (cs) company = cs
        }
    } catch {
        // fallback
    }
    if (!company && pv.company_name) {
        company = { name: pv.company_name }
    }

    return { pv, chantier, company }
}

export async function requestPvOtpAction(token: string): Promise<{
    success: boolean
    devCode?: string
    message?: string
    error?: string
}> {
    const { pv, chantier } = await getPublicPvByTokenAction(token)
    if (!pv) return { success: false, error: 'PV de réception introuvable.' }
    if (pv.status === 'signed') {
        return { success: false, error: 'Ce PV de réception a déjà été signé.' }
    }

    const code = generateOtpCode()
    const otpHash = hashOtp(token, code)
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString()

    const supabase = await createClient()
    try {
        await supabase
            .from('pv_receptions')
            .update({ otp_hash: otpHash, otp_expires_at: expiresAt, updated_at: new Date().toISOString() })
            .eq('token', token)
    } catch {
        // fallback
    }
    upsertLocalPvReception({ ...pv, otp_hash: otpHash, otp_expires_at: expiresAt })

    const resend = getResendClient()
    if (!resend) {
        return {
            success: true,
            devCode: code,
            message: `Mode local (sans Resend) — Code de signature : ${code}`,
        }
    }

    const spaced = code.split('').join(' ')
    const { error: mailErr } = await resend.emails.send({
        from: getFromEmail(),
        to: [pv.client_email],
        subject: `${code} — Code de signature du PV de réception ${pv.reference}`,
        html: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
                <div style="background: #0B0F17; padding: 20px 26px; color: #fff;">
                    <p style="margin: 0; font-size: 16px; font-weight: 800;">Validation électronique — ${pv.reference}</p>
                </div>
                <div style="padding: 26px;">
                    <p style="font-size: 14px; color: #334155;">Bonjour ${pv.client_name},</p>
                    <p style="font-size: 14px; color: #334155;">Voici votre code à 6 chiffres pour signer le PV de réception du chantier <strong>${
                        chantier?.name || pv.chantier_name || ''
                    }</strong> :</p>
                    <div style="background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 12px; padding: 18px; text-align: center; margin: 18px 0;">
                        <span style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 0.2em; color: #312e81;">${spaced}</span>
                    </div>
                    <p style="font-size: 12px; color: #64748b;">Code valable 15 minutes.</p>
                </div>
            </div>
        `,
    })

    if (mailErr) {
        return {
            success: false,
            error: `Erreur d'envoi du code par Resend : ${mailErr.message}`,
        }
    }

    return {
        success: true,
        message: `Code à 6 chiffres envoyé à ${pv.client_email}.`,
    }
}

export async function signPvReceptionAction(input: {
    token: string
    otpCode: string
    signerName: string
    signatureImage: string
    acceptedMention: boolean
}): Promise<{ success: boolean; pv?: PvReception; error?: string }> {
    if (!input.acceptedMention) {
        return {
            success: false,
            error: 'Veuillez cocher la mention « Bon pour réception des travaux ».',
        }
    }
    if (!input.signerName?.trim()) {
        return { success: false, error: 'Veuillez renseigner votre nom complet.' }
    }
    if (!input.signatureImage || !input.signatureImage.startsWith('data:image')) {
        return { success: false, error: 'Veuillez apposer votre signature manuscrite.' }
    }

    const { pv } = await getPublicPvByTokenAction(input.token)
    if (!pv) return { success: false, error: 'PV de réception introuvable.' }
    if (pv.status === 'signed') {
        return { success: false, error: 'Ce PV de réception est déjà signé.' }
    }

    if (!pv.otp_hash || !pv.otp_expires_at) {
        return {
            success: false,
            error: 'Veuillez d’abord demander votre code de vérification à 6 chiffres.',
        }
    }
    if (new Date(pv.otp_expires_at).getTime() < Date.now()) {
        return {
            success: false,
            error: 'Le code de vérification a expiré. Cliquez sur « Renvoyer un code ».',
        }
    }

    const expectedHash = hashOtp(input.token, input.otpCode || '')
    if (expectedHash !== pv.otp_hash) {
        return { success: false, error: 'Code de vérification à 6 chiffres incorrect.' }
    }

    let signerIp = 'unknown'
    let signerUa = 'unknown'
    try {
        const hdrs = await headers()
        signerIp =
            hdrs.get('x-forwarded-for')?.split(',')[0]?.trim() ||
            hdrs.get('x-real-ip') ||
            'local'
        signerUa = hdrs.get('user-agent') || 'unknown'
    } catch {
        // ignore
    }

    const signedAt = new Date().toISOString()
    const updatedFields = {
        status: 'signed' as const,
        otp_verified_at: signedAt,
        signature_image: input.signatureImage,
        signed_at: signedAt,
        signer_name: input.signerName.trim(),
        signer_ip: signerIp,
        signer_user_agent: signerUa,
        updated_at: signedAt,
    }

    const supabase = await createClient()
    try {
        await supabase
            .from('pv_receptions')
            .update(updatedFields)
            .eq('token', input.token)
    } catch {
        // fallback local store
    }

    const signedPv: PvReception = { ...pv, ...updatedFields }
    upsertLocalPvReception(signedPv)

    // Récépissé email non bloquant
    const resend = getResendClient()
    if (resend) {
        resend.emails
            .send({
                from: getFromEmail(),
                to: [pv.client_email],
                subject: `Confirmation de signature — PV de réception ${pv.reference}`,
                html: `
                    <div style="font-family: sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
                        <h2>PV de réception signé électroniquement</h2>
                        <p>Bonjour ${input.signerName.trim()},</p>
                        <p>Votre signature du procès-verbal de réception <strong>${pv.reference}</strong> a bien été enregistrée le ${new Date(
                    signedAt
                ).toLocaleString('fr-FR')}.</p>
                        <p style="font-size: 12px; color: #64748b;">Empreinte SHA-256 : <code>${pv.document_hash}</code></p>
                    </div>
                `,
            })
            .catch(() => {})
    }

    revalidatePath(`/dashboard/chantiers/${pv.chantier_id}`)
    return { success: true, pv: signedPv }
}
