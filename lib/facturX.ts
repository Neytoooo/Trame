import { AFRelationship, PDFDocument, PDFName } from 'pdf-lib'
import { extractCompanyLegalFields } from '@/lib/companySettingsMetadata'

export interface FacturXReadiness {
    ready: boolean
    score: number
    warnings: string[]
    profile: 'EN 16931'
    typeCode: '380' | '381' | '386'
}

function escapeXml(value: any): string {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;')
        .trim()
}

function formatDate102(dateLike?: string | Date | null): string {
    const d = dateLike ? new Date(dateLike) : new Date()
    if (Number.isNaN(d.getTime())) {
        const now = new Date()
        return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
            now.getDate()
        ).padStart(2, '0')}`
    }
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
        d.getDate()
    ).padStart(2, '0')}`
}

function fmtAmount(n: number): string {
    return (Number.isFinite(n) ? n : 0).toFixed(2)
}

function fmtQty(n: number): string {
    return (Number.isFinite(n) ? n : 0).toFixed(4).replace(/\.?0+$/, '') || '0'
}

/**
 * Mappe les unités BTP courantes vers les codes officiels UN/ECE Recommendation 20 (EN 16931)
 */
function mapBtpUnitToUneceCode(unit?: string | null): string {
    const u = (unit || '').trim().toLowerCase()
    if (u === 'm²' || u === 'm2') return 'MTK'
    if (u === 'ml' || u === 'm') return 'MTR'
    if (u === 'm³' || u === 'm3') return 'MTQ'
    if (u === 'h' || u === 'hr' || u === 'heure' || u === 'heures') return 'HUR'
    if (u === 'j' || u === 'jour' || u === 'jours') return 'DAY'
    if (u === 'kg') return 'KGM'
    if (u === 't' || u === 'tonne') return 'TNE'
    if (u === 'l' || u === 'litre') return 'LTR'
    if (u === 'ens' || u === 'forfait' || u === 'ft' || u === 'u' || !u) return 'C62'
    return 'C62'
}

function getFactureTypeCode(factureType?: string | null): '380' | '381' | '386' {
    const t = (factureType || '').toLowerCase()
    if (t === 'avoir') return '381' // Credit Note (UNTDID 1001)
    if (t === 'acompte') return '386' // Prepayment Invoice (UNTDID 1001)
    return '380' // Commercial Invoice (UNTDID 1001)
}

function cleanSiret(raw?: string | null): string {
    return String(raw || '').replace(/\s+/g, '').replace(/[^0-9]/g, '')
}

function cleanIban(raw?: string | null): string {
    return String(raw || '').replace(/\s+/g, '').toUpperCase()
}

function normalizeFactureLines(facture: any): Array<{
    description: string
    quantity: number
    unit: string
    unitPrice: number
    tvaRate: number
    lineTotalHt: number
}> {
    const rawItems: any[] = Array.isArray(facture?.items)
        ? facture.items
        : Array.isArray(facture?.factures_items)
        ? facture.factures_items
        : []

    const isSituation = String(facture?.type || '').toLowerCase() === 'situation'
    const isAvoir = String(facture?.type || '').toLowerCase() === 'avoir'

    const lines = rawItems
        .filter((it) => {
            if (!it) return false
            const isSection =
                it.item_type === 'section' ||
                it.item_type === 'sub_section' ||
                it.details?.is_sub_section === true
            const isImage =
                it.item_type === 'image' ||
                it.details?.is_image === true ||
                Boolean(it.image_url || it.details?.image_url)
            return !isSection && !isImage
        })
        .map((it) => {
            const baseQty = Number(it.quantity) || 0
            const progressRatio = isSituation
                ? Math.max(0, Math.min(100, Number(it.progress_percentage ?? 100))) / 100
                : 1
            const effectiveQty = Math.round(baseQty * progressRatio * 10000) / 10000
            const rawPu = Number(it.unit_price) || 0
            // Dans UN/CEFACT 381 (Avoir), les montants unitaires/lignes sont exprimés en positif
            const unitPrice = isAvoir ? Math.abs(rawPu) : rawPu
            const qty = isAvoir ? Math.abs(effectiveQty) : effectiveQty
            const tvaRate =
                it.tva !== undefined && it.tva !== null && !Number.isNaN(Number(it.tva))
                    ? Number(it.tva)
                    : 20
            const lineTotalHt = Math.round(qty * unitPrice * 100) / 100

            return {
                description: (it.description || 'Prestation BTP').trim(),
                quantity: qty,
                unit: it.unit || 'u',
                unitPrice,
                tvaRate,
                lineTotalHt,
            }
        })

    // Fallback si la facture (ex: acompte forfaitaire) n'a pas de lignes détaillées
    if (lines.length === 0) {
        const totalHt = Math.abs(Number(facture?.total_ht) || 0)
        const totalTtc = Math.abs(Number(facture?.total_ttc) || totalHt)
        const inferredRate =
            totalHt > 0 ? Math.round(((totalTtc - totalHt) / totalHt) * 1000) / 10 : 20
        lines.push({
            description:
                facture?.type === 'acompte'
                    ? `Acompte travaux — ${facture?.chantierName || facture?.chantiers?.name || facture?.reference || ''}`.trim()
                    : `Prestation travaux — ${facture?.reference || 'Facture'}`,
            quantity: 1,
            unit: 'forfait',
            unitPrice: totalHt,
            tvaRate: Number.isFinite(inferredRate) ? inferredRate : 20,
            lineTotalHt: totalHt,
        })
    }

    return lines
}

