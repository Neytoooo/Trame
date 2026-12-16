import jsPDF from 'jspdf'
import { hydrateCompanySettings } from '@/lib/companySettingsMetadata'

export interface AttestationTvaInput {
    devisReference?: string
    devisName?: string
    dateEmission?: string
    tvaRate?: 10 | 5.5
    chantierName?: string
    chantierAddress?: string
    client?: {
        name?: string | null
        address_line1?: string | null
        zip_code?: string | null
        city?: string | null
    } | null
    company?: any
}

/**
 * Génère l'Attestation Simplifiée de TVA réduite (Cerfa n° 1301-SD — art. 279-0 bis / 278-0 bis A du CGI)
 * pré-remplie pour les travaux d'amélioration, transformation, aménagement et entretien
 * portant sur des locaux à usage d'habitation achevés depuis plus de 2 ans.
 */
export function generateAttestationTvaPDF(input: AttestationTvaInput) {
    const doc = new jsPDF()
    const company = hydrateCompanySettings(input.company || null)
    const rate = input.tvaRate === 5.5 ? '5,5 %' : '10 %'

    const navy: [number, number, number] = [15, 23, 42]
    const slate: [number, number, number] = [51, 65, 85]
    const muted: [number, number, number] = [100, 116, 139]
    const border: [number, number, number] = [203, 213, 225]
    const lightBg: [number, number, number] = [248, 250, 252]

    // En-tête officiel
    doc.setFillColor(...navy)
    doc.rect(14, 14, 182, 20, 'F')
    doc.setTextColor(255, 255, 255)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.text('ATTESTATION SIMPLIFIÉE DE TVA À TAUX RÉDUIT', 105, 22.5, {
        align: 'center',
    })
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.text(
        `Modèle conforme Cerfa n° 1301-SD (Art. 279-0 bis / 278-0 bis A du CGI) — Taux applicable : ${rate}`,
        105,
        29,
        { align: 'center' }
    )

    let y = 42

    // Référence entreprise & devis
    doc.setFillColor(...lightBg)
    doc.setDrawColor(...border)
    doc.roundedRect(14, y, 182, 22, 2, 2, 'FD')
    doc.setTextColor(...navy)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.text('PRESTATAIRE / ENTREPRISE DE TRAVAUX', 18, y + 6)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(...slate)
    doc.text(company?.name || 'Entreprise BTP', 18, y + 11.5)
    const compDetails = [
        company?.address || null,
        company?.siret ? `SIRET : ${company.siret}` : null,
    ]
        .filter(Boolean)
        .join(' — ')
    if (compDetails) {
        doc.setFontSize(7.5)
        doc.setTextColor(...muted)
        doc.text(doc.splitTextToSize(compDetails, 115).slice(0, 1), 18, y + 17)
    }

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(...navy)
    doc.text(`Devis n° ${input.devisReference || '—'}`, 192, y + 8, { align: 'right' })
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...muted)
    const dateStr = input.dateEmission
        ? new Date(input.dateEmission).toLocaleDateString('fr-FR')
        : new Date().toLocaleDateString('fr-FR')
    doc.text(`Date : ${dateStr}`, 192, y + 14, { align: 'right' })

    y += 30

    // 1. Identité du client
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(...navy)
    doc.text('1. IDENTITÉ DU CLIENT (OU DE SON REPRÉSENTANT)', 14, y)
    y += 4

    doc.setFillColor(...lightBg)
    doc.setDrawColor(...border)
    doc.roundedRect(14, y, 182, 24, 2, 2, 'FD')

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(...slate)
    doc.text(`Nom / Raison sociale : ${input.client?.name || '___________________________________________'}`, 18, y + 7)

    const clientAddr = [
        input.client?.address_line1,
        [input.client?.zip_code, input.client?.city].filter(Boolean).join(' '),
    ]
        .filter(Boolean)
        .join(', ')
    doc.text(
        `Adresse : ${clientAddr || '___________________________________________________________'}`,
        18,
        y + 14
    )
    doc.text(
        `Qualité :  [ ] Propriétaire   [ ] Locataire   [ ] Syndic de copropriété   [ ] Autre : ____________`,
        18,
        y + 20.5
    )

    y += 32

    // 2. Nature des locaux
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(...navy)
    doc.text('2. NATURE ET LOCALISATION DES LOCAUX', 14, y)
    y += 5

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(...slate)
    const chantierInfo =
        input.chantierAddress || input.chantierName || clientAddr || 'Même adresse que ci-dessus'
    doc.text(`Adresse des travaux : ${chantierInfo}`, 14, y)
    y += 6
    doc.text(
        "Je soussigné(e) certifie que les travaux à réaliser portent sur un immeuble achevé depuis plus de deux ans à la date de",
        14,
        y
    )
    y += 4.5
    doc.text(
        "commencement des travaux et affecté à l'habitation à l'issue de ces travaux :",
        14,
        y
    )
    y += 6
    doc.text('[ ] Maison ou immeuble individuel          [ ] Immeuble collectif (parties privatives ou communes)', 18, y)
    y += 5.5
    doc.text('[ ] Appartement individuel                     [ ] Autre local affecté principalement à l’habitation', 18, y)

    y += 11

    // 3. Nature des travaux
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(...navy)
    doc.text('3. NATURE DES TRAVAUX & ATTESTATION SUR L’HONNEUR', 14, y)
    y += 5.5

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(...slate)
    const workTitle = input.devisName ? `Objet des travaux : ${input.devisName}` : 'Objet des travaux : Voir devis annexé'
    doc.text(doc.splitTextToSize(workTitle, 180).slice(0, 2), 14, y)
    y += 8

    const checkboxes = [
        "J'atteste que les travaux ne concourent pas, sur une période de deux ans, à la production d'un immeuble neuf au sens du 2° du 2 du I de l'article 257 du CGI.",
        "J'atteste que les travaux n'aboutissent pas à une augmentation de la surface de plancher des locaux existants supérieure à 10 %.",
        `Je demande en conséquence l'application du taux réduit de TVA (${rate}) aux prestations figurant sur le devis et les factures correspondantes.`,
    ]

    for (const line of checkboxes) {
        doc.rect(14, y - 3, 3.2, 3.2)
        const wrapped = doc.splitTextToSize(line, 174)
        doc.text(wrapped, 20, y)
        y += wrapped.length * 4.2 + 2.5
    }

    y += 3

    // 4. Conservation légale
    doc.setFillColor(...lightBg)
    doc.setDrawColor(...border)
    doc.roundedRect(14, y, 182, 16, 2, 2, 'FD')
    doc.setFont('helvetica', 'italic')
    doc.setFontSize(7.5)
    doc.setTextColor(...muted)
    const legalNote =
        "Rappel légal : Je m'engage à conserver une copie de la présente attestation ainsi que toutes les factures ou notes émises par l'entreprise jusqu'au 31 décembre de la cinquième année suivant la réalisation des travaux. En cas de mentions inexactes, je suis solidairement tenu au paiement du complément de taxe."
    doc.text(doc.splitTextToSize(legalNote, 174), 18, y + 5.5)

    y += 24

    // 5. Cadre Signature Client
    doc.setDrawColor(...border)
    doc.roundedRect(14, y, 182, 42, 2.5, 2.5, 'S')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(...navy)
    doc.text('Fait à : ______________________________, le : ____ / ____ / ________', 20, y + 9)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...muted)
    doc.text('Signature du client ou de son représentant (précédée de « Lu et approuvé ») :', 20, y + 17)

    doc.save(`Attestation-TVA-${input.devisReference || 'Devis'}.pdf`)
}
