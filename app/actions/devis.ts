'use server'

import { getCurrentCompanyId } from '@/lib/company'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { updateMobileDevis, getMobileDevis } from '@/lib/mobileDevisStore'
import { matchesMultiWordQuery } from '@/lib/searchUtils'
import { type DevisBtpMetadata, mergeDevisMetadataIntoNotes } from '@/lib/devisMetadata'
import { getNextSequentialReference } from '@/lib/numbering'

export async function createEmptyDevis(chantierId: string) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return { error: "Non connecté" }

    // Vérifier si le profil existe car created_by référence public.profiles(id)
    let profileId: string | null = null
    const { data: profile } = await supabase
        .from('profiles')
        .select('id')
        .eq('id', user.id)
        .maybeSingle()

    if (profile) {
        profileId = profile.id
    } else {
        // Tenter d'insérer le profil s'il n'existe pas encore
        const { error: profileError } = await supabase
            .from('profiles')
            .insert({
                id: user.id,
                email: user.email,
                first_name: user.user_metadata?.first_name || user.email?.split('@')[0] || 'Utilisateur',
                last_name: user.user_metadata?.last_name || '',
                role: 'admin'
            })
        if (!profileError) {
            profileId = user.id
        } else {
            console.warn("Profil introuvable, insertion avec created_by NULL pour respecter la contrainte FK:", profileError)
            profileId = null // created_by est nullable dans public.devis
        }
    }

    const companyId = await getCurrentCompanyId(supabase)
    const ref = await getNextSequentialReference(supabase, 'devis', 'DEV', companyId)
    const insertPayload: any = {
        chantier_id: chantierId,
        reference: ref,
        name: `Devis ${ref}`,
        status: 'brouillon',
        total_ht: 0,
        company_id: companyId,
        created_by: profileId,
        notes: 'Validité de l\'offre : 30 jours.\nAcompte de 30% à la commande.'
    }

    let { data, error } = await supabase
        .from('devis')
        .insert(insertPayload)
        .select()
        .single()

    if (error && (error.code === 'PGRST204' || error.message?.includes('company_id'))) {
        const { company_id, ...fallbackPayload } = insertPayload
        const retry = await supabase
            .from('devis')
            .insert(fallbackPayload)
            .select()
            .single()
        data = retry.data
        error = retry.error
    }

    if (error) {
        console.error("Erreur création devis:", error)
        return { error: "Impossible de créer le devis : " + error.message }
    }

    // 2. Auto-résolution des relances : Lier les RDV effectués du chantier en attente de devis
    try {
        await supabase
            .from('rendez_vous')
            .update({
                devis_id: data.id,
                relance_active: false
            })
            .eq('chantier_id', chantierId)
            .eq('status', 'effectue')
            .is('devis_id', null)

        await supabase
            .from('notifications')
            .update({ status: 'archived' })
            .eq('type', 'relance_devis_post_rdv')
            .contains('data', { chantier_id: chantierId })
    } catch (relanceErr) {
        // Non-bloquant si la table rendez_vous n'est pas encore migrée
        console.warn("Liaison RDV-Devis différée:", relanceErr)
    }

    // 3. Rediriger l'utilisateur vers l'éditeur de ce devis
    revalidatePath(`/dashboard/chantiers/${chantierId}`)
    revalidatePath('/dashboard/devis')
    redirect(`/dashboard/devis/${data.id}/edit`)
}

export async function createQuickChantierAndDevis(chantierName: string, clientId?: string | null) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { error: "Non connecté" }

    // 1. Créer le chantier
    const payload: any = {
        name: chantierName.trim() || 'Nouveau Chantier',
        status: 'etude',
        created_by: user.id
    }
    if (clientId && clientId.length === 36) {
        payload.client_id = clientId
    }

    const { data: chantier, error: chErr } = await supabase
        .from('chantiers')
        .insert(payload)
        .select()
        .single()

    if (chErr || !chantier) {
        console.error("Erreur création chantier:", chErr)
        return { error: "Erreur création chantier : " + (chErr?.message || '') }
    }

    // 2. Créer le devis associé
    return await createEmptyDevis(chantier.id)
}