/**
 * Évalue le niveau de conformité Factur-X EN 16931 d'une facture avant export
 */
export function validateFacturXReadiness(
    facture: any,
    companySettings: any
): FacturXReadiness {
    const legal = extractCompanyLegalFields(companySettings)
    const warnings: string[] = []

    const companyName = companySettings?.name?.trim()
    const siret = cleanSiret(companySettings?.siret)
    const tvaNum = (legal.tva_number || companySettings?.tva_number || '').trim()
    const iban = cleanIban(legal.iban || companySettings?.iban)
    const clientObj = facture?.client || facture?.chantiers?.clients || null
    const clientName = clientObj?.name?.trim()
    const ref = (facture?.reference || '').trim()

    if (!companyName) warnings.push("Nom d'entreprise manquant (Paramètres)")
    if (siret.length < 9) warnings.push('SIRET / SIREN vendeur manquant (Paramètres)')
    if (!tvaNum) warnings.push('N° TVA intracommunautaire recommandé (Paramètres)')
    if (!iban) warnings.push('IBAN vendeur manquant pour virement SEPA (Paramètres)')
    if (!clientName) warnings.push('Nom du client / acheteur manquant')
    if (!ref) warnings.push('Référence facture manquante')

    const totalChecks = 6
    const passed = totalChecks - warnings.length
    const score = Math.round((passed / totalChecks) * 100)

    return {
        ready: Boolean(companyName && siret.length >= 9 && clientName && ref),
        score,
        warnings,
        profile: 'EN 16931',
        typeCode: getFactureTypeCode(facture?.type),
    }
}

/**
 * Génère le fichier XML officiel Factur-X 1.0 (Cross Industry Invoice D16B — profil EN 16931)
 */
