import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { DevisPdfColumnConfig, DEFAULT_PDF_PRESETS } from '@/types/pdfExport'
import { extractDevisBtpMetadata } from '@/lib/devisMetadata'
import { hydrateCompanySettings } from '@/lib/companySettingsMetadata'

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

const pdfImageDataUrlCache = new Map<string, string>()

export async function resolveImageForPdf(url: string): Promise<string | null> {
    if (!url || typeof url !== 'string') return null
    if (url.startsWith('data:image/')) return url
    if (pdfImageDataUrlCache.has(url)) return pdfImageDataUrlCache.get(url)!
    if (typeof window === 'undefined') return null
    try {
        const res = await fetch(url)
        if (!res.ok) return null
        const blob = await res.blob()
        const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onloadend = () => resolve(String(reader.result || ''))
            reader.onerror = () => reject(new Error('FileReader error'))
            reader.readAsDataURL(blob)
        })
        if (dataUrl.startsWith('data:image/')) {
            pdfImageDataUrlCache.set(url, dataUrl)
            return dataUrl
        }
        return null
    } catch {
        return null
    }
}

export async function drawCompanyLogoForPdf(
    doc: jsPDF,
    logoUrl: string | null | undefined,
    x: number,
    y: number,
    maxW = 22,
    maxH = 14
): Promise<{ width: number; height: number } | null> {
    if (!logoUrl) return null
    const dataUrl = await resolveImageForPdf(logoUrl)
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return null
    // jsPDF ne supporte pas directement SVG brut sans conversion canvas
    if (dataUrl.startsWith('data:image/svg')) return null

    let drawW = maxW
    let drawH = maxH
    if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
        try {
            const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
                const img = new Image()
                img.onload = () => resolve({ w: img.naturalWidth || maxW, h: img.naturalHeight || maxH })
                img.onerror = () => reject(new Error('Image load error'))
                img.src = dataUrl
            })
            if (dims.w > 0 && dims.h > 0) {
                const ratio = Math.min(maxW / dims.w, maxH / dims.h)
                drawW = dims.w * ratio
                drawH = dims.h * ratio
            }
        } catch {
            // keep default bounds
        }
    }

    try {
        const format = dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG'
        doc.addImage(dataUrl, format, x, y, drawW, drawH)
        return { width: drawW, height: drawH }
    } catch {
        return null
    }
}

