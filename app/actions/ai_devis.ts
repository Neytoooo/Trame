'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { getCurrentCompanyId } from '@/lib/company'
import { getNextSequentialReference } from '@/lib/numbering'
import { mergeDevisMetadataIntoNotes, type DevisBtpMetadata } from '@/lib/devisMetadata'

interface AiGeneratedItem {
    item_type?: 'section' | 'item'
    article_id?: string | null
    description: string
    complement?: string | null
    quantity?: number
    unit?: string
    unit_price?: number
    cost_price?: number
    tva?: number
}

interface AiDevisResponse {
    client?: {
        name?: string
        type?: 'particulier' | 'professionnel'
        email?: string | null
        phone?: string | null
        address?: string | null
        zip_code?: string | null
        city?: string | null
    }
    client_name?: string
    project_name?: string
    project_address?: string | null
    devis_title?: string
    metier?: string | null
    mission_type?: string | null
    acompte_pct?: number | null
    notes?: string | null
    items?: AiGeneratedItem[]
}

const GEMINI_MODEL_CANDIDATES = [
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-flash-latest',
    'gemini-3.8-flash',
]

function extractJsonString(raw: string): string {
    const trimmed = (raw || '').trim()
    // Retirer d'éventuels blocs ```json ... ```
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
    if (fenced && fenced[1]) return fenced[1].trim()
    const firstBrace = trimmed.indexOf('{')
    const lastBrace = trimmed.lastIndexOf('}')
    if (firstBrace !== -1 && lastBrace > firstBrace) {
        return trimmed.slice(firstBrace, lastBrace + 1)
    }
    return trimmed
}