export function buildFacturXXml(facture: any, companySettings: any): string {
    const legal = extractCompanyLegalFields(companySettings)
    const typeCode = getFactureTypeCode(facture?.type)
    const reference = (facture?.reference || 'FAC-BTP').trim()
    const issueDate = formatDate102(facture?.date_emission || facture?.created_at)
    const dueDate = facture?.date_echeance ? formatDate102(facture.date_echeance) : issueDate

    const sellerName = companySettings?.name?.trim() || 'Entreprise BTP'
    const sellerSiret = cleanSiret(companySettings?.siret)
    const sellerSiren = sellerSiret.length >= 9 ? sellerSiret.slice(0, 9) : sellerSiret
    const sellerTva = (legal.tva_number || companySettings?.tva_number || '').trim()
    const sellerAddress = (companySettings?.address || '').trim()
    const sellerEmail = (companySettings?.email || '').trim()
    const sellerIban = cleanIban(legal.iban || companySettings?.iban)
    const sellerBic = (legal.bic || companySettings?.bic || '').trim().toUpperCase()

    const clientObj = facture?.client || facture?.chantiers?.clients || {}
    const buyerName = (clientObj?.name || 'Client').trim()
    const buyerAddress = (clientObj?.address_line1 || '').trim()
    const buyerZip = (clientObj?.zip_code || '').trim()
    const buyerCity = (clientObj?.city || '').trim()
    const buyerEmail = (clientObj?.billing_email || clientObj?.email || '').trim()
    const chantierName = (facture?.chantierName || facture?.chantiers?.name || '').trim()

    const lines = normalizeFactureLines(facture)

    // Ventilation TVA par taux
    const taxGroups = new Map<number, { basis: number; tax: number }>()
    let sumLineTotalHt = 0
    for (const line of lines) {
        sumLineTotalHt += line.lineTotalHt
        const prev = taxGroups.get(line.tvaRate) || { basis: 0, tax: 0 }
        prev.basis += line.lineTotalHt
        prev.tax += line.lineTotalHt * (line.tvaRate / 100)
        taxGroups.set(line.tvaRate, prev)
    }

    const totalHt = Math.round(sumLineTotalHt * 100) / 100
    let totalTax = 0
    const taxXmlBlocks: string[] = []
    for (const [rate, grp] of taxGroups.entries()) {
        const basis = Math.round(grp.basis * 100) / 100
        const calcTax = Math.round(grp.tax * 100) / 100
        totalTax += calcTax
        const categoryCode = rate === 0 ? 'E' : 'S'
        taxXmlBlocks.push(`      <ram:ApplicableTradeTax>
        <ram:CalculatedAmount>${fmtAmount(calcTax)}</ram:CalculatedAmount>
        <ram:TypeCode>VAT</ram:TypeCode>
        <ram:BasisAmount>${fmtAmount(basis)}</ram:BasisAmount>
        <ram:CategoryCode>${categoryCode}</ram:CategoryCode>
        <ram:RateApplicablePercent>${rate.toFixed(2)}</ram:RateApplicablePercent>
      </ram:ApplicableTradeTax>`)
    }

    totalTax = Math.round(totalTax * 100) / 100
    const grandTotalTtc = Math.round((totalHt + totalTax) * 100) / 100
    const paidTotal = Math.max(0, Number(facture?.paid_ttc) || 0)
    const duePayable =
        typeCode === '381'
            ? grandTotalTtc
            : Math.max(0, Math.round((grandTotalTtc - paidTotal) * 100) / 100)

    const lineItemsXml = lines
        .map((line, index) => {
            const catCode = line.tvaRate === 0 ? 'E' : 'S'
            const unitCode = mapBtpUnitToUneceCode(line.unit)
            return `    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument>
        <ram:LineID>${index + 1}</ram:LineID>
      </ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct>
        <ram:Name>${escapeXml(line.description)}</ram:Name>
      </ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement>
        <ram:NetPriceProductTradePrice>
          <ram:ChargeAmount>${fmtAmount(line.unitPrice)}</ram:ChargeAmount>
        </ram:NetPriceProductTradePrice>
      </ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery>
        <ram:BilledQuantity unitCode="${unitCode}">${fmtQty(line.quantity)}</ram:BilledQuantity>
      </ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>${catCode}</ram:CategoryCode>
          <ram:RateApplicablePercent>${line.tvaRate.toFixed(2)}</ram:RateApplicablePercent>
        </ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation>
          <ram:LineTotalAmount>${fmtAmount(line.lineTotalHt)}</ram:LineTotalAmount>
        </ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>`
        })
        .join('\n')

    const paymentMeansXml = sellerIban
        ? `      <ram:SpecifiedTradeSettlementPaymentMeans>
        <ram:TypeCode>30</ram:TypeCode>
        <ram:PayeePartyCreditorFinancialAccount>
          <ram:IBANID>${escapeXml(sellerIban)}</ram:IBANID>
        </ram:PayeePartyCreditorFinancialAccount>${
            sellerBic
                ? `\n        <ram:PayeeSpecifiedCreditorFinancialInstitution>\n          <ram:BICID>${escapeXml(
                      sellerBic
                  )}</ram:BICID>\n        </ram:PayeeSpecifiedCreditorFinancialInstitution>`
                : ''
        }
      </ram:SpecifiedTradeSettlementPaymentMeans>`
        : `      <ram:SpecifiedTradeSettlementPaymentMeans>
        <ram:TypeCode>30</ram:TypeCode>
      </ram:SpecifiedTradeSettlementPaymentMeans>`

    return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100"
  xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"
  xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"
  xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <rsm:ExchangedDocumentContext>
    <ram:GuidelineSpecifiedDocumentContextParameter>
      <ram:ID>urn:cen.eu:en16931:2017</ram:ID>
    </ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>${escapeXml(reference)}</ram:ID>
    <ram:TypeCode>${typeCode}</ram:TypeCode>
    <ram:IssueDateTime>
      <udt:DateTimeString format="102">${issueDate}</udt:DateTimeString>
    </ram:IssueDateTime>${
        chantierName
            ? `\n    <ram:IncludedNote>\n      <ram:Content>Chantier : ${escapeXml(
                  chantierName
              )}</ram:Content>\n    </ram:IncludedNote>`
            : ''
    }
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>
${lineItemsXml}
    <ram:ApplicableHeaderTradeAgreement>
      <ram:SellerTradeParty>
        <ram:Name>${escapeXml(sellerName)}</ram:Name>${
        sellerSiren
            ? `\n        <ram:SpecifiedLegalOrganization>\n          <ram:ID schemeID="0002">${escapeXml(
                  sellerSiren
              )}</ram:ID>\n        </ram:SpecifiedLegalOrganization>`
            : ''
    }
        <ram:PostalTradeAddress>${
        sellerAddress ? `\n          <ram:LineOne>${escapeXml(sellerAddress)}</ram:LineOne>` : ''
    }
          <ram:CountryID>FR</ram:CountryID>
        </ram:PostalTradeAddress>${
        sellerEmail
            ? `\n        <ram:URIUniversalCommunication>\n          <ram:URIID schemeID="EM">${escapeXml(
                  sellerEmail
              )}</ram:URIID>\n        </ram:URIUniversalCommunication>`
            : ''
    }${
        sellerTva
            ? `\n        <ram:SpecifiedTaxRegistration>\n          <ram:ID schemeID="VA">${escapeXml(
                  sellerTva
              )}</ram:ID>\n        </ram:SpecifiedTaxRegistration>`
            : ''
    }
      </ram:SellerTradeParty>
      <ram:BuyerTradeParty>
        <ram:Name>${escapeXml(buyerName)}</ram:Name>
        <ram:PostalTradeAddress>${
        buyerZip ? `\n          <ram:PostcodeCode>${escapeXml(buyerZip)}</ram:PostcodeCode>` : ''
    }${buyerAddress ? `\n          <ram:LineOne>${escapeXml(buyerAddress)}</ram:LineOne>` : ''}${
        buyerCity ? `\n          <ram:CityName>${escapeXml(buyerCity)}</ram:CityName>` : ''
    }
          <ram:CountryID>FR</ram:CountryID>
        </ram:PostalTradeAddress>${
        buyerEmail
            ? `\n        <ram:URIUniversalCommunication>\n          <ram:URIID schemeID="EM">${escapeXml(
                  buyerEmail
              )}</ram:URIID>\n        </ram:URIUniversalCommunication>`
            : ''
    }
      </ram:BuyerTradeParty>${
        chantierName
            ? `\n      <ram:ContractReferencedDocument>\n        <ram:IssuerAssignedID>${escapeXml(
                  chantierName
              )}</ram:IssuerAssignedID>\n      </ram:ContractReferencedDocument>`
            : ''
    }
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery />
    <ram:ApplicableHeaderTradeSettlement>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
${paymentMeansXml}
${taxXmlBlocks.join('\n')}
      <ram:SpecifiedTradePaymentTerms>
        <ram:DueDateDateTime>
          <udt:DateTimeString format="102">${dueDate}</udt:DateTimeString>
        </ram:DueDateDateTime>
      </ram:SpecifiedTradePaymentTerms>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>${fmtAmount(totalHt)}</ram:LineTotalAmount>
        <ram:TaxBasisTotalAmount>${fmtAmount(totalHt)}</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="EUR">${fmtAmount(totalTax)}</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>${fmtAmount(grandTotalTtc)}</ram:GrandTotalAmount>${
        paidTotal > 0 && typeCode !== '381'
            ? `\n        <ram:TotalPrepaidAmount>${fmtAmount(paidTotal)}</ram:TotalPrepaidAmount>`
            : ''
    }
        <ram:DuePayableAmount>${fmtAmount(duePayable)}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>
`
}

function buildFacturXXmpPacket(params: {
    reference: string
    companyName: string
    isoDate: string
}): string {
    const title = escapeXml(`Facture ${params.reference}`)
    const author = escapeXml(params.companyName || 'Entreprise BTP')
    const iso = escapeXml(params.isoDate)
    return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
      <pdfaid:part>3</pdfaid:part>
      <pdfaid:conformance>B</pdfaid:conformance>
    </rdf:Description>
    <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${title}</rdf:li></rdf:Alt></dc:title>
      <dc:creator><rdf:Seq><rdf:li>${author}</rdf:li></rdf:Seq></dc:creator>
      <dc:description><rdf:Alt><rdf:li xml:lang="x-default">Facture électronique hybride Factur-X 1.0 (EN 16931)</rdf:li></rdf:Alt></dc:description>
    </rdf:Description>
    <rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
      <xmp:CreateDate>${iso}</xmp:CreateDate>
      <xmp:ModifyDate>${iso}</xmp:ModifyDate>
      <xmp:CreatorTool>KOTA / Trame BTP</xmp:CreatorTool>
    </rdf:Description>
    <rdf:Description rdf:about="" xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#">
      <fx:DocumentType>INVOICE</fx:DocumentType>
      <fx:DocumentFileName>factur-x.xml</fx:DocumentFileName>
      <fx:Version>1.0</fx:Version>
      <fx:ConformanceLevel>EN 16931</fx:ConformanceLevel>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`
}

