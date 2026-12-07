'use server'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { Resend } from 'resend'
import { createClient } from '@/utils/supabase/server'
import { getURL } from '@/utils/getURL'
import {
    computeDevisHash,
    generateOtpCode,
    generateSignatureToken,
    hashOtp,
} from '@/lib/signature/proof'
import { escapeHtml } from '@/lib/workflow/templateVars'
import { checkWorkflowIntegrity } from '@/app/actions/workflowEngine'

function getResendClient(): Resend | null {
    const key = process.env.RESEND_API_KEY
    if (!key) return null
    return new Resend(key)
}

function getFromEmail(): string {
    return process.env.RESEND_FROM_EMAIL || 'Trame <onboarding@resend.dev>'
}

/**
 * Artisan Action: Create (or fetch active) signature link for a devis and optionally email it to the client.
 */
export async function createSignatureRequest(params: {
    devisId: string
    recipientEmail?: string
    recipientName?: string
    sendEmail?: boolean
    regenerate?: boolean
}) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) return { success: false, error: 'Non authentifié' }

    // 1. Load Devis + Items + Chantier + Client + Company
    const [devisRes, itemsRes, companyRes] = await Promise.all([
        supabase
            .from('devis')
            .select('*, chantiers(id, name, address_line1, clients(id, name, email, billing_email))')
            .eq('id', params.devisId)
            .single(),
        supabase
            .from('devis_items')
            .select('*')
            .eq('devis_id', params.devisId)
            .order('position', { ascending: true }),
        supabase.from('company_settings').select('*').eq('user_id', user.id).maybeSingle(),
    ])

    const devis = devisRes.data
    if (!devis) return { success: false, error: 'Devis introuvable' }

    if (devis.status === 'signe') {
        return { success: false, error: 'Ce devis est déjà signé.' }
    }

    const items = itemsRes.data || []
    const company = companyRes.data
    const client = (devis as any).chantiers?.clients

    const targetEmail =
        params.recipientEmail?.trim() || client?.email || client?.billing_email || ''
    const targetName = params.recipientName?.trim() || client?.name || 'Client'

    // 2. Compute document SHA-256 fingerprint
    const docHash = computeDevisHash(devis, items)

    // 3. Check existing pending signature unless regenerating
    let token: string | null = null
    if (!params.regenerate) {
        const { data: existing } = await supabase
            .from('devis_signatures')
            .select('*')
            .eq('devis_id', params.devisId)
            .eq('status', 'pending')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle()

        if (existing && new Date(existing.expires_at).getTime() > Date.now()) {
            token = existing.token
            await supabase
                .from('devis_signatures')
                .update({
                    recipient_email: targetEmail || existing.recipient_email,
                    recipient_name: targetName || existing.recipient_name,
                    document_hash: docHash,
                })
                .eq('id', existing.id)
        }
    } else {
        // Expire previous pending tokens
        await supabase
            .from('devis_signatures')
            .update({ status: 'expired' })
            .eq('devis_id', params.devisId)
            .eq('status', 'pending')
    }

    if (!token) {
        token = generateSignatureToken()
        const { error: insertErr } = await supabase.from('devis_signatures').insert({
            devis_id: params.devisId,
            token,
            status: 'pending',
            recipient_email: targetEmail || null,
            recipient_name: targetName || null,
            document_hash: docHash,
            created_by: user.id,
        })

        if (insertErr) {
            return {
                success: false,
                error:
                    insertErr.code === '42P01'
                        ? 'Table devis_signatures absente : exécutez la migration SQL 20261207010000_devis_signature.sql dans Supabase.'
                        : insertErr.message,
            }
        }
    }

    // Move draft quote to en_attente automatically
    if (devis.status === 'brouillon') {
        await supabase.from('devis').update({ status: 'en_attente' }).eq('id', params.devisId)
    }

    const baseUrl = getURL().replace(/\/$/, '')
    const signUrl = `${baseUrl}/signer/${token}`

    // 4. Optionally send email via Resend
    let emailSent = false
    let simulated = false

    if (params.sendEmail) {
        if (!targetEmail) {
            return {
                success: true,
                token,
                url: signUrl,
                emailSent: false,
                error: "Lien généré mais aucun email client fourni pour l'envoi.",
            }
        }

        const companyName = escapeHtml(company?.name || 'Trame')
        const safeClient = escapeHtml(targetName)
        const safeRef = escapeHtml(devis.reference || 'Devis')
        const safeChantier = escapeHtml((devis as any).chantiers?.name || 'Votre chantier')
        const computedTTC = items.reduce((acc: number, it: any) => {
            if (it.item_type === 'section' || it.details?.is_sub_section || it.details?.is_image || it.details?.dont_totalize) {
                return acc
            }
            const disc = Number(it.details?.discount_pct) || 0
            const lineHT = (Number(it.quantity) || 0) * (Number(it.unit_price) || 0) * (1 - disc / 100)
            const tvaRate = it.tva !== undefined && it.tva !== null ? Number(it.tva) : 20
            return acc + lineHT * (1 + tvaRate / 100)
        }, 0)
        const displayTTC = computedTTC > 0 ? computedTTC : Number(devis.total_ht || 0) * 1.2
        const formattedTTC = `${displayTTC.toLocaleString('fr-FR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        })} €`

        const html = `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
                <div style="background: linear-gradient(135deg, #0f172a, #1e293b); padding: 28px; color: #ffffff;">
                    <p style="margin: 0; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: #94a3b8;">${companyName}</p>
                    <h1 style="margin: 8px 0 0; font-size: 22px; font-weight: 700;">Devis ${safeRef} prêt à signer</h1>
                </div>
                <div style="padding: 28px; color: #1e293b; font-size: 15px; line-height: 1.6;">
                    <p style="margin-top: 0;">Bonjour ${safeClient},</p>
                    <p>Votre devis pour le chantier <strong>${safeChantier}</strong> d'un montant total de <strong>${formattedTTC} TTC</strong> est prêt pour consultation et signature électronique.</p>
                    <div style="margin: 28px 0; text-align: center;">
                        <a href="${escapeHtml(signUrl)}" style="display: inline-block; padding: 14px 28px; background: #2563eb; color: #ffffff; text-decoration: none; border-radius: 12px; font-weight: 700; font-size: 15px;">
                            Consulter et signer le devis
                        </a>
                    </div>
                    <p style="font-size: 12px; color: #64748b; margin-bottom: 0;">
                        Ce lien personnel est valable 30 jours. La signature génère un certificat d'intégrité horodaté (empreinte SHA-256).
                    </p>
                </div>
            </div>
        `

        const resend = getResendClient()
        if (!resend) {
            simulated = true
            console.log(`[SIMULATION SIGNATURE EMAIL] To: ${targetEmail} | URL: ${signUrl}`)
        } else {
            const { error: sendErr } = await resend.emails.send({
                from: getFromEmail(),
                to: [targetEmail],
                subject: `Devis ${devis.reference || ''} à signer — ${company?.name || 'Trame'}`,
                html,
            })
            if (sendErr) {
                return {
                    success: true,
                    token,
                    url: signUrl,
                    emailSent: false,
                    error: `Lien créé mais erreur email Resend : ${sendErr.message}`,
                }
            }
            emailSent = true
        }
    }

    revalidatePath(`/dashboard/devis/${params.devisId}/edit`)
    revalidatePath('/dashboard/devis')

    return {
        success: true,
        token,
        url: signUrl,
        emailSent,
        simulated,
    }
}