// Ajoute cette fonction à la fin du fichier
export async function addLineFromArticle(devisId: string, articleId: string) {
    const supabase = await createClient()

    // 1. On récupère les infos de l'article source (Le Snapshot)
    const { data: article } = await supabase
        .from('articles')
        .select('*')
        .eq('id', articleId)
        .single()

    if (!article) return { error: "Article introuvable" }

    // 2. On insère la ligne dans le devis
    const { error } = await supabase.from('devis_items').insert({
        devis_id: devisId,
        article_id: article.id, // On garde le lien pour les stats
        description: article.name || 'Article sans nom', // SNAPSHOT : On copie le nom
        unit: article.unit || 'u',        // SNAPSHOT : On copie l'unité
        unit_price: Number(article.price_ht) || 0, // SNAPSHOT : On copie le prix
        cost_price: Number(article.cost_ht) || 0,  // SNAPSHOT : On copie le coût
        tva: Number(article.tva) || 20, // Default TVA if not present
        quantity: 1, // Par défaut 1
        item_type: 'item'
    })

    if (error) {
        console.error("Erreur insertion devis_item:", error)
        return { error: "Erreur insertion ligne : " + error.message }
    }

    revalidatePath(`/dashboard/devis/${devisId}/edit`)
    return { success: true }
}

