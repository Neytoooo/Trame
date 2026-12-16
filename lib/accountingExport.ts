import { extractFacturePayments, computePaidTotal } from './facturePayments'

function escapeCsvCell(val: unknown): string {
    const str = String(val ?? '')
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`
    }
    return str
}

function fmtAmountFr(val: number): string {
    return (Number(val) || 0).toFixed(2).replace('.', ',')
}

function fmtDateYmd(d?: string | null): string {
    const date = d ? new Date(d) : new Date()
    if (Number.isNaN(date.getTime())) {
        const now = new Date()
        return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
    }
    return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`
}

function fmtDateFr(d?: string | null): string {
    if (!d) return ''
    const date = new Date(d)
    if (Number.isNaN(date.getTime())) return ''
    return date.toLocaleDateString('fr-FR')
}

function triggerTextDownload(filename: string, content: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
}

/**
 * Exporte le journal des factures au format CSV français (séparateur ';', UTF-8 BOM pour Excel).
 */
export function downloadFacturesCSV(factures: any[]) {
    const activeFactures = factures.filter((f) => !f.deleted_at)
    const headers = [
        'Date emission',
        'Echeance',
        'Numero',
        'Type',
        'Client',
        'Chantier',
        'Statut',
        'Total HT (EUR)',
        'TVA (EUR)',
        'Total TTC (EUR)',
        'Encaisse (EUR)',
        'Reste a payer (EUR)',
    ]

    const rows = activeFactures.map((f) => {
        const ht = Number(f.total_ht) || 0
        const ttc = Number(f.total_ttc) || ht
        const tva = ttc - ht
        const payments = extractFacturePayments(f)
        const paid =
            f.status === 'payee' && payments.length === 0
                ? Math.max(0, ttc)
                : computePaidTotal(payments)
        const remaining = f.type === 'avoir' ? 0 : Math.max(0, ttc - paid)

        return [
            fmtDateFr(f.date_emission || f.created_at),
            fmtDateFr(f.date_echeance),
            f.reference || '',
            f.type || 'standard',
            f.chantiers?.clients?.name || 'Client',
            f.chantiers?.name || '',
            f.status || 'en_attente',
            fmtAmountFr(ht),
            fmtAmountFr(tva),
            fmtAmountFr(ttc),
            fmtAmountFr(paid),
            fmtAmountFr(remaining),
        ].map(escapeCsvCell)
    })

    const csv = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n')
    const dateStamp = fmtDateYmd(new Date().toISOString())
    triggerTextDownload(`Journal-Factures-${dateStamp}.csv`, csv, 'text/csv;charset=utf-8;')
}

/**
 * Exporte les factures & avoirs au format FEC normé DGFiP (18 colonnes, séparateur tabulation).
 * Écritures de ventes équilibrées : 411000 (Clients) / 706000 (Prestations BTP) / 445710 (TVA collectée).
 */
export function downloadFacturesFEC(factures: any[], siren = '000000000') {
    const activeFactures = factures
        .filter((f) => !f.deleted_at)
        .sort(
            (a, b) =>
                new Date(a.date_emission || a.created_at || 0).getTime() -
                new Date(b.date_emission || b.created_at || 0).getTime()
        )

    const headers = [
        'JournalCode',
        'JournalLib',
        'EcritureNum',
        'EcritureDate',
        'CompteNum',
        'CompteLib',
        'CompAuxNum',
        'CompAuxLib',
        'PieceRef',
        'PieceDate',
        'EcritureLib',
        'Debit',
        'Credit',
        'EcritureLet',
        'DateLet',
        'ValidDate',
        'Montantdevise',
        'Idevise',
    ]

    const lines: string[] = [headers.join('\t')]

    activeFactures.forEach((f, idx) => {
        const ecritureNum = `VT${String(idx + 1).padStart(6, '0')}`
        const dateYmd = fmtDateYmd(f.date_emission || f.created_at)
        const ref = (f.reference || `FAC-${idx + 1}`).replace(/[\t\r\n]/g, ' ')
        const clientName = (f.chantiers?.clients?.name || 'CLIENT DIVERS').replace(
            /[\t\r\n]/g,
            ' '
        )
        const clientCode = `CLI-${String(f.chantiers?.clients?.id || idx + 1)
            .slice(0, 6)
            .toUpperCase()}`
        const lib = `${f.type === 'avoir' ? 'Avoir' : 'Facture'} ${ref} - ${clientName}`

        const rawHT = Number(f.total_ht) || 0
        const rawTTC = Number(f.total_ttc) || rawHT
        const rawTVA = rawTTC - rawHT

        const isCreditNote = f.type === 'avoir' || rawTTC < 0
        const absHT = Math.abs(rawHT)
        const absTVA = Math.abs(rawTVA)
        const absTTC = Math.abs(rawTTC)

        if (absTTC === 0) return

        const pushLine = (
            compteNum: string,
            compteLib: string,
            compAuxNum: string,
            compAuxLib: string,
            debit: number,
            credit: number
        ) => {
            lines.push(
                [
                    'VT',
                    'Journal des ventes',
                    ecritureNum,
                    dateYmd,
                    compteNum,
                    compteLib,
                    compAuxNum,
                    compAuxLib,
                    ref,
                    dateYmd,
                    lib,
                    fmtAmountFr(debit),
                    fmtAmountFr(credit),
                    '',
                    '',
                    dateYmd,
                    '',
                    'EUR',
                ].join('\t')
            )
        }

        if (!isCreditNote) {
            // Facture standard : Débit 411 TTC / Crédit 706 HT + Crédit 44571 TVA
            pushLine('411000', 'Clients', clientCode, clientName, absTTC, 0)
            pushLine('706000', 'Prestations de travaux BTP', '', '', 0, absHT)
            if (absTVA > 0.001) {
                pushLine('445710', 'TVA collectee', '', '', 0, absTVA)
            }
        } else {
            // Avoir : Crédit 411 TTC / Débit 706 HT + Débit 44571 TVA
            pushLine('411000', 'Clients', clientCode, clientName, 0, absTTC)
            pushLine('706000', 'Prestations de travaux BTP', '', '', absHT, 0)
            if (absTVA > 0.001) {
                pushLine('445710', 'TVA collectee', '', '', absTVA, 0)
            }
        }
    })

    const cleanSiren = (siren || '000000000').replace(/\D/g, '').slice(0, 9).padEnd(9, '0')
    const dateStamp = fmtDateYmd(new Date().toISOString())
    triggerTextDownload(
        `${cleanSiren}FEC${dateStamp}.txt`,
        lines.join('\r\n'),
        'text/plain;charset=utf-8;'
    )
}