async function buildCustomDevisPDFDoc(
    devisInput: any,
    configInput?: DevisPdfColumnConfig,
    companySettingsInput: any = null,
    options?: { skipDbFallback?: boolean }
): Promise<{ doc: jsPDF; reference: string; pageCount: number }> {
    const doc = new jsPDF()
    const skipDbFallback = Boolean(options?.skipDbFallback)

    // Support des deux formats d'appel :
    // A) Objet enveloppé { devis, items, client, chantier, companySettings, columnConfig }
    // B) devisInput direct, configInput, companySettingsInput
    const isWrapped = Boolean(devisInput?.devis)
    const baseDevis = isWrapped ? devisInput.devis : devisInput
    const devis = { ...baseDevis }

    const config: DevisPdfColumnConfig =
        configInput || devisInput?.columnConfig || DEFAULT_PDF_PRESETS.ARCHITECTE_MOE.config
    let company = companySettingsInput || devisInput?.companySettings || null

    if (isWrapped) {
        if (devisInput.items && devisInput.items.length > 0) {
            devis.devis_items = devisInput.items
        }
        if (devisInput.chantier) {
            devis.chantiers = {
                ...devisInput.chantier,
                clients: devisInput.client || devisInput.chantier.clients,
            }
        }
    }

    // 1. Récupération défensive des lignes si absentes (désactivé en mode aperçu live)
    if (!skipDbFallback && (!devis.devis_items || devis.devis_items.length === 0)) {
        try {
            const { createClient } = await import('@/utils/supabase/client')
            const supabase = createClient()
            const { data: dbItems } = await supabase
                .from('devis_items')
                .select('*')
                .eq('devis_id', devis.id)
                .order('position', { ascending: true })

            if (dbItems && dbItems.length > 0) {
                devis.devis_items = dbItems
            }
        } catch (err) {
            console.warn('Impossible de récupérer les lignes du devis:', err)
        }
    }

    // Palette BTP
    const primaryNavy = [15, 23, 42] as [number, number, number]
    const slateDark = [30, 41, 59] as [number, number, number]
    const slateMuted = [100, 116, 139] as [number, number, number]
    const bgLight = [248, 250, 252] as [number, number, number]
    const borderCard = [226, 232, 240] as [number, number, number]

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

    // Extraction des métadonnées métier BTP persistées
    const btpMeta = extractDevisBtpMetadata(devis)
    const acomptePct =
        typeof btpMeta.acomptePct === 'number' && btpMeta.acomptePct >= 0
            ? btpMeta.acomptePct
            : 30

    // Pré-chargement en dataURL des éventuelles images relatives (Dépôt photos)
    const rawItems = devis.devis_items || []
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

    // En-tête gauche : Logo + Entreprise
    const logoBox = await drawCompanyLogoForPdf(doc, company?.logo_url, 14, 12, 22, 14)
    const companyTextX = logoBox ? 14 + logoBox.width + 4 : 14
    const companyMaxW = 114 - companyTextX

    let leftY = 17
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(13)
    doc.setTextColor(...primaryNavy)
    const companyNameLines = doc
        .splitTextToSize(company?.name || 'ENTREPRISE BTP & RÉNOVATION', companyMaxW)
        .slice(0, 2)
    doc.text(companyNameLines, companyTextX, leftY)
    leftY += companyNameLines.length * 4.5 + 1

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
        const contactLines = doc.splitTextToSize(phoneEmail, companyMaxW).slice(0, 2)
        doc.text(contactLines, companyTextX, leftY)
        leftY += contactLines.length * 3.6
    }
    const legalIds = [
        company?.siret ? `SIRET : ${company.siret}` : null,
        company?.tva_number ? `TVA : ${company.tva_number}` : null,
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

    // En-tête droite : Références devis
    const rightX = 120
    let rightY = 18

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(15)
    doc.setTextColor(...primaryNavy)
    doc.text('DEVIS PRO BTP', rightX, rightY)

    rightY += 6
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(...slateDark)
    doc.text(`N° ${devis.reference || 'PROVISOIRE'}`, rightX, rightY)

    rightY += 5
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(...slateMuted)
    doc.text(`Date : ${fmtDate(devis.date_emission || devis.created_at)}`, rightX, rightY)

    rightY += 4.5
    doc.text("Validité de l'offre : 30 jours", rightX, rightY)

    const contactName = (btpMeta.commercial || btpMeta.technicien || '').trim()
    if (contactName) {
        rightY += 4.5
        doc.text(`Interlocuteur : ${contactName}`, rightX, rightY)
    }

    // Cadres Chantier & Client / Payeur
    const boxY = Math.max(leftY, rightY) + 7
    const boxHeight = 30
    const boxWidth = 88

    // Cadre Chantier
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
    const chantierName = devis.chantiers?.name || devis.name || 'Projet BTP'
    doc.text(doc.splitTextToSize(chantierName, boxWidth - 8).slice(0, 1), 18, boxY + 12)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...slateMuted)
    let chSubY = boxY + 17.5
    if (
        devis.name &&
        devis.chantiers?.name &&
        devis.name.trim() !== devis.chantiers.name.trim()
    ) {
        doc.text(doc.splitTextToSize(devis.name.trim(), boxWidth - 8).slice(0, 1), 18, chSubY)
        chSubY += 4
    }
    const missionLabel = [btpMeta.metier?.trim(), btpMeta.missionType?.trim()]
        .filter(Boolean)
        .join(' · ')
    if (missionLabel) {
        doc.text(doc.splitTextToSize(missionLabel, boxWidth - 8).slice(0, 1), 18, chSubY)
    }

    // Cadre Client / Payeur
    const clientX = 108
    doc.setFillColor(...bgLight)
    doc.setDrawColor(...borderCard)
    doc.roundedRect(clientX, boxY, boxWidth, boxHeight, 3, 3, 'FD')

    const client = devis.chantiers?.clients
    const displayClientName =
        (btpMeta.payeurName || '').trim() || client?.name || 'Client'
    const displayAddress = (btpMeta.payeurAddress || '').trim()

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.5)
    doc.setTextColor(...slateMuted)
    doc.text("CLIENT / MAÎTRE D'OUVRAGE", clientX + 4, boxY + 6)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(...primaryNavy)
    doc.text(
        doc.splitTextToSize(displayClientName, boxWidth - 8).slice(0, 1),
        clientX + 4,
        boxY + 12
    )

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...slateMuted)
    let cY = boxY + 17.5
    if (displayAddress) {
        const addrLines = doc.splitTextToSize(displayAddress, boxWidth - 8).slice(0, 2)
        doc.text(addrLines, clientX + 4, cY)
    } else {
        if (client?.address_line1) {
            doc.text(client.address_line1, clientX + 4, cY)
            cY += 4
        }
        const cCity = `${client?.zip_code || ''} ${client?.city || ''}`.trim()
        if (cCity) doc.text(cCity, clientX + 4, cY)
    }

    // 2. CONSTRUCTION DYNAMIQUE DES COLONNES DU TABLEAU (SELON CONFIG)
    const tableStartY = boxY + boxHeight + 8
    const tableColumns: string[] = []
    const columnStyles: Record<number, any> = {}
    let colIdx = 0

    if (config.showReference) {
        tableColumns.push('Réf.')
        columnStyles[colIdx++] = { cellWidth: 18, halign: 'center' }
    }

    tableColumns.push('Désignation des prestations')
    columnStyles[colIdx++] = { cellWidth: 'auto' }

    if (config.showQuantity) {
        tableColumns.push('Qté')
        columnStyles[colIdx++] = { cellWidth: 14, halign: 'center' }
    }

    if (config.showUnit) {
        tableColumns.push('Unité')
        columnStyles[colIdx++] = { cellWidth: 14, halign: 'center' }
    }

    if (config.showUnitPrice) {
        tableColumns.push('PU HT')
        columnStyles[colIdx++] = { cellWidth: 26, halign: 'right' }
    }

    if (config.showTotalHT) {
        tableColumns.push('Montant HT')
        columnStyles[colIdx++] = { cellWidth: 28, halign: 'right', fontStyle: 'bold' }
    }

    const totalActiveColumns = tableColumns.length

    const tableRows = rawItems.map((item: any) => {
        const desc = (item.description || '').trim()
        const isImage =
            item.item_type === 'image' ||
            item.details?.is_image === true ||
            Boolean(item.image_url)

        if (isImage) {
            const caption =
                desc || item.details?.caption || item.caption || 'Photo / Constat chantier'
            const rawUrl = item.image_url || item.details?.image_url
            return [
                {
                    content: caption,
                    colSpan: totalActiveColumns,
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
                    colSpan: totalActiveColumns,
                    styles: {
                        fontStyle: 'bold',
                        fillColor: [241, 245, 249],
                        textColor: [15, 23, 42],
                        fontSize: 8.5,
                        cellPadding: { top: 3.5, bottom: 3.5, left: 4, right: 4 },
                    },
                },
            ]
        }

        const lineHT =
            (item.quantity || 1) *
            (item.unit_price || 0) *
            (1 - (item.discount_pct || 0) / 100)
        const rowCells: any[] = []

        if (config.showReference) {
            rowCells.push(item.reference || item.details?.reference || '-')
        }

        let displayedDesc = ''
        if (config.showDescription) {
            displayedDesc = desc
            const complement = (item.complement || item.details?.complement || '').trim()
            if (complement && !desc.toLowerCase().includes(complement.toLowerCase())) {
                displayedDesc += `\n${complement}`
            }
        } else {
            displayedDesc = desc.split('\n')[0].trim()
        }
        rowCells.push(displayedDesc)

        if (config.showQuantity) {
            rowCells.push(item.quantity ? String(item.quantity) : '1')
        }

        if (config.showUnit) {
            rowCells.push(item.unit || 'u')
        }

        if (config.showUnitPrice) {
            rowCells.push(fmtCur(item.unit_price))
        }

        if (config.showTotalHT) {
            rowCells.push(fmtCur(lineHT))
        }

        return rowCells
    })

    autoTable(doc, {
        head: [tableColumns],
        body:
            tableRows.length > 0
                ? tableRows
                : [
                      [
                          {
                              content: 'Aucune prestation enregistrée',
                              colSpan: totalActiveColumns,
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
        alternateRowStyles: { fillColor: [250, 250, 252] },
        columnStyles,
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
                    console.warn('Erreur affichage image PDF:', e)
                }
            }
        },
    })

    // 3. PIED FIXE DU DOCUMENT (SOUS-TOTAL HT, TVA, TOTAL TTC, SIGNATURE)
    // @ts-ignore
    let summaryY = doc.lastAutoTable.finalY + 8
    if (summaryY > 218) {
        doc.addPage()
        summaryY = 20
    }

    const showFinancialTotals = config.showTotals !== false

    // Cadre signature
    const sigWidth = showFinancialTotals ? 88 : 182
    doc.setFillColor(...bgLight)
    doc.setDrawColor(...borderCard)
    doc.roundedRect(14, summaryY, sigWidth, 40, 2.5, 2.5, 'FD')

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.setTextColor(...primaryNavy)
    doc.text('BON POUR ACCORD & COMMANDE', 18, summaryY + 7)

    const sig = devis.signature
    if (sig && sig.status === 'signed') {
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(7.5)
        doc.setTextColor(16, 149, 93)
        const signedDate = sig.signed_at
            ? new Date(sig.signed_at).toLocaleString('fr-FR')
            : ''
        doc.text(
            `SIGNÉ ÉLECTRONIQUEMENT par ${sig.signer_name || 'Client'}`,
            18,
            summaryY + 12
        )
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(6.5)
        doc.setTextColor(...slateMuted)
        const proofLine = [
            signedDate ? `Le ${signedDate}` : null,
            sig.otp_verified ? 'OTP vérifié' : null,
            sig.document_hash
                ? `SHA-256: ${String(sig.document_hash).slice(0, 14)}...`
                : null,
        ]
            .filter(Boolean)
            .join('  |  ')
        doc.text(proofLine, 18, summaryY + 16)
        if (
            sig.signature_image &&
            typeof sig.signature_image === 'string' &&
            sig.signature_image.startsWith('data:image/png')
        ) {
            try {
                doc.addImage(sig.signature_image, 'PNG', 18, summaryY + 18, 46, 18)
            } catch (err) {
                console.warn('Erreur ajout image signature PDF:', err)
            }
        }
    } else {
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(7.5)
        doc.setTextColor(...slateMuted)
        doc.text(
            "Mention manuscrite 'Bon pour accord' + Date et Signature :",
            18,
            summaryY + 12
        )
    }

    // Cadre Totaux financiers
    if (showFinancialTotals) {
        const sumX = 118
        const sumW = 78
        doc.setFillColor(...bgLight)
        doc.setDrawColor(...borderCard)
        doc.roundedRect(sumX, summaryY, sumW, 40, 2.5, 2.5, 'FD')

        const totalHT = devis.total_ht || 0
        const totalTTC = devis.total_ttc || totalHT * 1.1

        doc.setFont('helvetica', 'normal')
        doc.setFontSize(8.5)
        doc.setTextColor(...slateDark)
        doc.text('Total HT Brut :', sumX + 6, summaryY + 7)
        doc.setFont('helvetica', 'bold')
        doc.text(fmtCur(totalHT), sumX + sumW - 6, summaryY + 7, { align: 'right' })

        doc.setFont('helvetica', 'normal')
        doc.text('TVA estimée :', sumX + 6, summaryY + 13)
        doc.text(fmtCur(totalTTC - totalHT), sumX + sumW - 6, summaryY + 13, {
            align: 'right',
        })

        const netBoxY = summaryY + 17.5
        doc.setFillColor(...slateDark)
        doc.roundedRect(sumX + 3, netBoxY, sumW - 6, 11.5, 2, 2, 'F')

        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8.5)
        doc.setTextColor(255, 255, 255)
        doc.text('TOTAL DEVIS TTC :', sumX + 6, netBoxY + 7.5)
        doc.setFontSize(9.5)
        doc.text(fmtCur(totalTTC), sumX + sumW - 6, netBoxY + 7.5, { align: 'right' })

        if (acomptePct > 0) {
            const acompteVal = (totalTTC * acomptePct) / 100
            doc.setFont('helvetica', 'normal')
            doc.setFontSize(7.5)
            doc.setTextColor(...slateMuted)
            doc.text(`Acompte à la commande (${acomptePct}%) :`, sumX + 6, summaryY + 35.5)
            doc.setFont('helvetica', 'bold')
            doc.setTextColor(...slateDark)
            doc.text(fmtCur(acompteVal), sumX + sumW - 6, summaryY + 35.5, {
                align: 'right',
            })
        }
    }

    // Mentions légales BTP (Assurance Décennale, IBAN/BIC, RCS) & pagination exacte sur chaque page
    const totalPages = doc.getNumberOfPages()
    const footerParts: string[] = []
    if (company?.assurance_decennale) {
        const zone = company?.zone_geographique_assurance
            ? ` (Zone : ${company.zone_geographique_assurance})`
            : ''
        footerParts.push(`Assurance Décennale : ${company.assurance_decennale}${zone}`)
    }
    const bankLine = [
        company?.iban ? `IBAN : ${company.iban}` : null,
        company?.bic ? `BIC : ${company.bic}` : null,
    ]
        .filter(Boolean)
        .join('  |  ')
    if (bankLine) footerParts.push(bankLine)
    if (company?.legal_form) footerParts.push(company.legal_form)

    const baseTerms =
        company?.footer_text ||
        `Offre valable 30 jours à compter de la date d'émission. Acompte de ${acomptePct}% à la commande, solde à réception de facture.`
    footerParts.push(baseTerms)

    const combinedFooter = footerParts.join(' — ')
    const splitFooter = doc.splitTextToSize(combinedFooter, 166).slice(0, 3)

    for (let page = 1; page <= totalPages; page++) {
        doc.setPage(page)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(6.5)
        doc.setTextColor(...slateMuted)
        if (page === totalPages) {
            const startFooterY = 290 - splitFooter.length * 3.1
            doc.text(splitFooter, 14, startFooterY)
        }
        doc.setFontSize(7)
        doc.text(`Page ${page} / ${totalPages}`, 196, 289, { align: 'right' })
    }

    return {
        doc,
        reference: devis.reference || 'BTP',
        pageCount: totalPages,
    }
}

export const generateCustomDevisPDF = async (
    devisInput: any,
    configInput?: DevisPdfColumnConfig,
    companySettingsInput: any = null,
    returnBase64 = false
) => {
    const { doc, reference } = await buildCustomDevisPDFDoc(
        devisInput,
        configInput,
        companySettingsInput
    )

    if (returnBase64) {
        return doc.output('datauristring')
    } else {
        doc.save(`Devis-${reference}.pdf`)
    }
}

export const generateCustomDevisPDFPreview = async (
    devisInput: any,
    configInput?: DevisPdfColumnConfig,
    companySettingsInput: any = null
): Promise<{ blobUrl: string; pageCount: number }> => {
    const { doc, pageCount } = await buildCustomDevisPDFDoc(
        devisInput,
        configInput,
        companySettingsInput,
        { skipDbFallback: true }
    )
    const blob = doc.output('blob')
    const blobUrl = URL.createObjectURL(blob)
    return { blobUrl, pageCount }
}