export async function saveDevis(
    devisId: string,
    items: any[],
    devisData?: { name?: string; status?: string; btpMetadata?: DevisBtpMetadata }
) {
    // Si c'est un devis mobile / local
    if (devisId.startsWith('dev-mob-')) {
        const ok = updateMobileDevis(devisId, items, devisData)
        if (!ok) {
            return { error: "Erreur lors de la mise \u00e0 jour du devis mobile" }
        }
        revalidatePath(`/dashboard/devis/${devisId}/edit`)
        revalidatePath('/dashboard/devis')
        return { success: true }
    }

    const supabase = await createClient()

    // 0. Update devis metadata if provided
    if (devisData) {
        const updatePayload: Record<string, any> = {}
        if (devisData.name !== undefined) updatePayload.name = devisData.name
        if (devisData.status !== undefined && devisData.status !== null) updatePayload.status = devisData.status
        if (devisData.btpMetadata !== undefined) updatePayload.btp_metadata = devisData.btpMetadata

        if (Object.keys(updatePayload).length > 0) {
            let { error: devisError } = await supabase
                .from('devis')
                .update(updatePayload)
                .eq('id', devisId)

            // Fallback gracieux si la colonne btp_metadata n'est pas encore migree en base
            if (
                devisError &&
                devisData.btpMetadata !== undefined &&
                (devisError.code === 'PGRST204' ||
                    devisError.code === '42703' ||
                    devisError.message?.includes('btp_metadata'))
            ) {
                const { data: existingRow } = await supabase
                    .from('devis')
                    .select('notes')
                    .eq('id', devisId)
                    .maybeSingle()

                const { btp_metadata, ...fallbackPayload } = updatePayload
                fallbackPayload.notes = mergeDevisMetadataIntoNotes(
                    existingRow?.notes,
                    devisData.btpMetadata
                )

                const retry = await supabase
                    .from('devis')
                    .update(fallbackPayload)
                    .eq('id', devisId)
                devisError = retry.error
            }

            if (devisError) {
                console.error("Erreur update devis:", devisError)
                return { error: "Erreur lors de la mise \u00e0 jour des infos du devis : " + devisError.message }
            }

            // AUTOMATION: TRIGGER GLOBAL INTEGRITY CHECK
            const { data: devis } = await supabase.from('devis').select('chantier_id').eq('id', devisId).single()
            if (devis && devis.chantier_id) {
                const { checkWorkflowIntegrity } = await import('./workflowEngine')
                await checkWorkflowIntegrity(devis.chantier_id)
            }
        }
    }

    // Fonction d'assainissement conforme aux contraintes de public.devis_items
    const sanitizeItem = (item: any, globalIndex: number) => {
        // La contrainte CHECK autorise uniquement 'item' ou 'section'
        const isSubSection = item.item_type === 'sub_section' || item.details?.is_sub_section === true
        const isImage = item.item_type === 'image' || item.details?.is_image === true || Boolean(item.image_url)
        const dbItemType = (item.item_type === 'section' || isSubSection || isImage) ? 'section' : 'item'

        // article_id doit être un UUID valide ou null
        const isValidUuid = item.article_id && typeof item.article_id === 'string' && item.article_id.length === 36
        const articleId = isValidUuid ? item.article_id : null
        const imageUrl = item.image_url || item.details?.image_url || ''

        return {
            devis_id: devisId,
            description: item.description || (isImage ? 'Photo / Constat chantier' : (dbItemType === 'section' ? 'Section' : 'Ligne sans désignation')),
            quantity: isImage ? 0 : (Number(item.quantity) || 0),
            unit: isImage ? '' : (item.unit || 'u'),
            unit_price: isImage ? 0 : (Number(item.unit_price) || 0),
            cost_price: isImage ? 0 : (Number(item.cost_price || item.cost_mat || item.cost_total) || 0),
            tva: isImage ? 0 : (item.tva !== undefined ? Number(item.tva) : 20),
            position: globalIndex,
            article_id: articleId,
            details: {
                reference: item.reference || '',
                complement: item.complement || '',
                is_image: isImage,
                image_url: imageUrl,
                caption: item.caption || item.details?.caption || item.description || '',
                discount_pct: Number(item.discount_pct) || 0,
                cost_mat: Number(item.cost_mat) || 0,
                cost_mo: Number(item.cost_mo) || 0,
                cost_fg_pct: Number(item.cost_fg_pct) || 0,
                cost_total: Number(item.cost_total) || 0,
                margin: Number(item.margin) || 0,
                margin_pct: Number(item.margin_pct) || 0,
                dont_totalize: isImage ? true : Boolean(item.dont_totalize),
                copy_to_schedule: Boolean(item.copy_to_schedule),
                billed_pct: Number(item.billed_pct) || 0,
                commercial: item.commercial || '',
                technicien: item.technicien || '',
                is_sub_section: isSubSection,
                calcLines: Array.isArray(item.details) ? item.details : item.details?.calcLines || []
            },
            item_type: dbItemType
        }
    }

    // Associer à chaque item sa position globale dans la liste réordonnée par l'utilisateur
    const indexedItems = items.map((item: any, globalIndex: number) => ({
        ...item,
        _globalIndex: globalIndex
    }))

    // Séparer les nouveaux items des items existants
    const newItems = indexedItems.filter((item: any) => !item.id || item.id.toString().startsWith('new_'))
    const existingItems = indexedItems.filter((item: any) => item.id && !item.id.toString().startsWith('new_'))

    const errors: any[] = []

    // 1. Insertion des nouveaux items
    if (newItems.length > 0) {
        const itemsToInsert = newItems.map((item: any) => sanitizeItem(item, item._globalIndex))
        const { error: insertError } = await supabase.from('devis_items').insert(itemsToInsert)
        if (insertError) {
            console.error("Erreur insertion devis_items:", insertError)
            errors.push(insertError)
        }
    }

    // 2. Mise à jour des items existants
    if (existingItems.length > 0) {
        const itemsToUpdate = existingItems.map((item: any) => ({
            id: item.id,
            ...sanitizeItem(item, item._globalIndex)
        }))
        const { error: upsertError } = await supabase.from('devis_items').upsert(itemsToUpdate, { onConflict: 'id' })
        if (upsertError) {
            console.error("Erreur upsert devis_items:", upsertError)
            errors.push(upsertError)
        }
    }

    if (errors.length > 0) {
        return { error: "Erreur lors de la sauvegarde des lignes : " + errors[0].message }
    }

    // --- RECALCUL DES TOTAUX (UNIQUEMENT TOTAL_HT DANS DEVIS) ---
    const { data: allItems } = await supabase
        .from('devis_items')
        .select('*')
        .eq('devis_id', devisId)

    let totalHT = 0
    if (allItems) {
        allItems.forEach(item => {
            if (item.item_type === 'section' || item.details?.is_sub_section) return
            if (item.details?.dont_totalize) return

            const qty = Number(item.quantity) || 0
            const price = Number(item.unit_price) || 0
            const discount = Number(item.details?.discount_pct) || 0

            const lineHT = qty * price * (1 - discount / 100)
            totalHT += lineHT
        })
    }

    // Mise à jour du devis avec le total_ht UNIQUEMENT (total_ttc n'existe pas dans la table devis)
    const { error: updateHtError } = await supabase.from('devis').update({
        total_ht: Math.round(totalHT * 100) / 100
    }).eq('id', devisId)

    if (updateHtError) {
        console.error("Erreur mise à jour total_ht devis:", updateHtError)
    }

    revalidatePath(`/dashboard/devis/${devisId}/edit`)
    revalidatePath('/dashboard/devis')

    // AUTOMATION: TRIGGER GLOBAL INTEGRITY CHECK
    // Ensure we trigger it after ANY save (items or metadata) so stock checks are refreshed.
    try {
        const { data: devis } = await supabase.from('devis').select('chantier_id').eq('id', devisId).single()
        if (devis && devis.chantier_id) {
            const { checkWorkflowIntegrity } = await import('./workflowEngine')
            await checkWorkflowIntegrity(devis.chantier_id)
        }
    } catch (engineErr) {
        console.warn("Workflow check non-bloquant:", engineErr)
    }

    return { success: true }
}