/**
 * Embarque factur-x.xml + les métadonnées XMP PDF/A-3B Factur-X directement dans un PDF binaire.
 */
export async function embedFacturXInPdf(
    pdfBytes: Uint8Array,
    xmlString: string,
    meta: { reference: string; companyName?: string | null; issueDate?: string | null }
): Promise<Uint8Array> {
    const pdfDoc = await PDFDocument.load(pdfBytes)
    const now = meta.issueDate ? new Date(meta.issueDate) : new Date()
    const safeDate = Number.isNaN(now.getTime()) ? new Date() : now

    const xmlBytes = new TextEncoder().encode(xmlString)
    await pdfDoc.attach(xmlBytes, 'factur-x.xml', {
        mimeType: 'application/xml',
        description: 'Factur-X 1.0 EN 16931 XML Invoice',
        creationDate: safeDate,
        modificationDate: safeDate,
        afRelationship: AFRelationship.Alternative,
    })

    pdfDoc.setTitle(`Facture ${meta.reference}`)
    pdfDoc.setAuthor(meta.companyName || 'KOTA / Trame BTP')
    pdfDoc.setSubject('Factur-X 1.0 EN 16931')
    pdfDoc.setKeywords(['Factur-X', 'EN 16931', 'e-invoicing', meta.reference])
    pdfDoc.setProducer('KOTA / Trame BTP (Factur-X EN 16931)')
    pdfDoc.setCreator('KOTA / Trame BTP')
    pdfDoc.setCreationDate(safeDate)
    pdfDoc.setModificationDate(safeDate)

    // Ajouter le flux XMP officiel PDF/A-3B + Factur-X dans le catalogue PDF
    try {
        const xmpStr = buildFacturXXmpPacket({
            reference: meta.reference,
            companyName: meta.companyName || 'Entreprise BTP',
            isoDate: safeDate.toISOString(),
        })
        const xmpBytes = new TextEncoder().encode(xmpStr)
        const metadataStream = pdfDoc.context.stream(xmpBytes, {
            Type: 'Metadata',
            Subtype: 'XML',
            Length: xmpBytes.length,
        })
        const metadataRef = pdfDoc.context.register(metadataStream)
        pdfDoc.catalog.set(PDFName.of('Metadata'), metadataRef)
    } catch {
        // Non bloquant : la pièce jointe factur-x.xml reste bien attachée via /EmbeddedFiles & /AF
    }

    return await pdfDoc.save({ useObjectStreams: false })
}

/**
 * Télécharge le fichier XML Factur-X autonome (factur-x-<REF>.xml) côté navigateur
 */
export function downloadFacturXXml(facture: any, companySettings: any): void {
    const xml = buildFacturXXml(facture, companySettings)
    const ref = (facture?.reference || 'BTP').replace(/[^a-zA-Z0-9_-]/g, '_')
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `factur-x-${ref}.xml`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
}
