import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { PvReception } from '@/lib/pvReceptionTypes'
import { extractCompanyLegalFields } from '@/lib/companySettingsMetadata'

export function generatePvReceptionPDF(params: {
    pv: PvReception
    chantier: { name?: string | null; address_line1?: string | null; city?: string | null; zip_code?: string | null }
    companySettings?: any
}) {
    const { pv, chantier, companySettings } = params
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
    const pageW = doc.internal.pageSize.getWidth()
    const pageH = doc.internal.pageSize.getHeight()
    const margin = 15

    // --- 1. EN-TÊTE ENTREPRISE ---
    const legal = extractCompanyLegalFields(companySettings)
    const companyName = companySettings?.name || pv.company_name || 'Entreprise BTP'
    const headerLines = [
        [companySettings?.address, companySettings?.zip_code, companySettings?.city]
            .filter(Boolean)
            .join(' '),
        companySettings?.siret ? `SIRET : ${companySettings.siret}` : '',
        [companySettings?.phone, companySettings?.email].filter(Boolean).join(' • '),
        legal.assurance_decennale ? `Décennale : ${legal.assurance_decennale}` : '',
    ].filter(Boolean)

    let y = 16
    if (companySettings?.logo_url && typeof companySettings.logo_url === 'string' && companySettings.logo_url.startsWith('data:image')) {
        try {
            const imgFmt = companySettings.logo_url.includes('image/png') ? 'PNG' : 'JPEG'
            doc.addImage(companySettings.logo_url, imgFmt, margin, 12, 26, 14)
        } catch {
            // ignore logo format errors
        }
    }

    const textStartX = companySettings?.logo_url?.startsWith('data:image') ? margin + 30 : margin
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(13)
    doc.setTextColor(15, 23, 42)
    doc.text(companyName, textStartX, y)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(71, 85, 105)
    let hy = y + 4.5
    for (const line of headerLines.slice(0, 4)) {
        doc.text(line, textStartX, hy)
        hy += 3.8
    }

    // Badge Document à droite
    doc.setFillColor(15, 23, 42)
    doc.roundedRect(pageW - margin - 66, 12, 66, 20, 2.5, 2.5, 'F')
    doc.setTextColor(255, 255, 255)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.text('PROCÈS-VERBAL DE RÉCEPTION', pageW - margin - 33, 19, { align: 'center' })
    doc.setFontSize(8.5)
    doc.setFont('helvetica', 'normal')
    doc.text(`Réf : ${pv.reference}`, pageW - margin - 33, 24.5, { align: 'center' })
    doc.text(
        `Statut : ${pv.status === 'signed' ? 'SIGNÉ ÉLECTRONIQUEMENT' : 'EN ATTENTE DE SIGNATURE'}`,
        pageW - margin - 33,
        29,
        { align: 'center' }
    )

    // Ligne séparatrice
    y = Math.max(hy + 4, 38)
    doc.setDrawColor(226, 232, 240)
    doc.line(margin, y, pageW - margin, y)
    y += 7

    // --- 2. IDENTIFICATION DU CHANTIER ET DES PARTIES ---
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5)
    doc.setTextColor(15, 23, 42)
    doc.text('1. Identification du chantier et des parties', margin, y)
    y += 4

    const fullAddress = [
        chantier.address_line1 || pv.chantier_address || '',
        [chantier.zip_code, chantier.city].filter(Boolean).join(' '),
    ]
        .filter(Boolean)
        .join(', ')

    const receptionDateLabel = pv.reception_date
        ? new Date(pv.reception_date).toLocaleDateString('fr-FR')
        : new Date().toLocaleDateString('fr-FR')

    autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        theme: 'grid',
        styles: { fontSize: 9, cellPadding: 3, textColor: [30, 41, 59] },
        headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
        head: [['Chantier / Travaux', "Maître d'ouvrage (Client)"]],
        body: [
            [
                `Intitulé : ${chantier.name || pv.chantier_name || 'Chantier'}\nAdresse : ${
                    fullAddress || 'Non renseignée'
                }\nDate de réception : ${receptionDateLabel}`,
                `Nom : ${pv.client_name}\nEmail : ${pv.client_email}\nEntreprise exécutante : ${companyName}${
                    legal.assurance_decennale ? `\nAssurance décennale : ${legal.assurance_decennale}` : ''
                }`,
            ],
        ],
    })

    y = ((doc as any).lastAutoTable?.finalY || y + 28) + 8

    // --- 3. DÉCISION DE RÉCEPTION (ARTICLE 1792-6 DU CODE CIVIL) ---
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5)
    doc.setTextColor(15, 23, 42)
    doc.text('2. Décision de réception des travaux (Art. 1792-6 du Code civil)', margin, y)
    y += 5

    const decisionColor: [number, number, number] = pv.has_reserves ? [217, 119, 6] : [5, 150, 105]
    const decisionBg: [number, number, number] = pv.has_reserves ? [255, 251, 235] : [236, 253, 245]
    doc.setFillColor(...decisionBg)
    doc.setDrawColor(...decisionColor)
    doc.roundedRect(margin, y, pageW - margin * 2, 13, 2, 2, 'FD')

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(...decisionColor)
    const decisionTitle = pv.has_reserves
        ? 'RÉCEPTION PRONONCÉE AVEC RÉSERVES'
        : 'RÉCEPTION PRONONCÉE SANS RÉSERVE'
    doc.text(decisionTitle, margin + 4, y + 5.5)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(51, 65, 85)
    const decisionSub = pv.has_reserves
        ? `Le Maître d'ouvrage accepte les travaux sous réserve de la levée des ${
              pv.reserves?.length || 0
          } point(s) listé(s) ci-dessous.`
        : "Le Maître d'ouvrage déclare accepter l'ensemble des travaux exécutés sans aucune réserve."
    doc.text(decisionSub, margin + 4, y + 10.2)
    y += 18

    // --- 4. LISTE DES RÉSERVES (SI APPLICABLE) ---
    if (pv.has_reserves && pv.reserves && pv.reserves.length > 0) {
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(10)
        doc.setTextColor(15, 23, 42)
        doc.text('3. Liste détaillée des réserves à lever', margin, y)
        y += 3.5

        autoTable(doc, {
            startY: y,
            margin: { left: margin, right: margin },
            theme: 'striped',
            styles: { fontSize: 8.5, cellPadding: 2.8, textColor: [30, 41, 59] },
            headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
            head: [['N°', 'Description précise de la réserve', 'Délai de levée', 'État']],
            body: pv.reserves.map((r, i) => [
                `R${i + 1}`,
                r.description,
                `${r.deadline_days || 15} jours`,
                r.resolved ? 'Levée' : 'À lever',
            ]),
            columnStyles: {
                0: { cellWidth: 14, halign: 'center' },
                2: { cellWidth: 28, halign: 'center' },
                3: { cellWidth: 22, halign: 'center' },
            },
        })

        y = ((doc as any).lastAutoTable?.finalY || y + 20) + 7
    }

    // --- 5. OBSERVATIONS ---
    if (pv.observations?.trim()) {
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(9.5)
        doc.setTextColor(15, 23, 42)
        doc.text('Observations complémentaires :', margin, y)
        y += 4.5
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(8.5)
        doc.setTextColor(51, 65, 85)
        const obsLines = doc.splitTextToSize(pv.observations.trim(), pageW - margin * 2)
        doc.text(obsLines, margin, y)
        y += obsLines.length * 4 + 5
    }

    // --- 6. RAPPEL LÉGAL DES GARANTIES BTP ---
    if (y > pageH - 85) {
        doc.addPage()
        y = 18
    }

    doc.setFillColor(248, 250, 252)
    doc.setDrawColor(226, 232, 240)
    doc.roundedRect(margin, y, pageW - margin * 2, 21, 2, 2, 'FD')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(15, 23, 42)
    doc.text('Effets juridiques de la réception (Articles 1792 et suivants du Code civil)', margin + 4, y + 5)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.8)
    doc.setTextColor(71, 85, 105)
    const legalText = doc.splitTextToSize(
        "La présente réception fixe le point de départ des garanties légales : garantie de parfait achèvement (1 an), garantie de bon fonctionnement / biennale (2 ans) et responsabilité civile décennale (10 ans). Elle entraîne le transfert de la garde de l'ouvrage au Maître d'ouvrage.",
        pageW - margin * 2 - 8
    )
    doc.text(legalText, margin + 4, y + 9.5)
    y += 26

    // --- 7. SIGNATURES & CERTIFICAT DE PREUVE SHA-256 ---
    const boxW = (pageW - margin * 2 - 6) / 2
    const boxH = 42

    // Cadre Entreprise
    doc.setDrawColor(203, 213, 225)
    doc.setFillColor(255, 255, 255)
    doc.roundedRect(margin, y, boxW, boxH, 2, 2, 'FD')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(15, 23, 42)
    doc.text("L'Entreprise exécutante", margin + 4, y + 6)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(71, 85, 105)
    doc.text(companyName, margin + 4, y + 11.5)
    doc.text(`Établi le ${receptionDateLabel}`, margin + 4, y + 16)
    doc.text(`Réf : ${pv.reference}`, margin + 4, y + 20.5)

    // Cadre Maître d'ouvrage (Signature électronique)
    const rightX = margin + boxW + 6
    doc.setDrawColor(pv.status === 'signed' ? 16 : 203, pv.status === 'signed' ? 185 : 213, pv.status === 'signed' ? 129 : 225)
    doc.roundedRect(rightX, y, boxW, boxH, 2, 2, 'FD')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(15, 23, 42)
    doc.text("Le Maître d'ouvrage (Bon pour réception)", rightX + 4, y + 6)

    if (pv.status === 'signed') {
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(7.5)
        doc.setTextColor(5, 150, 105)
        doc.text('SIGNÉ ÉLECTRONIQUEMENT (OTP + SHA-256)', rightX + 4, y + 10.5)

        if (pv.signature_image && pv.signature_image.startsWith('data:image')) {
            try {
                doc.addImage(pv.signature_image, 'PNG', rightX + 6, y + 12, boxW - 12, 18)
            } catch {
                // ignore
            }
        }

        doc.setFont('helvetica', 'normal')
        doc.setFontSize(7.2)
        doc.setTextColor(71, 85, 105)
        const signedDate = pv.signed_at
            ? new Date(pv.signed_at).toLocaleString('fr-FR')
            : receptionDateLabel
        doc.text(`Signataire : ${pv.signer_name || pv.client_name}`, rightX + 4, y + 34)
        doc.text(`Horodatage : ${signedDate} • IP : ${pv.signer_ip || 'N/A'}`, rightX + 4, y + 38)
    } else {
        doc.setFont('helvetica', 'italic')
        doc.setFontSize(8)
        doc.setTextColor(148, 163, 184)
        doc.text('En attente de signature électronique client...', rightX + 4, y + 23)
    }

    // Pied de page empreinte SHA-256
    doc.setFont('courier', 'normal')
    doc.setFontSize(6.8)
    doc.setTextColor(100, 116, 139)
    doc.text(
        `Empreinte d'intégrité SHA-256 : ${pv.document_hash}`,
        margin,
        pageH - 10
    )

    doc.save(`${pv.reference || 'PV-Reception'}.pdf`)
}