export async function deleteDevisItem(itemId: string) {
    const supabase = await createClient()
    await supabase.from('devis_items').delete().eq('id', itemId)
    return { success: true }
}

export async function deleteDevis(devisId: string) {
    const supabase = await createClient()

    // 1. Délier les dépendances FK éventuelles (factures, rendez_vous)
    try {
        await supabase.from('factures').update({ devis_id: null }).eq('devis_id', devisId)
        await supabase.from('rendez_vous').update({ devis_id: null }).eq('devis_id', devisId)
    } catch (e) {
        // Table ou colonne facultative
    }

    // 2. Supprimer les lignes devis_items
    await supabase.from('devis_items').delete().eq('devis_id', devisId)

    // 3. Supprimer le devis
    const { error } = await supabase.from('devis').delete().eq('id', devisId)

    if (error) {
        console.error("Erreur suppression devis:", error)
        return { error: "Impossible de supprimer le devis : " + error.message }
    }

    revalidatePath('/dashboard/devis')
    return { success: true }
}

export async function fetchDevisAction(offset: number, search: string) {
    const supabase = await createClient()
    const limit = 50
    const trimmed = search.trim()

    if (trimmed) {
        const { data, error } = await supabase
            .from('devis')
            .select(`
                *,
                chantiers (
                    id,
                    name,
                    clients ( id, name )
                )
            `)
            .order('created_at', { ascending: false })
            .limit(400)

        if (error) {
            console.error('Error searching devis:', error)
            return []
        }

        const dbDevis = data || []
        const currentCompanyId = await getCurrentCompanyId(supabase)
        const mobileDevis = getMobileDevis(currentCompanyId)
        const seenIds = new Set(dbDevis.map((d: any) => d.id))
        const seenRefs = new Set(dbDevis.map((d: any) => d.reference))
        const merged = [
            ...dbDevis,
            ...mobileDevis.filter((m: any) => !seenIds.has(m.id) && !seenRefs.has(m.reference)),
        ]

        const matched = merged.filter((d: any) =>
            matchesMultiWordQuery(
                [
                    d.reference,
                    d.name,
                    d.status,
                    d.notes,
                    d.chantiers?.name,
                    d.chantiers?.clients?.name,
                    d.total_ttc || (d.total_ht ? (Number(d.total_ht) * 1.2).toFixed(2) : ""),
                ],
                trimmed
            )
        )

        return matched.slice(offset, offset + limit)
    }

    const { data, error } = await supabase
        .from('devis')
        .select(`
            *,
            chantiers (
                id,
                name,
                clients ( id, name )
            )
        `)
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1)

    if (error) {
        console.error('Error fetching devis:', error)
        return []
    }

    return data || []
}