export async function generateDevisFromEmail(emailText: string) {
    if (!process.env.GEMINI_API_KEY) {
        return { error: 'Clé API Gemini manquante. Veuillez configurer GEMINI_API_KEY dans .env.local.' }
    }

    if (!emailText || !emailText.trim()) {
        return { error: 'Veuillez coller la demande ou les notes du client.' }
    }

    try {
        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
        const supabase = await createClient()
        const {
            data: { user },
        } = await supabase.auth.getUser()
        if (!user) return { error: 'Non connecté' }

        const companyId = await getCurrentCompanyId(supabase).catch(() => null)

        // S'assurer que le profil existe pour la FK created_by
        let profileId: string | null = null
        try {
            const { data: profile } = await supabase
                .from('profiles')
                .select('id')
                .eq('id', user.id)
                .maybeSingle()
            if (profile?.id) {
                profileId = profile.id
            } else {
                const { error: profErr } = await supabase.from('profiles').insert({
                    id: user.id,
                    email: user.email,
                    first_name:
                        user.user_metadata?.first_name || user.email?.split('@')[0] || 'Utilisateur',
                    last_name: user.user_metadata?.last_name || '',
                    role: 'admin',
                })
                if (!profErr) profileId = user.id
            }
        } catch {
            profileId = null
        }

        // 1. Récupérer le catalogue d'articles existant de l'entreprise (optionnel)
        const { data: articles } = await supabase
            .from('articles')
            .select('id, name, unit, price_ht, cost_ht, tva, category')
            .order('name')
            .limit(200)

        const catalogList = (articles || [])
            .map(
                (a) =>
                    `- [ID:${a.id}] ${a.name} (PU HT: ${a.price_ht ?? 0} €, Unité: ${a.unit || 'u'}, TVA: ${
                        a.tva ?? 20
                    }%, Catégorie: ${a.category || 'Général'})`
            )
            .join('\n')

        // 2. Prompt BTP complet : utilise le catalogue en priorité ET génère des ouvrages BTP réalistes pour tout le reste
        const prompt = `
Tu es un métreur / chiffreur expert en bâtiment (BTP France).
Tu viens de recevoir la demande client ci-dessous (email, notes de visite ou cahier des charges).
Ton rôle est de produire un **devis BTP complet, structuré en LOTS (sections) et chiffré de manière réaliste** au prix du marché français.

=== CATALOGUE D'ARTICLES DE L'ENTREPRISE (à utiliser en priorité si un article correspond) ===
${catalogList.length > 0 ? catalogList : '(Catalogue actuellement vide — génère directement tous les ouvrages BTP nécessaires avec des prix HT réalistes du marché français.)'}
============================================================================================

=== DEMANDE DU CLIENT ===
${emailText}
=========================

RÈGLES IMPORTANTES :
1. Extrais TOUTES les informations client présentes dans le texte : nom complet, type ("particulier" ou "professionnel"), email, téléphone, adresse, code postal, ville.
2. Choisis un titre de chantier clair et un titre de devis pro (ex: "Rénovation complète de toiture en tuiles terre cuite").
3. Détermine le métier principal ("Couverture / Zinguerie", "Maçonnerie", "Peinture", "Plomberie", "Électricité", "Rénovation générale", etc.) et le type de mission ("Rénovation", "Neuf", "Dépannage", "Extension").
4. Structure le devis en **LOTS** clairs grâce à des éléments avec "item_type": "section" (ex: "LOT 1 — INSTALLATION DE CHANTIER & SÉCURISATION", "LOT 2 — DÉPOSE & ÉVACUATION", etc.), suivis de leurs lignes détaillées "item_type": "item".
5. Si un article du catalogue correspond parfaitement, renseigne son "article_id". SINON, laisse "article_id": null et crée directement la ligne complète avec une description pro, un complément technique concis, la quantité exacte mentionnée dans le texte (ou estimée de façon cohérente), l'unité BTP ("m²", "ml", "u", "forfait", "h", "ens"), un "unit_price" HT réaliste du marché BTP français, un "cost_price" HT (environ 60% du unit_price) et le bon taux de TVA :
   - 10 % pour travaux de rénovation/amélioration d'un logement de plus de 2 ans
   - 5.5 % pour les travaux d'amélioration énergétique (isolation thermique, fenêtres de toit très performantes si éligibles)
   - 20 % par défaut (neuf, pro, ou si non précisé)
6. Inclus TOUS les postes demandés par le client (échafaudage/sécurité, dépose/évacuation, travaux principaux, finitions, options demandées). Ne renvoie JAMAIS un tableau "items" vide !
7. Rédige une note de bas de devis professionnelle (validité 30 jours, délai estimé, conditions d'acompte, garantie décennale, attestation TVA si TVA réduite).
8. Réponds UNIQUEMENT en JSON valide respectant strictement ce schéma :

{
  "client": {
    "name": "Nom du client",
    "type": "particulier",
    "email": null,
    "phone": "06 00 00 00 00",
    "address": "14 rue des Lilas",
    "zip_code": null,
    "city": null
  },
  "project_name": "Rénovation complète de toiture",
  "project_address": "14 rue des Lilas",
  "devis_title": "Rénovation complète de toiture en tuiles terre cuite (115 m²)",
  "metier": "Couverture / Zinguerie",
  "mission_type": "Rénovation",
  "acompte_pct": 30,
  "notes": "Validité de l'offre : 30 jours.\\nAcompte de 30% à la signature, 40% à la mise hors d'eau, solde 30% à la réception.\\nTravaux couverts par notre garantie décennale.",
  "items": [
    {
      "item_type": "section",
      "description": "LOT 1 — INSTALLATION DE CHANTIER & SÉCURISATION"
    },
    {
      "item_type": "item",
      "article_id": null,
      "description": "Mise en place d'échafaudage périphérique sécurisé",
      "complement": "Montage, garde-corps, filets de protection, démontage et repli",
      "quantity": 1,
      "unit": "forfait",
      "unit_price": 1650,
      "cost_price": 950,
      "tva": 10
    }
  ]
}
`

        // 3. Appel Gemini avec chaîne de fallback des modèles valides
        let responseText = ''
        let lastModelError: any = null

        for (const modelName of GEMINI_MODEL_CANDIDATES) {
            try {
                const model = genAI.getGenerativeModel({
                    model: modelName,
                    generationConfig: {
                        responseMimeType: 'application/json',
                        temperature: 0.25,
                    },
                })
                const result = await model.generateContent(prompt)
                const text = result.response.text()
                if (text && text.trim()) {
                    responseText = text
                    break
                }
            } catch (err: any) {
                lastModelError = err
                console.warn(`[AI Devis] Modèle ${modelName} indisponible:`, err?.message || err)
            }
        }

        if (!responseText) {
            return {
                error:
                    lastModelError?.message
                        ? `Erreur API Gemini : ${lastModelError.message}`
                        : "Impossible de joindre l'API Gemini. Vérifiez votre clé GEMINI_API_KEY dans .env.local.",
            }
        }

        let parsedResult: AiDevisResponse
        try {
            parsedResult = JSON.parse(extractJsonString(responseText))
        } catch (e) {
            console.error("Erreur parsing JSON de l'IA:", responseText)
            return { error: "L'IA n'a pas renvoyé un JSON exploitable. Veuillez réessayer." }
        }

        const aiItems = Array.isArray(parsedResult.items) ? parsedResult.items : []
        if (aiItems.length === 0) {
            return {
                error: "L'IA n'a extrait aucun poste de travaux de ce texte. Essayez d'ajouter un peu plus de détails.",
            }
        }

        // 4. Création / recherche du Client avec toutes les coordonnées extraites
        const clientName =
            parsedResult.client?.name?.trim() ||
            parsedResult.client_name?.trim() ||
            'Client IA'
        const clientType =
            parsedResult.client?.type === 'professionnel' ? 'professionnel' : 'particulier'

        let clientId: string | null = null
        const { data: existingClients } = await supabase
            .from('clients')
            .select('id')
            .ilike('name', clientName)
            .limit(1)

        if (existingClients && existingClients.length > 0) {
            clientId = existingClients[0].id
        } else {
            const clientPayload: Record<string, any> = {
                name: clientName,
                type: clientType,
                email: parsedResult.client?.email?.trim() || null,
                phone_mobile: parsedResult.client?.phone?.trim() || null,
                address_line1:
                    parsedResult.client?.address?.trim() ||
                    parsedResult.project_address?.trim() ||
                    null,
                zip_code: parsedResult.client?.zip_code?.trim() || null,
                city: parsedResult.client?.city?.trim() || null,
                created_by: profileId,
            }
            if (companyId) clientPayload.company_id = companyId

            let { data: newClient, error: clientErr } = await supabase
                .from('clients')
                .insert(clientPayload)
                .select('id')
                .single()

            if (clientErr && (clientErr.code === 'PGRST204' || clientErr.message?.includes('column'))) {
                const minimalClient: Record<string, any> = {
                    name: clientName,
                    type: clientType,
                    created_by: profileId,
                }
                const retry = await supabase
                    .from('clients')
                    .insert(minimalClient)
                    .select('id')
                    .single()
                newClient = retry.data
            }
            clientId = newClient?.id || null
        }

        // 5. Création du Chantier
        const projectName =
            parsedResult.project_name?.trim() ||
            parsedResult.devis_title?.trim() ||
            'Nouveau Chantier IA'
        const chantierPayload: Record<string, any> = {
            name: projectName,
            client_id: clientId,
            address_line1:
                parsedResult.project_address?.trim() ||
                parsedResult.client?.address?.trim() ||
                null,
            status: 'etude',
            created_by: profileId,
        }
        if (companyId) chantierPayload.company_id = companyId

        let { data: newChantier, error: chantierError } = await supabase
            .from('chantiers')
            .insert(chantierPayload)
            .select('id')
            .single()

        if (
            chantierError &&
            (chantierError.code === 'PGRST204' || chantierError.message?.includes('company_id'))
        ) {
            const { company_id, ...fallbackChantier } = chantierPayload
            const retry = await supabase
                .from('chantiers')
                .insert(fallbackChantier)
                .select('id')
                .single()
            newChantier = retry.data
            chantierError = retry.error
        }

        if (chantierError || !newChantier) {
            console.error('Erreur création chantier IA:', chantierError)
            return {
                error: `Erreur création chantier : ${chantierError?.message || 'inconnue'}`,
            }
        }

        // 6. Création du Devis avec référence séquentielle DEV-YYYY-XXXX & métadonnées BTP
        const reference = await getNextSequentialReference(supabase, 'devis', 'DEV', companyId)
        const devisTitle = parsedResult.devis_title?.trim() || projectName
        const acomptePct =
            typeof parsedResult.acompte_pct === 'number' && parsedResult.acompte_pct >= 0
                ? parsedResult.acompte_pct
                : 30

        const btpMeta: DevisBtpMetadata = {
            metier: parsedResult.metier?.trim() || '',
            missionType: parsedResult.mission_type?.trim() || 'Rénovation',
            acomptePct,
            payeurName: clientName,
            payeurAddress:
                [
                    parsedResult.client?.address || parsedResult.project_address,
                    parsedResult.client?.zip_code,
                    parsedResult.client?.city,
                ]
                    .filter(Boolean)
                    .join(', ') || '',
        }

        const baseNotes =
            parsedResult.notes?.trim() ||
            `Validité de l'offre : 30 jours.\nAcompte de ${acomptePct}% à la signature.`
        const enrichedNotes = mergeDevisMetadataIntoNotes(baseNotes, btpMeta)

        const devisPayload: Record<string, any> = {
            chantier_id: newChantier.id,
            status: 'brouillon',
            reference,
            name: devisTitle,
            total_ht: 0,
            notes: enrichedNotes,
            created_by: profileId,
            metier: btpMeta.metier || null,
            mission_type: btpMeta.missionType || null,
            acompte_pct: acomptePct,
            payeur_name: btpMeta.payeurName || null,
            payeur_address: btpMeta.payeurAddress || null,
        }
        if (companyId) devisPayload.company_id = companyId

        let { data: newDevis, error: devisError } = await supabase
            .from('devis')
            .insert(devisPayload)
            .select('id')
            .single()

        if (
            devisError &&
            (devisError.code === 'PGRST204' ||
                devisError.code === '42703' ||
                devisError.message?.includes('column'))
        ) {
            const fallbackDevis: Record<string, any> = {
                chantier_id: newChantier.id,
                status: 'brouillon',
                reference,
                name: devisTitle,
                total_ht: 0,
                notes: enrichedNotes,
                created_by: profileId,
            }
            const retry = await supabase
                .from('devis')
                .insert(fallbackDevis)
                .select('id')
                .single()
            newDevis = retry.data
            devisError = retry.error
        }

        if (devisError || !newDevis) {
            console.error('Erreur création devis IA:', devisError)
            return { error: `Erreur création devis : ${devisError?.message || 'inconnue'}` }
        }

        // 7. Préparer les lignes (sections + ouvrages catalogue ou générés par l'IA)
        const articleMap = new Map((articles || []).map((a) => [String(a.id), a]))
        let totalHT = 0
        let totalTTC = 0

        const itemsToInsert = aiItems
            .filter((it) => it && typeof it.description === 'string' && it.description.trim())
            .map((it, idx) => {
                const isSection = it.item_type === 'section'
                const matchedArticle =
                    !isSection && it.article_id ? articleMap.get(String(it.article_id)) : undefined

                if (isSection) {
                    return {
                        devis_id: newDevis!.id,
                        item_type: 'section',
                        description: it.description.trim(),
                        quantity: 1,
                        unit: '',
                        unit_price: 0,
                        cost_price: 0,
                        tva: 0,
                        position: idx,
                        article_id: null,
                        details: {
                            reference: '',
                            complement: '',
                            discount_pct: 0,
                            cost_mat: 0,
                            cost_mo: 0,
                            cost_fg_pct: 0,
                            cost_total: 0,
                            margin: 0,
                            margin_pct: 0,
                            dont_totalize: false,
                            is_sub_section: false,
                            calcLines: [],
                        },
                    }
                }

                const qty = Math.max(0.01, Number(it.quantity) || 1)
                const unitPrice =
                    matchedArticle && Number(matchedArticle.price_ht) > 0
                        ? Number(matchedArticle.price_ht)
                        : Math.max(0, Number(it.unit_price) || 0)
                const costPrice =
                    matchedArticle && Number(matchedArticle.cost_ht) > 0
                        ? Number(matchedArticle.cost_ht)
                        : Number(it.cost_price) > 0
                        ? Number(it.cost_price)
                        : Math.round(unitPrice * 0.6 * 100) / 100
                const tva =
                    it.tva !== undefined && it.tva !== null && !Number.isNaN(Number(it.tva))
                        ? Number(it.tva)
                        : matchedArticle?.tva !== undefined
                        ? Number(matchedArticle.tva)
                        : 10
                const unit = matchedArticle?.unit || it.unit?.trim() || 'u'
                const lineHt = qty * unitPrice
                totalHT += lineHt
                totalTTC += lineHt * (1 + tva / 100)

                const margin = Math.round((unitPrice - costPrice) * 100) / 100
                const marginPct =
                    unitPrice > 0 ? Math.round(((unitPrice - costPrice) / unitPrice) * 1000) / 10 : 0

                const validArticleUuid =
                    matchedArticle?.id && String(matchedArticle.id).length === 36
                        ? matchedArticle.id
                        : null

                return {
                    devis_id: newDevis!.id,
                    item_type: 'item',
                    article_id: validArticleUuid,
                    description: matchedArticle?.name || it.description.trim(),
                    quantity: qty,
                    unit,
                    unit_price: Math.round(unitPrice * 100) / 100,
                    cost_price: Math.round(costPrice * 100) / 100,
                    tva,
                    position: idx,
                    details: {
                        reference: '',
                        complement: it.complement?.trim() || '',
                        discount_pct: 0,
                        cost_mat: Math.round(costPrice * 0.55 * 100) / 100,
                        cost_mo: Math.round(costPrice * 0.45 * 100) / 100,
                        cost_fg_pct: 0,
                        cost_total: Math.round(costPrice * 100) / 100,
                        margin,
                        margin_pct: marginPct,
                        dont_totalize: false,
                        is_sub_section: false,
                        calcLines: [],
                    },
                }
            })

        if (itemsToInsert.length > 0) {
            let { error: itemsErr } = await supabase.from('devis_items').insert(itemsToInsert)

            // Fallback si certaines colonnes optionnelles (details / position) n'existent pas
            if (itemsErr && (itemsErr.code === 'PGRST204' || itemsErr.code === '42703')) {
                const minimalItems = itemsToInsert.map(
                    ({ details, position, ...base }) => base
                )
                const retry = await supabase.from('devis_items').insert(minimalItems)
                itemsErr = retry.error
            }

            if (itemsErr) {
                console.error('Erreur insertion lignes devis IA:', itemsErr)
                return {
                    error: `Devis créé mais erreur lors de l'ajout des lignes : ${itemsErr.message}`,
                }
            }
        }

        // 8. Mettre à jour total_ht (et total_ttc si la colonne existe)
        const roundedHt = Math.round(totalHT * 100) / 100
        const roundedTtc = Math.round(totalTTC * 100) / 100
        const { error: updErr } = await supabase
            .from('devis')
            .update({ total_ht: roundedHt, total_ttc: roundedTtc })
            .eq('id', newDevis.id)

        if (updErr && (updErr.code === 'PGRST204' || updErr.code === '42703')) {
            await supabase
                .from('devis')
                .update({ total_ht: roundedHt })
                .eq('id', newDevis.id)
        }

        revalidatePath('/dashboard/devis')
        revalidatePath('/dashboard/chantiers')
        revalidatePath('/dashboard/clients')
        return {
            success: true,
            devisId: newDevis.id,
            itemsCount: itemsToInsert.filter((i) => i.item_type === 'item').length,
        }
    } catch (error: any) {
        console.error('Erreur generateDevisFromEmail:', error)
        return { error: error?.message || "Erreur interne lors de la génération IA." }
    }
}
