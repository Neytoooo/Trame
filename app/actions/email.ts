'use server'

import { Resend } from 'resend'

function getResendClient(): Resend | null {
    const key = process.env.RESEND_API_KEY
    if (!key) return null
    return new Resend(key)
}

function getFromEmail(): string {
    return process.env.RESEND_FROM_EMAIL || 'Trame <onboarding@resend.dev>'
}

export async function sendFactureEmail(
    facture: any,
    email: string,
    pdfBase64?: string
) {
    const resend = getResendClient()
    if (!resend) {
        console.log("⚠️ Simulation d'envoi d'email (Pas de clé API RESEND_API_KEY)")
        console.log(`À: ${email}`)
        console.log(`Sujet: Facture ${facture.reference}`)
        if (pdfBase64) {
            console.log(`[Pièce jointe PDF incluse: ${Math.round(pdfBase64.length / 1024)} KB]`)
        }
        return { success: true, simulated: true }
    }

    try {
        const attachments = pdfBase64
            ? [
                  {
                      content: Buffer.from(
                          pdfBase64.split(',')[1] || pdfBase64,
                          'base64'
                      ),
                      filename: `Facture-${facture.reference}.pdf`,
                  },
              ]
            : []

        const { data, error } = await resend.emails.send({
            from: getFromEmail(),
            to: [email],
            subject: `Votre facture ${facture.reference} est disponible`,
            html: `
                <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b;">
                    <h2 style="margin-bottom: 12px;">Bonjour,</h2>
                    <p>Veuillez trouver ci-joint votre facture <strong>${facture.reference}</strong> datée du ${
                facture.date_emission
                    ? new Date(facture.date_emission).toLocaleDateString('fr-FR')
                    : new Date().toLocaleDateString('fr-FR')
            }.</p>
                    <div style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 18px; border-radius: 12px; margin: 20px 0;">
                        <p style="margin: 0; font-size: 17px;"><strong>Montant TTC : ${(
                            Number(facture.total_ttc) || 0
                        ).toFixed(2)} €</strong></p>
                        <p style="margin: 6px 0 0 0; color: #64748b; font-size: 13px;">Date d'échéance : ${
                            facture.date_echeance
                                ? new Date(facture.date_echeance).toLocaleDateString('fr-FR')
                                : 'À réception'
                        }</p>
                    </div>
                    <p>Merci de votre confiance.</p>
                </div>
            `,
            attachments,
        })

        if (error) {
            console.error(error)
            return { error: error.message }
        }

        return { success: true, data }
    } catch (error) {
        console.error(error)
        return { error: "Erreur serveur lors de l'envoi" }
    }
}

export async function sendFactureReminderEmail(
    facture: {
        reference: string
        total_ttc: number
        remaining_ttc?: number
        date_emission?: string | null
        date_echeance?: string | null
    },
    email: string,
    pdfBase64?: string
) {
    if (!email || !email.includes('@')) {
        return { error: 'Adresse email client invalide.' }
    }

    const amountDue =
        typeof facture.remaining_ttc === 'number' && facture.remaining_ttc > 0
            ? facture.remaining_ttc
            : Number(facture.total_ttc) || 0

    const resend = getResendClient()
    if (!resend) {
        console.log(`⚠️ [SIMULATION RELANCE IMPAYÉ] À: ${email} | Facture ${facture.reference} (${amountDue.toFixed(2)} €)`)
        return { success: true, simulated: true }
    }

    try {
        const attachments = pdfBase64
            ? [
                  {
                      content: Buffer.from(
                          pdfBase64.split(',')[1] || pdfBase64,
                          'base64'
                      ),
                      filename: `Facture-${facture.reference}.pdf`,
                  },
              ]
            : []

        const { data, error } = await resend.emails.send({
            from: getFromEmail(),
            to: [email],
            subject: `Relance de règlement — Facture ${facture.reference}`,
            html: `
                <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b;">
                    <h2 style="margin-bottom: 12px;">Bonjour,</h2>
                    <p>Sauf erreur ou omission de notre part, le règlement de la facture <strong>${facture.reference}</strong>${
                facture.date_echeance
                    ? ` arrivée à échéance le ${new Date(facture.date_echeance).toLocaleDateString('fr-FR')}`
                    : ''
            } reste à ce jour en attente.</p>
                    <div style="background: #fffbeb; border: 1px solid #fde68a; padding: 18px; border-radius: 12px; margin: 20px 0;">
                        <p style="margin: 0; font-size: 17px; color: #92400e;"><strong>Reste à régler TTC : ${amountDue.toFixed(2)} €</strong></p>
                    </div>
                    <p>Vous trouverez un duplicata de la facture en pièce jointe. Si votre règlement a déjà été effectué entre-temps, merci de ne pas tenir compte de ce message.</p>
                    <p>Cordialement.</p>
                </div>
            `,
            attachments,
        })

        if (error) {
            return { error: error.message }
        }
        return { success: true, data }
    } catch {
        return { error: "Erreur serveur lors de l'envoi de la relance" }
    }
}

