import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { hydrateCompanySettings } from '@/lib/companySettingsMetadata'
import { buildFacturXXml, embedFacturXInPdf } from '@/lib/facturX'
import {
    extractSourceDevisRefFromFactureRef,
    mergeDevisPhotosIntoFactureItems,
} from '@/lib/facturePhotoSync'
import { drawCompanyLogoForPdf, resolveImageForPdf } from './devisPdfBuilder'

/**
 * Format currency helper - Utilise un espace ASCII standard (32)
 * pour éviter les incompatibilités de polices WinAnsi de jsPDF.
 */
const fmtCur = (val: number | string | undefined | null) => {
    const num = Number(val) || 0
    const parts = num.toFixed(2).split('.')
    const intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
    return `${intPart},${parts[1]} €`
}

const fmtDate = (d?: string | Date) => {
    if (!d) return '-'
    try {
        return new Date(d).toLocaleDateString('fr-FR')
    } catch {
        return String(d)
    }
}

async function buildFacturePDFDoc(
    factureInput: any,
    companySettingsInput: any = null,
    options?: { skipDbFallback?: boolean }
): Promise<{ doc: jsPDF; reference: string; pageCount: number; company: any; facture: any }> {
    const doc = new jsPDF()
    const skipDbFallback = Boolean(options?.skipDbFallback)
    const facture = { ...factureInput }

    // 1. Récupération défensive des lignes si absentes ou incomplètes
    if (
        !skipDbFallback &&
        (!facture.factures_items || facture.factures_items.length === 0)
    ) {
        try {
            const { createClient } = await import('@/utils/supabase/client')
            const supabase = createClient()
            const { data: dbItems } = await supabase
                .from('factures_items')
                .select('*')
                .eq('facture_id', facture.id)
                .order('created_at', { ascending: true })

            if (dbItems && dbItems.length > 0) {
                facture.factures_items = dbItems
            }
        } catch (err) {
            console.warn('Impossible de récupérer les lignes depuis Supabase:', err)
        }
    }

    // 1b. Récupération défensive des infos entreprise
    let company = companySettingsInput
    if (!company && !skipDbFallback) {
        try {
            const { createClient } = await import('@/utils/supabase/client')
            const supabase = createClient()
            const { data: dbCompany } = await supabase
                .from('company_settings')
                .select('*')
                .maybeSingle()
            if (dbCompany) company = dbCompany
        } catch {
            // fallback
        }
    }
    company = hydrateCompanySettings(company)

    // Palette de couleurs BTP
    const primaryNavy = [15, 23, 42] as [number, number, number]
    const slateDark = [30, 41, 59] as [number, number, number]
    const slateMuted = [100, 116, 139] as [number, number, number]
    const bgLight = [248, 250, 252] as [number, number, number]
    const borderCard = [226, 232, 240] as [number, number, number]

    // Détermination du type de facture
    const isSituation = facture.type === 'situation'
    const isAcompte = facture.type === 'acompte'
    const isAvoir = facture.type === 'avoir'
    const docTitle = isAvoir
        ? 'FACTURE D’AVOIR'
        : isSituation
        ? `SITUATION DE TRAVAUX N° ${facture.situation_index || 1}`
        : isAcompte
        ? "FACTURE D'ACOMPTE"
        : 'FACTURE'

    // --- 1. EN-TÊTE PRINCIPAL (Logo + Entreprise à gauche, Facture info à droite) ---
    const logoBox = await drawCompanyLogoForPdf(doc, company?.logo_url, 14, 12, 22, 14)
    const companyTextX = logoBox ? 14 + logoBox.width + 4 : 14
    const companyMaxW = 114 - companyTextX

    let leftY = 17
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(13)
    doc.setTextColor(...primaryNavy)
    const compNameLines = doc
        .splitTextToSize(company?.name || 'ENTREPRISE BTP & RÉNOVATION', companyMaxW)
        .slice(0, 2)
    doc.text(compNameLines, companyTextX, leftY)
    leftY += compNameLines.length * 4.5 + 1

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...slateMuted)

    if (company?.address) {
        const addrLines = doc.splitTextToSize(company.address, companyMaxW).slice(0, 2)
        doc.text(addrLines, companyTextX, leftY)
        leftY += addrLines.length * 3.6
    }
    const phoneEmail = [
        company?.phone ? `Tél : ${company.phone}` : null,
        company?.email ? `Email : ${company.email}` : null,
    ]
        .filter(Boolean)
        .join('  |  ')
    if (phoneEmail) {
        const cLines = doc.splitTextToSize(phoneEmail, companyMaxW).slice(0, 2)
        doc.text(cLines, companyTextX, leftY)
        leftY += cLines.length * 3.6
    }
    const legalIds = [
        company?.siret ? `SIRET : ${company.siret}` : null,
        company?.tva_number ? `TVA Intracom : ${company.tva_number}` : null,
    ]
        .filter(Boolean)
        .join('  |  ')
    if (legalIds) {
        doc.text(doc.splitTextToSize(legalIds, companyMaxW).slice(0, 1), companyTextX, leftY)
        leftY += 3.6
    }
    if (logoBox) {
        leftY = Math.max(leftY, 12 + logoBox.height + 2)
    }

    // B. Bloc Facture Titre & Références (Droite)
    const rightX = 120
    let rightY = 18

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(15)
    doc.setTextColor(...primaryNavy)
    doc.text(docTitle, rightX, rightY)

    rightY += 6
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(...slateDark)
    doc.text(`N° ${facture.reference || 'PROVISOIRE'}`, rightX, rightY)

    rightY += 5
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(...slateMuted)
    doc.text(
        `Date d'émission : ${fmtDate(facture.date_emission || facture.created_at)}`,
        rightX,
        rightY
    )

    rightY += 4.5
    doc.text(
        `Date d'échéance : ${fmtDate(facture.date_echeance) || 'À réception'}`,
        rightX,
        rightY
    )

    rightY += 4.5
    const statusText =
        facture.status === 'payee'
            ? 'RÉGLÉE / PAYÉE'
            : facture.status === 'retard'
            ? 'EN RETARD DE PAIEMENT'
            : 'EN ATTENTE DE RÈGLEMENT'
    doc.setFont('helvetica', 'bold')
    if (facture.status === 'payee') {
        doc.setTextColor(16, 149, 93)
    } else if (facture.status === 'retard') {
        doc.setTextColor(225, 29, 72)
    } else {
        doc.setTextColor(217, 119, 6)
    }
    doc.text(`Statut : ${statusText}`, rightX, rightY)

    // --- 2. ENCADRÉS CHANTIER & CLIENT FACTURÉ ---
    const boxY = Math.max(leftY, rightY) + 7
    const boxHeight = 28
    const boxWidth = 88

    // A. Cadre Chantier (Gauche)
    doc.setFillColor(...bgLight)
    doc.setDrawColor(...borderCard)
    doc.roundedRect(14, boxY, boxWidth, boxHeight, 3, 3, 'FD')

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.5)
    doc.setTextColor(...slateMuted)
    doc.text("CHANTIER & LIEU D'INTERVENTION", 18, boxY + 6)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(...primaryNavy)
    const chantierName = facture.chantiers?.name || 'Chantier Rénovation BTP'
    const splitChantier = doc.splitTextToSize(chantierName, boxWidth - 8).slice(0, 2)
    doc.text(splitChantier, 18, boxY + 12)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...slateMuted)
    doc.text('Suivi et facturation des prestations contractuelles', 18, boxY + 23)

    // B. Cadre Client Facturé (Droite)
    const clientX = 108
    doc.setFillColor(...bgLight)
    doc.setDrawColor(...borderCard)
    doc.roundedRect(clientX, boxY, boxWidth, boxHeight, 3, 3, 'FD')

    const client = facture.chantiers?.clients
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.5)
    doc.setTextColor(...slateMuted)
    doc.text("CLIENT FACTURÉ / MAÎTRE D'OUVRAGE", clientX + 4, boxY + 6)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(...primaryNavy)
    doc.text(client?.name || 'Client BTP', clientX + 4, boxY + 12)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...slateMuted)
    let clientSubY = boxY + 17
    if (client?.address_line1) {
        doc.text(client.address_line1, clientX + 4, clientSubY)
        clientSubY += 4
    }
    const clientCity = `${client?.zip_code || ''} ${client?.city || ''}`.trim()
    if (clientCity) {
        doc.text(clientCity, clientX + 4, clientSubY)
    }

    // --- 3. TABLEAU DES PRESTATIONS ---
    const tableStartY = boxY + boxHeight + 8

    const tableColumns = isSituation
        ? ['Désignation des prestations', 'Qté', 'Unité', 'PU HT', 'Avanc.', 'TVA', 'Montant HT']
        : ['Désignation des prestations', 'Qté', 'Unité', 'PU HT', 'TVA', 'Montant HT']

    let rawItems = facture.factures_items || []

    // Si export direct depuis la liste et que des lignes photo n'ont pas encore leur image_url, enrichir depuis le devis source
    const hasZeroPriceWithoutImage = rawItems.some(
        (it: any) =>
            (Number(it.unit_price) || 0) === 0 &&
            (Number(it.quantity) || 0) === 0 &&
            !it.image_url &&
            !it.details?.image_url
    )
    if (!skipDbFallback && hasZeroPriceWithoutImage) {
        try {
            const { createClient } = await import('@/utils/supabase/client')
            const supabase = createClient()
            let srcDevisId: string | null = facture.devis_id || null
            if (!srcDevisId) {
                const guessedRef = extractSourceDevisRefFromFactureRef(facture.reference)
                if (guessedRef) {
                    const { data: d } = await supabase
                        .from('devis')
                        .select('id')
                        .eq('reference', guessedRef)
                        .maybeSingle()
                    if (d?.id) srcDevisId = d.id
                }
            }
            if (srcDevisId) {
                const { data: dItems } = await supabase
                    .from('devis_items')
                    .select('*')
                    .eq('devis_id', srcDevisId)
                    .order('position', { ascending: true })
                if (dItems && dItems.length > 0) {
                    rawItems = mergeDevisPhotosIntoFactureItems(rawItems, dItems)
                }
            }
        } catch {
            // non bloquant
        }
    }

    // Pré-chargement en dataURL des éventuelles photos (locales / Dépôt)
    const resolvedImages = new Map<string, string>()
    await Promise.all(
        rawItems.map(async (item: any) => {
            const rawUrl = item.image_url || item.details?.image_url
            if (rawUrl && typeof rawUrl === 'string' && !resolvedImages.has(rawUrl)) {
                const resolved = await resolveImageForPdf(rawUrl)
                if (resolved) resolvedImages.set(rawUrl, resolved)
            }
        })
    )

    const totalActiveCols = isSituation ? 7 : 6

    const tableRows = rawItems.map((item: any) => {
        const desc = (item.description || '').trim()
        const rawUrl = item.image_url || item.details?.image_url
        const isImage =
            item.item_type === 'image' ||
            item.details?.is_image === true ||
            Boolean(rawUrl)

        if (isImage) {
            const caption =
                desc || item.details?.caption || item.caption || 'Photo / Constat chantier'
            return [
                {
                    content: caption,
                    colSpan: totalActiveCols,
                    styles: {
                        halign: 'center',
                        valign: 'bottom',
                        fontSize: 8,
                        fontStyle: 'italic',
                        textColor: [100, 116, 139],
                        minCellHeight: 52,
                        cellPadding: { bottom: 3 },
                        fillColor: [250, 250, 252],
                    },
                    _isImage: true,
                    _imageUrl: (rawUrl && resolvedImages.get(rawUrl)) || rawUrl,
                },
            ]
        }

        const isSection =
            (item.unit_price === 0 && (!item.unit || item.unit === '')) ||
            item.item_type === 'section' ||
            item.item_type === 'sub_section' ||
            /^[0-9]+\.\s+[A-ZÀ-Ÿ\s&]+$/.test(desc)

        if (isSection) {
            return [
                {
                    content: desc.toUpperCase(),
                    colSpan: totalActiveCols,
                    styles: {
                        fontStyle: 'bold',
                        fillColor: [241, 245, 249],
                        textColor: [15, 23, 42],
                        fontSize: 8.5,
                        cellPadding: { top: 4, bottom: 4, left: 6, right: 6 },
                    },
                },
            ]
        }

        const progress = isSituation ? item.progress_percentage ?? 100 : 100
        const lineHT = item.quantity * item.unit_price * (progress / 100)

        if (isSituation) {
            return [
                desc,
                item.quantity ? String(item.quantity) : '1',
                item.unit || 'u',
                fmtCur(item.unit_price),
                `${progress}%`,
                `${item.tva || 10}%`,
                fmtCur(lineHT),
            ]
        }

        return [
            desc,
            item.quantity ? String(item.quantity) : '1',
            item.unit || 'u',
            fmtCur(item.unit_price),
            `${item.tva || 10}%`,
            fmtCur(lineHT),
        ]
    })

    autoTable(doc, {
        head: [tableColumns],
        body:
            tableRows.length > 0
                ? tableRows
                : [
                      [
                          {
                              content: 'Aucune ligne de prestation enregistrée',
                              colSpan: isSituation ? 7 : 6,
                              styles: {
                                  halign: 'center',
                                  fontStyle: 'italic',
                                  textColor: [150, 150, 150],
                              },
                          },
                      ],
                  ],
        startY: tableStartY,
        theme: 'grid',
        headStyles: {
            fillColor: [30, 41, 59],
            textColor: 255,
            fontStyle: 'bold',
            fontSize: 8.5,
            cellPadding: { top: 3, bottom: 3, left: 2, right: 2 },
        },
        styles: {
            fontSize: 8,
            cellPadding: { top: 2.5, bottom: 2.5, left: 1.5, right: 1.5 },
            textColor: [30, 41, 59],
            lineColor: [226, 232, 240],
            lineWidth: 0.1,
            valign: 'middle',
        },
        alternateRowStyles: {
            fillColor: [250, 250, 252],
        },
        columnStyles: isSituation
            ? {
                  0: { cellWidth: 'auto' },
                  1: { halign: 'center', cellWidth: 14 },
                  2: { halign: 'center', cellWidth: 15 },
                  3: { halign: 'right', cellWidth: 26 },
                  4: { halign: 'center', cellWidth: 16 },
                  5: { halign: 'right', cellWidth: 14 },
                  6: { halign: 'right', cellWidth: 28, fontStyle: 'bold' },
              }
            : {
                  0: { cellWidth: 'auto' },
                  1: { halign: 'center', cellWidth: 16 },
                  2: { halign: 'center', cellWidth: 16 },
                  3: { halign: 'right', cellWidth: 26 },
                  4: { halign: 'right', cellWidth: 16 },
                  5: { halign: 'right', cellWidth: 28, fontStyle: 'bold' },
              },
        didDrawCell: (data) => {
            const cellRaw: any = data.cell.raw
            if (
                cellRaw &&
                cellRaw._isImage &&
                cellRaw._imageUrl &&
                data.column.index === 0
            ) {
                try {
                    const imgW = 75
                    const imgH = 42
                    const imgX = data.cell.x + (data.cell.width - imgW) / 2
                    const imgY = data.cell.y + 4
                    const format =
                        typeof cellRaw._imageUrl === 'string' &&
                        cellRaw._imageUrl.startsWith('data:image/png')
                            ? 'PNG'
                            : 'JPEG'
                    doc.addImage(cellRaw._imageUrl, format, imgX, imgY, imgW, imgH)
                } catch (e) {
                    console.warn('Erreur affichage image facture PDF:', e)
                }
            }
        },
    })

    // --- 4. TOTAUX & VENTILATION DE TVA ---
    let computedHT = 0
    const tvaBreakdown: Record<number, { base: number; amount: number }> = {}

    rawItems.forEach((it: any) => {
        const isImg =
            it.item_type === 'image' ||
            it.details?.is_image === true ||
            Boolean(it.image_url || it.details?.image_url)
        const isSec =
            it.item_type === 'section' ||
            it.item_type === 'sub_section' ||
            (it.unit_price === 0 && (!it.unit || it.unit === ''))
        if (isImg || isSec) return

        const progress = isSituation ? it.progress_percentage ?? 100 : 100
        const lHT = (it.quantity || 0) * (it.unit_price || 0) * (progress / 100)
        computedHT += lHT

        const rate = it.tva || 10
        if (!tvaBreakdown[rate]) {
            tvaBreakdown[rate] = { base: 0, amount: 0 }
        }
        tvaBreakdown[rate].base += lHT
        tvaBreakdown[rate].amount += lHT * (rate / 100)
    })

    const finalHT =
        facture.total_ht !== undefined && facture.total_ht !== null
            ? facture.total_ht
            : computedHT
    const totalTva = Object.values(tvaBreakdown).reduce((sum, v) => sum + v.amount, 0)
    const finalTTC =
        facture.total_ttc !== undefined && facture.total_ttc !== null
            ? facture.total_ttc
            : finalHT + totalTva

    // @ts-ignore
    let summaryY = doc.lastAutoTable.finalY + 8
    if (summaryY > 224) {
        doc.addPage()
        summaryY = 20
    }

    // A. Bloc gauche : Règlement & Coordonnées bancaires
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.setTextColor(...primaryNavy)
    doc.text('MODALITÉS DE RÈGLEMENT', 14, summaryY + 2)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...slateMuted)
    doc.text(
        "Règlement par virement bancaire ou chèque à l'ordre de l'entreprise.",
        14,
        summaryY + 7
    )

    let regY = summaryY + 12
    if (company?.iban) {
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(...slateDark)
        doc.text(`IBAN : ${company.iban}`, 14, regY)
        regY += 4
        if (company?.bic) {
            doc.setFont('helvetica', 'normal')
            doc.setTextColor(...slateMuted)
            doc.text(`BIC : ${company.bic}`, 14, regY)
            regY += 4
        }
    }
    if (company?.assurance_decennale) {
        const zone = company?.zone_geographique_assurance
            ? ` (${company.zone_geographique_assurance})`
            : ''
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(7)
        doc.setTextColor(...slateMuted)
        const decLines = doc
            .splitTextToSize(`Assurance Décennale : ${company.assurance_decennale}${zone}`, 96)
            .slice(0, 2)
        doc.text(decLines, 14, regY + 1)
    }

    // B. Bloc droit : Totaux structurés
    const sumX = 118
    const sumW = 78

    doc.setFillColor(...bgLight)
    doc.setDrawColor(...borderCard)
    doc.roundedRect(sumX, summaryY, sumW, 38, 2.5, 2.5, 'FD')

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(...slateDark)
    doc.text('Total HT Brut :', sumX + 6, summaryY + 7)
    doc.setFont('helvetica', 'bold')
    doc.text(fmtCur(finalHT), sumX + sumW - 6, summaryY + 7, { align: 'right' })

    let tvaY = summaryY + 13
    const tvaRates = Object.keys(tvaBreakdown).map(Number)
    if (tvaRates.length > 0) {
        tvaRates.slice(0, 2).forEach((rate) => {
            doc.setFont('helvetica', 'normal')
            doc.setFontSize(8)
            doc.setTextColor(...slateMuted)
            doc.text(`TVA ${rate}% :`, sumX + 6, tvaY)
            doc.text(fmtCur(tvaBreakdown[rate].amount), sumX + sumW - 6, tvaY, {
                align: 'right',
            })
            tvaY += 4.5
        })
    } else {
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(8)
        doc.setTextColor(...slateMuted)
        doc.text('TVA :', sumX + 6, tvaY)
        doc.text(fmtCur(finalTTC - finalHT), sumX + sumW - 6, tvaY, { align: 'right' })
    }

    const netBoxY = summaryY + 23
    doc.setFillColor(...slateDark)
    doc.roundedRect(sumX + 3, netBoxY, sumW - 6, 12, 2, 2, 'F')

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(255, 255, 255)
    doc.text('NET À PAYER TTC :', sumX + 6, netBoxY + 7.5)
    doc.setFontSize(9.5)
    doc.text(fmtCur(finalTTC), sumX + sumW - 6, netBoxY + 7.5, { align: 'right' })

    // --- 5. PIED DE PAGE LÉGAL BTP + PAGINATION ---
    const totalPages = doc.getNumberOfPages()
    const footerParts: string[] = []
    if (company?.legal_form) footerParts.push(company.legal_form)
    footerParts.push(
        company?.footer_text ||
            "Pénalités de retard : 3 fois le taux d'intérêt légal. Indemnité forfaitaire de 40 € pour frais de recouvrement en cas de retard (Art. L441-6 du Code de Commerce). Pas d'escompte pour règlement anticipé."
    )
    const splitFooter = doc.splitTextToSize(footerParts.join(' — '), 166).slice(0, 3)

    for (let page = 1; page <= totalPages; page++) {
        doc.setPage(page)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(6.5)
        doc.setTextColor(...slateMuted)
        if (page === totalPages) {
            const startY = 286.5 - splitFooter.length * 3.1
            doc.text(splitFooter, 14, startY)
            doc.setFontSize(6.2)
            doc.text(
                'Format hybride Factur-X 1.0 (EN 16931) — Fichier factur-x.xml intégré',
                14,
                290
            )
        }
        doc.setFontSize(7)
        doc.text(`Page ${page} / ${totalPages}`, 196, 289, { align: 'right' })
    }

    return {
        doc,
        reference: facture.reference || 'BTP',
        pageCount: totalPages,
        company,
        facture,
    }
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
    let binary = ''
    const chunkSize = 0x8000
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
    }
    return btoa(binary)
}