export async function createAutomationTestDevisAction(chantierId: string) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return { success: false, error: 'Non connecté' }
    if (!chantierId) return { success: false, error: 'Chantier introuvable' }

    let profileId: string | null = null
    const { data: profile } = await supabase
        .from('profiles')
        .select('id')
        .eq('id', user.id)
        .maybeSingle()

    if (profile) {
        profileId = profile.id
    }

    const companyId = await getCurrentCompanyId(supabase)
    const suffix = Date.now().toString().slice(-4)
    const year = new Date().getFullYear()

    const templates = [
        {
            reference: `DEV-${year}-PETIT-${suffix}`,
            name: 'Test Auto — Petit montant (< 5 000 €)',
            status: 'en_attente',
            total_ht: 2400,
            notes: 'Devis de test automatisation (< 5 000 € TTC, en attente de signature). Idéal pour tester la signature client + la branche NON d’une condition > 5 000 €.',
            items: [
                {
                    item_type: 'section',
                    description: '1. Préparation & Travaux légers',
                    quantity: 1,
                    unit: '',
                    unit_price: 0,
                    cost_price: 0,
                    tva: 20,
                    position: 0,
                },
                {
                    item_type: 'item',
                    description: 'Protection de chantier et bâchage complet',
                    quantity: 1,
                    unit: 'forfait',
                    unit_price: 600,
                    cost_price: 250,
                    tva: 20,
                    position: 1,
                },
                {
                    item_type: 'item',
                    description: 'Reprise d’enduit localisée et peinture façade (2 couches)',
                    quantity: 30,
                    unit: 'm²',
                    unit_price: 60,
                    cost_price: 28,
                    tva: 20,
                    position: 2,
                },
            ],
        },
        {
            reference: `DEV-${year}-GROS-${suffix}`,
            name: 'Test Auto — Gros montant (> 5 000 €)',
            status: 'en_attente',
            total_ht: 8500,
            notes: 'Devis de test automatisation (> 5 000 € TTC, en attente de signature). Idéal pour tester la signature client + la branche OUI (ex: Facture Acompte 30%).',
            items: [
                {
                    item_type: 'section',
                    description: '1. Installation & Ravalement complet',
                    quantity: 1,
                    unit: '',
                    unit_price: 0,
                    cost_price: 0,
                    tva: 20,
                    position: 0,
                },
                {
                    item_type: 'item',
                    description: 'Montage, location et démontage d’échafaudage sécurisé',
                    quantity: 1,
                    unit: 'forfait',
                    unit_price: 2500,
                    cost_price: 1200,
                    tva: 20,
                    position: 1,
                },
                {
                    item_type: 'item',
                    description: 'Ravalement complet façade avec revêtement imperméable I3',
                    quantity: 100,
                    unit: 'm²',
                    unit_price: 60,
                    cost_price: 30,
                    tva: 20,
                    position: 2,
                },
            ],
        },
        {
            reference: `DEV-${year}-SIGNE-${suffix}`,
            name: 'Test Auto — Déjà signé (> 5 000 €)',
            status: 'signe',
            total_ht: 12000,
            notes: 'Devis de test automatisation déjà signé (14 400 € TTC). Permet de déclencher immédiatement la cascade d’automatisations dès sa liaison au bloc Devis.',
            items: [
                {
                    item_type: 'section',
                    description: '1. Rénovation façade & zinguerie',
                    quantity: 1,
                    unit: '',
                    unit_price: 0,
                    cost_price: 0,
                    tva: 20,
                    position: 0,
                },
                {
                    item_type: 'item',
                    description: 'Traitement fissures, sous-couche et finition minérale',
                    quantity: 150,
                    unit: 'm²',
                    unit_price: 60,
                    cost_price: 32,
                    tva: 20,
                    position: 1,
                },
                {
                    item_type: 'item',
                    description: 'Fourniture et pose couvertines aluminium sur acrotères',
                    quantity: 50,
                    unit: 'ml',
                    unit_price: 60,
                    cost_price: 28,
                    tva: 20,
                    position: 2,
                },
            ],
        },
        {
            reference: `DEV-${year}-BROUILLON-${suffix}`,
            name: 'Test Auto — Brouillon (en préparation)',
            status: 'brouillon',
            total_ht: 3500,
            notes: 'Devis de test en brouillon. Permet de vérifier que l’étape Devis reste en attente tant que le devis n’est pas approuvé/signé.',
            items: [
                {
                    item_type: 'section',
                    description: '1. Lot peinture intérieure',
                    quantity: 1,
                    unit: '',
                    unit_price: 0,
                    cost_price: 0,
                    tva: 20,
                    position: 0,
                },
                {
                    item_type: 'item',
                    description: 'Préparation supports et mise en peinture acrylique mate',
                    quantity: 100,
                    unit: 'm²',
                    unit_price: 35,
                    cost_price: 16,
                    tva: 20,
                    position: 1,
                },
            ],
        },
    ]

    const createdDevis: any[] = []

    for (const tpl of templates) {
        const insertPayload: Record<string, any> = {
            chantier_id: chantierId,
            reference: tpl.reference,
            name: tpl.name,
            status: tpl.status,
            total_ht: tpl.total_ht,
            notes: tpl.notes,
            company_id: companyId,
            created_by: profileId,
        }

        let { data: inserted, error } = await supabase
            .from('devis')
            .insert(insertPayload)
            .select('id, reference, name, status, total_ht')
            .single()

        if (error && (error.code === 'PGRST204' || error.message?.includes('company_id'))) {
            const { company_id: _ignored, ...fallbackPayload } = insertPayload
            const retry = await supabase
                .from('devis')
                .insert(fallbackPayload)
                .select('id, reference, name, status, total_ht')
                .single()
            inserted = retry.data
            error = retry.error
        }

        if (error || !inserted) {
            console.error('Erreur création devis de test:', error)
            return {
                success: false,
                error: error?.message || 'Erreur lors de la création des devis de test',
            }
        }

        const itemsPayload = tpl.items.map((item) => ({
            devis_id: inserted.id,
            item_type: item.item_type,
            description: item.description,
            quantity: item.quantity,
            unit: item.unit,
            unit_price: item.unit_price,
            cost_price: item.cost_price,
            tva: item.tva,
            position: item.position,
            details: {},
        }))

        const { error: itemsErr } = await supabase.from('devis_items').insert(itemsPayload)
        if (itemsErr) {
            console.warn('Erreur insertion lignes devis de test:', itemsErr)
        }

        createdDevis.push({
            ...inserted,
            total_ttc: Number(inserted.total_ht || 0) * 1.2,
        })
    }

    revalidatePath(`/dashboard/chantiers/${chantierId}`)
    revalidatePath(`/dashboard/chantiers/${chantierId}/suivi`)
    revalidatePath('/dashboard/devis')

    return { success: true, devis: createdDevis }
}