export async function sendOnboardingWelcomeEmail(params: {
    to: string
    firstName: string
    companyName: string
    actionUrl: string
    isConfirmationLink?: boolean
}): Promise<{
    success: boolean
    status: 'sent' | 'not_configured' | 'sandbox_restricted' | 'error'
    error?: string
}> {
    const resend = getResendClient()
    if (!resend) {
        console.log(
            `⚠️ [SIMULATION BIENVENUE] À: ${params.to} | Entreprise: ${params.companyName} | Lien: ${params.actionUrl}`
        )
        return { success: false, status: 'not_configured', error: 'RESEND_API_KEY non configurée.' }
    }

    const ctaLabel = params.isConfirmationLink
        ? 'Confirmer mon compte & ouvrir mon espace'
        : 'Accéder à mon espace KOTA'

    const introText = params.isConfirmationLink
        ? `Votre espace entreprise <strong>${params.companyName}</strong> est prêt. Cliquez sur le bouton ci-dessous pour confirmer votre adresse email et démarrer votre essai gratuit de 14 jours.`
        : `Votre espace entreprise <strong>${params.companyName}</strong> a bien été créé avec <strong>14 jours d’essai gratuit</strong>. Si la confirmation d’email est active sur votre serveur, pensez également à valider le lien d’activation reçu séparément.`

    try {
        const { error } = await resend.emails.send({
            from: getFromEmail(),
            to: [params.to],
            subject: params.isConfirmationLink
                ? `Confirmez votre espace ${params.companyName} sur KOTA`
                : `Bienvenue sur KOTA — Votre espace ${params.companyName} est prêt`,
            html: `
                <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
                    <div style="background: #0B0F17; padding: 24px 28px; color: #ffffff;">
                        <p style="margin: 0; font-size: 18px; font-weight: 800; letter-spacing: 0.12em;">KOTA</p>
                        <p style="margin: 4px 0 0 0; font-size: 12px; color: #94a3b8;">Gestion BTP — Devis, Factures & Chantiers</p>
                    </div>
                    <div style="padding: 28px;">
                        <h2 style="margin: 0 0 12px 0; font-size: 20px; color: #0f172a;">Bonjour ${params.firstName},</h2>
                        <p style="margin: 0 0 20px 0; font-size: 14px; line-height: 1.6; color: #334155;">${introText}</p>
                        <div style="margin: 24px 0;">
                            <a href="${params.actionUrl}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 12px 22px; border-radius: 10px;">${ctaLabel}</a>
                        </div>
                        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; font-size: 12px; color: #475569; line-height: 1.6;">
                            <strong>Inclus dans votre essai 14 jours :</strong><br/>
                            • Devis PDF temps réel & signature électronique SHA-256<br/>
                            • Facturation conforme (acomptes, situations, avoirs, FEC)<br/>
                            • Suivi de chantier, planning et gestion des accès équipe
                        </div>
                        <p style="margin: 20px 0 0 0; font-size: 12px; color: #94a3b8;">
                            Si le bouton ne s’ouvre pas, copiez ce lien : <a href="${params.actionUrl}" style="color: #4f46e5;">${params.actionUrl}</a>
                        </p>
                    </div>
                </div>
            `,
        })

        if (error) {
            const msg = error.message || "Erreur d'envoi Resend"
            const isSandbox =
                msg.toLowerCase().includes('only send testing emails') ||
                msg.toLowerCase().includes('verify a domain')
            console.error('[Resend Onboarding Error]', msg)
            return {
                success: false,
                status: isSandbox ? 'sandbox_restricted' : 'error',
                error: msg,
            }
        }

        return { success: true, status: 'sent' }
    } catch (err: any) {
        console.error('[Resend Onboarding Exception]', err)
        return {
            success: false,
            status: 'error',
            error: err?.message || "Erreur serveur lors de l'envoi de l'email",
        }
    }
}