/**
 * Artisan Action: Fetch latest signature proof / active request for a devis.
 */
export async function getDevisSignatureInfo(devisId: string) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) return { signature: null }

    const { data, error } = await supabase
        .from('devis_signatures')
        .select('*')
        .eq('devis_id', devisId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

    if (error) return { signature: null }
    return { signature: data }
}

/**
 * Public Action (token-gated): Send a 6-digit OTP verification code to the signer's email.
 */
export async function requestPublicSignatureOtp(token: string, emailOverride?: string) {
    if (!token) return { success: false, error: 'Token manquant' }

    const supabase = await createClient()
    const { data: payload } = await supabase.rpc('get_public_devis_for_signature', {
        p_token: token,
    })

    if (!payload || payload.signature?.status !== 'pending') {
        return { success: false, error: 'Lien de signature invalide ou déjà traité.' }
    }

    const targetEmail = emailOverride?.trim() || payload.signature?.recipient_email
    if (!targetEmail) {
        return {
            success: false,
            error: 'Veuillez renseigner votre adresse email pour recevoir le code.',
        }
    }

    const code = generateOtpCode()
    const hashed = hashOtp(token, code)
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString()

    const { data: updated } = await supabase.rpc('set_public_signature_otp', {
        p_token: token,
        p_otp_hash: hashed,
        p_expires_at: expiresAt,
    })

    if (!updated) {
        return { success: false, error: 'Impossible de générer le code OTP.' }
    }

    const resend = getResendClient()
    if (!resend) {
        console.log(`[SIMULATION OTP SIGNATURE] Email: ${targetEmail} | Code: ${code}`)
        return {
            success: true,
            simulated: true,
            devCode: code,
            message: `Mode local (sans Resend) — Code OTP généré : ${code}`,
        }
    }

    const companyName = escapeHtml(payload.company?.name || 'Trame')
    const safeRef = escapeHtml(payload.devis?.reference || 'Devis')

    const { error: mailErr } = await resend.emails.send({
        from: getFromEmail(),
        to: [targetEmail],
        subject: `Votre code de signature (${code}) — Devis ${payload.devis?.reference || ''}`,
        html: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 16px;">
                <p style="margin: 0; font-size: 12px; text-transform: uppercase; color: #64748b;">${companyName}</p>
                <h2 style="margin: 8px 0 16px; color: #0f172a;">Code de vérification de signature</h2>
                <p style="color: #334155; font-size: 14px;">Saisissez ce code à 6 chiffres pour certifier la signature électronique du devis <strong>${safeRef}</strong> :</p>
                <div style="margin: 24px 0; padding: 18px; background: #f1f5f9; border-radius: 12px; text-align: center; font-size: 30px; font-weight: 800; letter-spacing: 0.25em; color: #0f172a; font-family: monospace;">
                    ${code}
                </div>
                <p style="font-size: 12px; color: #64748b;">Ce code expire dans 10 minutes.</p>
            </div>
        `,
    })

    if (mailErr) {
        return { success: false, error: `Erreur d'envoi du code : ${mailErr.message}` }
    }

    return {
        success: true,
        simulated: false,
        message: `Code envoyé à ${targetEmail} (valable 10 minutes).`,
    }
}

/**
 * Public Action (token-gated): Finalize signature with SHA-256 proof, IP/UA capture,
 * OTP check (if requested), confirmation email, and workflow cascade trigger.
 */
export async function submitPublicDevisSignature(params: {
    token: string
    signerName: string
    signerEmail: string
    signatureImage: string
    otpCode?: string
    acceptedTerms: boolean
}) {
    if (!params.token) return { success: false, error: 'Token manquant' }
    if (!params.acceptedTerms) {
        return { success: false, error: 'Veuillez cocher la mention "Bon pour accord".' }
    }
    if (!params.signerName || params.signerName.trim().length < 2) {
        return { success: false, error: 'Veuillez saisir votre nom complet.' }
    }
    if (!params.signatureImage || !params.signatureImage.startsWith('data:image/png;base64,')) {
        return { success: false, error: 'Veuillez dessiner votre signature avant de valider.' }
    }

    const supabase = await createClient()

    // 1. Load live quote state to compute canonical SHA-256 fingerprint at exact signing moment
    const { data: payload } = await supabase.rpc('get_public_devis_for_signature', {
        p_token: params.token,
    })

    if (!payload) {
        return { success: false, error: 'Lien de signature introuvable.' }
    }

    const docHash = computeDevisHash(payload.devis, payload.items || [])

    // 2. Extract real client IP & User-Agent
    const hdrs = await headers()
    const forwardedFor = hdrs.get('x-forwarded-for')
    const clientIp = forwardedFor
        ? forwardedFor.split(',')[0].trim()
        : hdrs.get('x-real-ip') || 'unknown'
    const userAgent = hdrs.get('user-agent') || 'unknown'

    const otpHashed = params.otpCode?.trim()
        ? hashOtp(params.token, params.otpCode.trim())
        : null

    // 3. Complete signature atomically in PostgreSQL
    const { data: rpcResult, error: rpcError } = await supabase.rpc(
        'complete_public_devis_signature',
        {
            p_token: params.token,
            p_action: 'sign',
            p_signer_name: params.signerName.trim(),
            p_signer_email: params.signerEmail?.trim() || payload.signature?.recipient_email || '',
            p_signature_image: params.signatureImage,
            p_signer_ip: clientIp,
            p_signer_user_agent: userAgent,
            p_document_hash: docHash,
            p_otp_hash: otpHashed,
            p_refusal_reason: null,
        }
    )

    if (rpcError) {
        return { success: false, error: rpcError.message }
    }

    if (!rpcResult?.success) {
        return { success: false, error: rpcResult?.error || 'Erreur lors de la signature.' }
    }

    // 4. Best-effort workflow trigger (when artisan is testing locally in same session)
    if (rpcResult.chantier_id) {
        try {
            await checkWorkflowIntegrity(rpcResult.chantier_id)
        } catch {
            // Quote node was already marked 'done' atomically in SQL RPC;
            // downstream automations will also sync when artisan opens the chantier.
        }
    }

    // 5. Send signature confirmation receipt via Resend
    const resend = getResendClient()
    const receiptRecipients = Array.from(
        new Set(
            [
                params.signerEmail?.trim(),
                payload.signature?.recipient_email,
                payload.company?.email,
            ].filter(Boolean)
        )
    ) as string[]

    if (resend && receiptRecipients.length > 0) {
        try {
            const safeRef = escapeHtml(payload.devis?.reference || 'Devis')
            const safeSigner = escapeHtml(params.signerName.trim())
            const safeCompany = escapeHtml(payload.company?.name || 'Trame')
            const signedDateStr = new Date(rpcResult.signed_at).toLocaleString('fr-FR')

            await resend.emails.send({
                from: getFromEmail(),
                to: receiptRecipients,
                subject: `✅ Devis ${payload.devis?.reference || ''} signé électroniquement`,
                html: `
                    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #d1fae5; border-radius: 16px; overflow: hidden;">
                        <div style="background: #059669; color: #ffffff; padding: 24px 28px;">
                            <p style="margin: 0; font-size: 12px; opacity: 0.9; text-transform: uppercase;">${safeCompany}</p>
                            <h1 style="margin: 6px 0 0; font-size: 20px;">Certificat de signature électronique</h1>
                        </div>
                        <div style="padding: 24px 28px; color: #1e293b; font-size: 14px; line-height: 1.6;">
                            <p>Le devis <strong>${safeRef}</strong> a été signé électroniquement avec la mention <em>« Bon pour accord »</em>.</p>
                            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; font-size: 13px;">
                                <p style="margin: 4px 0;"><strong>Signataire :</strong> ${safeSigner}</p>
                                <p style="margin: 4px 0;"><strong>Date & Heure :</strong> ${escapeHtml(signedDateStr)}</p>
                                <p style="margin: 4px 0;"><strong>Vérification OTP :</strong> ${rpcResult.otp_verified ? 'Validée par code email ✓' : 'Signature simple'}</p>
                                <p style="margin: 4px 0; word-break: break-all;"><strong>Empreinte SHA-256 :</strong> <code>${escapeHtml(docHash)}</code></p>
                            </div>
                        </div>
                    </div>
                `,
            })
        } catch (err) {
            console.warn('[SIGNATURE RECEIPT EMAIL WARNING]', err)
        }
    }

    revalidatePath(`/signer/${params.token}`)
    revalidatePath('/dashboard/devis')
    if (rpcResult.devis_id) {
        revalidatePath(`/dashboard/devis/${rpcResult.devis_id}/edit`)
    }
    if (rpcResult.chantier_id) {
        revalidatePath(`/dashboard/chantiers/${rpcResult.chantier_id}`)
        revalidatePath(`/dashboard/chantiers/${rpcResult.chantier_id}/suivi`)
    }

    return {
        success: true,
        signedAt: rpcResult.signed_at,
        documentHash: docHash,
        otpVerified: rpcResult.otp_verified,
    }
}

/**
 * Public Action (token-gated): Refuse a quote with an optional reason.
 */
export async function refusePublicDevis(params: {
    token: string
    signerName: string
    signerEmail?: string
    reason?: string
}) {
    if (!params.token) return { success: false, error: 'Token manquant' }

    const supabase = await createClient()
    const hdrs = await headers()
    const forwardedFor = hdrs.get('x-forwarded-for')
    const clientIp = forwardedFor
        ? forwardedFor.split(',')[0].trim()
        : hdrs.get('x-real-ip') || 'unknown'
    const userAgent = hdrs.get('user-agent') || 'unknown'

    const { data: rpcResult, error } = await supabase.rpc('complete_public_devis_signature', {
        p_token: params.token,
        p_action: 'refuse',
        p_signer_name: params.signerName?.trim() || 'Client',
        p_signer_email: params.signerEmail?.trim() || '',
        p_signature_image: null,
        p_signer_ip: clientIp,
        p_signer_user_agent: userAgent,
        p_document_hash: null,
        p_otp_hash: null,
        p_refusal_reason: params.reason?.trim() || null,
    })

    if (error || !rpcResult?.success) {
        return { success: false, error: error?.message || rpcResult?.error || 'Erreur lors du refus.' }
    }

    revalidatePath(`/signer/${params.token}`)
    revalidatePath('/dashboard/devis')
    return { success: true }
}