export async function duplicateDevis(devisId: string) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { error: 'Non connecte' }

    const { data: orig, error: origErr } = await supabase
        .from('devis')
        .select('*, devis_items(*)')
        .eq('id', devisId)
        .single()

    if (origErr || !orig) {
        return { error: 'Devis source introuvable' }
    }

    const companyId = await getCurrentCompanyId(supabase)
    const nextRef = await getNextSequentialReference(supabase, 'devis', 'DEV', companyId)
    const baseName = (orig.name || orig.reference || 'Devis').replace(/\s*\(Copie\)$/i, '')

    const insertPayload: Record<string, any> = {
        chantier_id: orig.chantier_id,
        reference: nextRef,
        name: `${baseName} (Copie)`,
        status: 'brouillon',
        total_ht: orig.total_ht || 0,
        notes: orig.notes || null,
        btp_metadata: orig.btp_metadata || {},
        company_id: companyId,
        created_by: orig.created_by || null,
    }

    let { data: created, error: insErr } = await supabase
        .from('devis')
        .insert(insertPayload)
        .select()
        .single()

    if (insErr && (insErr.code === 'PGRST204' || insErr.code === '42703')) {
        const { btp_metadata, company_id, ...fallbackPayload } = insertPayload
        const retry = await supabase
            .from('devis')
            .insert(fallbackPayload)
            .select()
            .single()
        created = retry.data
        insErr = retry.error
    }

    if (insErr || !created) {
        return { error: 'Erreur lors de la duplication : ' + (insErr?.message || '') }
    }

    if (orig.devis_items && orig.devis_items.length > 0) {
        const sorted = [...orig.devis_items].sort(
            (a: any, b: any) => (a.position ?? 0) - (b.position ?? 0)
        )
        const copiedItems = sorted.map((it: any, idx: number) => ({
            devis_id: created.id,
            description: it.description,
            quantity: it.quantity,
            unit: it.unit,
            unit_price: it.unit_price,
            cost_price: it.cost_price ?? 0,
            tva: it.tva ?? 10,
            position: it.position ?? idx,
            article_id: it.article_id || null,
            details: it.details || {},
            item_type: it.item_type || 'item',
        }))
        await supabase.from('devis_items').insert(copiedItems)
    }

    revalidatePath('/dashboard/devis')
    if (orig.chantier_id) {
        revalidatePath(`/dashboard/chantiers/${orig.chantier_id}`)
    }
    return { success: true, devisId: created.id, reference: nextRef }
}