export async function sendSignupOtpEmail(params: {
    to: string
    firstName: string
    companyName: string
    otpCode: string
}): Promise<{
    success: boolean
    status: 'sent' | 'not_configured' | 'sandbox_restricted' | 'error'
    error?: string
}> {
    const resend = getResendClient()
    if (!resend) {
        console.log(
            `⚠️ [SIMULATION CODE OTP INSCRIPTION] À: ${params.to} | Code: ${params.otpCode}`
        )
        return {
            success: false,
            status: 'not_configured',
            error: 'RESEND_API_KEY non configurée.',
        }
    }

    const spacedDigits = params.otpCode.split('').join(' ')

    try {
        const { error } = await resend.emails.send({
            from: getFromEmail(),
            to: [params.to],
            subject: `${params.otpCode} — Votre code de validation KOTA`,
            html: `
                <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
                    <div style="background: #0B0F17; padding: 22px 28px; color: #ffffff;">
                        <p style="margin: 0; font-size: 18px; font-weight: 800; letter-spacing: 0.14em;">KOTA</p>
                        <p style="margin: 4px 0 0 0; font-size: 12px; color: #94a3b8;">Validation de votre espace entreprise</p>
                    </div>
                    <div style="padding: 28px;">
                        <h2 style="margin: 0 0 10px 0; font-size: 20px; color: #0f172a;">Bonjour ${params.firstName},</h2>
                        <p style="margin: 0 0 22px 0; font-size: 14px; line-height: 1.6; color: #334155;">
                            Voici votre code à 6 chiffres pour confirmer votre adresse email et créer l’espace <strong>${params.companyName}</strong> :
                        </p>
                        <div style="background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 14px; padding: 20px; text-align: center; margin: 0 0 22px 0;">
                            <span style="font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 34px; font-weight: 800; letter-spacing: 0.22em; color: #312e81;">${spacedDigits}</span>
                        </div>
                        <p style="margin: 0; font-size: 12px; color: #64748b; line-height: 1.5;">
                            Ce code est valable pendant <strong>15 minutes</strong>. Si vous n’êtes pas à l’origine de cette inscription, ignorez simplement cet email.
                        </p>
                    </div>
                </div>
            `,
        })

        if (error) {
            const msg = error.message || "Erreur d'envoi Resend"
            const isSandbox =
                msg.toLowerCase().includes('only send testing emails') ||
                msg.toLowerCase().includes('verify a domain')
            console.error('[Resend Signup OTP Error]', msg)
            return {
                success: false,
                status: isSandbox ? 'sandbox_restricted' : 'error',
                error: msg,
            }
        }

        return { success: true, status: 'sent' }
    } catch (err: any) {
        console.error('[Resend Signup OTP Exception]', err)
        return {
            success: false,
            status: 'error',
            error: err?.message || "Erreur serveur lors de l'envoi du code",
        }
    }
}
