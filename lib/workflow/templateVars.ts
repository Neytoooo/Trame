export type TemplateVariableContext = {
    client?: {
        name?: string | null
        email?: string | null
        city?: string | null
    } | null
    chantier?: {
        name?: string | null
        address?: string | null
        status?: string | null
    } | null
    devis?: {
        reference?: string | null
        total_ht?: number | null
        total_ttc?: number | null
        status?: string | null
    } | null
    facture?: {
        reference?: string | null
        total_ttc?: number | null
        status?: string | null
    } | null
    company?: {
        name?: string | null
        phone?: string | null
        email?: string | null
    } | null
    suiviUrl?: string | null
    nodeLabel?: string | null
}

export const EMAIL_VARIABLES: { key: string; label: string; example: string }[] = [
    { key: '{{client.name}}', label: 'Nom client', example: 'Jean Dupont' },
    { key: '{{chantier.name}}', label: 'Nom chantier', example: 'Rénovation Cuisine' },
    { key: '{{chantier.address}}', label: 'Adresse chantier', example: '12 rue des Lilas, Lyon' },
    { key: '{{devis.reference}}', label: 'Réf. devis', example: 'DEV-2026-042' },
    { key: '{{devis.total_ttc}}', label: 'Total devis TTC', example: '12 450,00 €' },
    { key: '{{facture.reference}}', label: 'Réf. facture', example: 'F-2026-042' },
    { key: '{{facture.total_ttc}}', label: 'Total facture TTC', example: '3 735,00 €' },
    { key: '{{company.name}}', label: 'Votre entreprise', example: 'Trame BTP' },
    { key: '{{suivi.url}}', label: 'Lien suivi client', example: 'https://.../suivi/...' },
]

export function escapeHtml(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

function formatEur(val?: number | null): string {
    if (val === undefined || val === null || Number.isNaN(Number(val))) return '—'
    return `${Number(val).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
}

export function resolveTemplateString(template: string, ctx: TemplateVariableContext): string {
    const map: Record<string, string> = {
        '{{client.name}}': ctx.client?.name || 'Client',
        '{{client.email}}': ctx.client?.email || '',
        '{{client.city}}': ctx.client?.city || '',
        '{{chantier.name}}': ctx.chantier?.name || 'Votre chantier',
        '{{chantier.address}}': ctx.chantier?.address || '',
        '{{chantier.status}}': ctx.chantier?.status || '',
        '{{devis.reference}}': ctx.devis?.reference || 'En attente',
        '{{devis.total_ht}}': formatEur(ctx.devis?.total_ht),
        '{{devis.total_ttc}}': formatEur(ctx.devis?.total_ttc),
        '{{devis.status}}': ctx.devis?.status || '',
        '{{facture.reference}}': ctx.facture?.reference || 'En attente',
        '{{facture.total_ttc}}': formatEur(ctx.facture?.total_ttc),
        '{{facture.status}}': ctx.facture?.status || '',
        '{{company.name}}': ctx.company?.name || 'Trame',
        '{{company.phone}}': ctx.company?.phone || '',
        '{{company.email}}': ctx.company?.email || '',
        '{{suivi.url}}': ctx.suiviUrl || '',
        '{{node.label}}': ctx.nodeLabel || '',
    }

    let result = template
    for (const [key, value] of Object.entries(map)) {
        result = result.split(key).join(value)
    }
    return result
}

/**
 * Renders a safe, styled HTML email from resolved plain text / template body.
 */
export function buildSafeEmailHtml(params: {
    subject: string
    bodyText: string
    companyName: string
    chantierName: string
    suiviUrl?: string | null
}): string {
    const safeCompany = escapeHtml(params.companyName || 'Trame')
    const safeChantier = escapeHtml(params.chantierName || 'Chantier')
    const safeBodyHtml = escapeHtml(params.bodyText).replace(/\n/g, '<br />')

    const ctaBlock = params.suiviUrl
        ? `<div style="margin-top: 24px; text-align: center;">
            <a href="${escapeHtml(params.suiviUrl)}" style="display: inline-block; padding: 12px 24px; background-color: #2563eb; color: #ffffff; text-decoration: none; border-radius: 10px; font-weight: 600; font-size: 14px;">
                Suivre l'avancement de mon chantier
            </a>
           </div>`
        : ''

    return `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 14px; overflow: hidden;">
            <div style="background: linear-gradient(135deg, #0f172a, #1e293b); padding: 24px 28px; color: #ffffff;">
                <p style="margin: 0; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: #94a3b8;">${safeCompany}</p>
                <h1 style="margin: 6px 0 0; font-size: 20px; font-weight: 700;">${safeChantier}</h1>
            </div>
            <div style="padding: 28px; color: #1f2937; font-size: 15px; line-height: 1.6;">
                <p style="margin: 0;">${safeBodyHtml}</p>
                ${ctaBlock}
            </div>
            <div style="padding: 16px 28px; background: #f8fafc; border-top: 1px solid #e5e7eb; font-size: 12px; color: #64748b;">
                Notification automatique envoyée par ${safeCompany} via Trame.
            </div>
        </div>
    `
}

function escapeIcsText(val: string): string {
    return val
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\n/g, '\\n')
}

function formatIcsDate(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0')
    return (
        date.getUTCFullYear().toString() +
        pad(date.getUTCMonth() + 1) +
        pad(date.getUTCDate()) +
        'T' +
        pad(date.getUTCHours()) +
        pad(date.getUTCMinutes()) +
        pad(date.getUTCSeconds()) +
        'Z'
    )
}

/**
 * Generates an RFC 5545 compliant .ics calendar invitation.
 */
export function generateIcsContent(params: {
    uid: string
    title: string
    date?: string
    time?: string
    location?: string
    description?: string
    organizerName?: string
    organizerEmail?: string
    durationMinutes?: number
}): string {
    let start: Date
    if (params.date) {
        const timePart = params.time && /^\d{2}:\d{2}/.test(params.time) ? params.time : '09:00'
        const parsed = new Date(`${params.date}T${timePart}:00`)
        start = Number.isNaN(parsed.getTime()) ? new Date(Date.now() + 24 * 3600 * 1000) : parsed
    } else {
        start = new Date(Date.now() + 24 * 3600 * 1000)
    }

    const end = new Date(start.getTime() + (params.durationMinutes || 60) * 60 * 1000)
    const now = new Date()

    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Trame BTP//Workflow Engine//FR',
        'CALSCALE:GREGORIAN',
        'METHOD:REQUEST',
        'BEGIN:VEVENT',
        `UID:${params.uid}@trame.app`,
        `DTSTAMP:${formatIcsDate(now)}`,
        `DTSTART:${formatIcsDate(start)}`,
        `DTEND:${formatIcsDate(end)}`,
        `SUMMARY:${escapeIcsText(params.title || 'Rendez-vous Chantier')}`,
        params.location ? `LOCATION:${escapeIcsText(params.location)}` : null,
        params.description ? `DESCRIPTION:${escapeIcsText(params.description)}` : null,
        params.organizerEmail
            ? `ORGANIZER;CN=${escapeIcsText(params.organizerName || 'Trame')}:mailto:${params.organizerEmail}`
            : null,
        'STATUS:CONFIRMED',
        'END:VEVENT',
        'END:VCALENDAR',
    ].filter(Boolean)

    return lines.join('\r\n')
}