export const generateFacturePDF = async (
    factureInput: any,
    companySettingsInput: any = null,
    returnBase64 = false
) => {
    const { doc, reference, company, facture } = await buildFacturePDFDoc(
        factureInput,
        companySettingsInput
    )

    let finalPdfBytes: Uint8Array | null = null
    try {
        const rawBytes = new Uint8Array(doc.output('arraybuffer'))
        const facturXXml = buildFacturXXml(facture, company)
        finalPdfBytes = await embedFacturXInPdf(rawBytes, facturXXml, {
            reference,
            companyName: company?.name,
            issueDate: facture?.date_emission || facture?.created_at,
        })
    } catch (err) {
        console.warn('[Factur-X] Embedding fallback vers PDF standard:', err)
    }

    if (returnBase64) {
        if (finalPdfBytes) {
            return `data:application/pdf;base64,${uint8ArrayToBase64(finalPdfBytes)}`
        }
        return doc.output('datauristring')
    }

    if (finalPdfBytes && typeof window !== 'undefined') {
        const blob = new Blob([finalPdfBytes as unknown as BlobPart], {
            type: 'application/pdf',
        })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `Facture-${reference}.pdf`
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        setTimeout(() => URL.revokeObjectURL(url), 1500)
        return
    }

    doc.save(`Facture-${reference}.pdf`)
}

export const generateFacturePDFPreview = async (
    factureInput: any,
    companySettingsInput: any = null
): Promise<{ blobUrl: string; pageCount: number }> => {
    const { doc, pageCount } = await buildFacturePDFDoc(
        factureInput,
        companySettingsInput,
        { skipDbFallback: true }
    )
    const blob = doc.output('blob')
    const blobUrl = URL.createObjectURL(blob)
    return { blobUrl, pageCount }
}

export {
    generateCustomDevisPDF,
    generateCustomDevisPDFPreview,
} from './devisPdfBuilder'
