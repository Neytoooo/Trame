'use server'

import { getCurrentCompanyId } from '@/lib/company'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { matchesMultiWordQuery } from '@/lib/searchUtils'
import { redirect } from 'next/navigation'
import { type FacturePayment, type PaymentMethod, extractFacturePayments, computePaidTotal } from '@/lib/facturePayments'
import { getNextSequentialReference } from '@/lib/numbering'
import { getCurrentUserRoleAction } from '@/app/actions/users'
import { getRolePermissions } from '@/lib/permissions'

export async function createEmptyFacture(chantierId: string) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return { error: "Non connecté" }

    // 1. Créer la facture brouillon avec rattachement entreprise
    const companyId = await getCurrentCompanyId(supabase)
    const insertPayload: any = {
        chantier_id: chantierId,
        status: 'en_attente',
        reference: await getNextSequentialReference(supabase, 'factures', 'FAC', companyId),
        company_id: companyId,
        created_by: user.id
    }

    let { data, error } = await supabase
        .from('factures')
        .insert(insertPayload)
        .select()
        .single()

    if (error && (error.code === 'PGRST204' || error.message?.includes('company_id'))) {
        const { company_id, ...fallbackPayload } = insertPayload
        const retry = await supabase
            .from('factures')
            .insert(fallbackPayload)
            .select()
            .single()
        data = retry.data
        error = retry.error
    }

    if (error) {
        console.error(error)
        return { error: "Impossible de créer la facture" }
    }

    revalidatePath(`/dashboard/chantiers/${chantierId}`)
    redirect(`/dashboard/factures/${data.id}/edit`)
}

export async function saveFacture(factureId: string, items: any[], factureData?: { status?: string, date_echeance?: string }) {
    const supabase = await createClient()

    // 0. Update facture metadata if provided
    if (factureData) {
        const { error: factureError } = await supabase
            .from('factures')
            .update(factureData)
            .eq('id', factureId)

        if (factureError) {
            console.error("Erreur update facture:", factureError)
            return { error: "Erreur lors de la mise à jour des infos de la facture" }
        }

        // AUTOMATION: TRIGGER GLOBAL INTEGRITY CHECK
        // Whenever a Facture is updated (status or items), we re-evaluate the whole graph.
        const { data: facture } = await supabase.from('factures').select('chantier_id').eq('id', factureId).single()
        if (facture) {
            console.log(`🚀 [WORKFLOW ENGINE] Facture updated. Running integrity check...`)
            const { checkWorkflowIntegrity } = await import('./workflowEngine')
            await checkWorkflowIntegrity(facture.chantier_id)
        }
    }

    // Séparer les nouveaux items des items existants
    const newItems = items.filter(item => item.id.startsWith('new_'))
    const existingItems = items.filter(item => !item.id.startsWith('new_'))

    const promises = []

    // 1. Insertion des nouveaux items
    if (newItems.length > 0) {
        const itemsToInsert = newItems.map(item => ({
            facture_id: factureId,
            description: item.description,
            quantity: item.quantity,
            unit: item.unit,
            unit_price: item.unit_price,
            tva: item.tva,
            article_id: item.article_id || null
        }))
        // @ts-ignore
        promises.push(supabase.from('factures_items').insert(itemsToInsert))
    }

    // 2. Mise à jour des items existants
    if (existingItems.length > 0) {
        const itemsToUpdate = existingItems.map(item => ({
            id: item.id,
            facture_id: factureId,
            description: item.description,
            quantity: item.quantity,
            unit: item.unit,
            unit_price: item.unit_price,
            tva: item.tva,
            article_id: item.article_id || null
        }))
        promises.push(supabase.from('factures_items').upsert(itemsToUpdate, { onConflict: 'id' }))
    }

    const results = await Promise.all(promises)

    const errors = results.filter(r => r.error).map(r => r.error)
    if (errors.length > 0) {
        console.error("Erreur sauvegarde facture:", errors)
        return { error: "Erreur lors de la sauvegarde" }
    }

    // 3. Recalculer les totaux
    const { data: allItems } = await supabase
        .from('factures_items')
        .select('*')
        .eq('facture_id', factureId)

    if (allItems) {
        // Logique standard ou Situation (avec progress_percentage)
        const totalHT = allItems.reduce((acc, item) => {
            const progress = item.progress_percentage !== undefined ? item.progress_percentage : 100
            const amount = item.quantity * item.unit_price * (progress / 100)
            return acc + amount
        }, 0)

        const totalTTC = allItems.reduce((acc, item) => {
            const progress = item.progress_percentage !== undefined ? item.progress_percentage : 100
            const amount = item.quantity * item.unit_price * (progress / 100)
            return acc + (amount * (1 + (item.tva || 0) / 100))
        }, 0)

        await supabase.from('factures').update({
            total_ht: totalHT,
            total_ttc: totalTTC
        }).eq('id', factureId)
    }

    revalidatePath(`/dashboard/factures/${factureId}/edit`)
    return { success: true }
}

export async function deleteFactureItem(itemId: string) {
    const supabase = await createClient()
    await supabase.from('factures_items').delete().eq('id', itemId)
    return { success: true }
}

export async function convertDevisToFacture(devisId: string) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return { error: "Non connecté" }

    // 1. Récupérer le devis et ses lignes
    const { data: devis, error: devisError } = await supabase
        .from('devis')
        .select('*, devis_items(*)')
        .eq('id', devisId)
        .single()

    if (devisError || !devis) return { error: "Devis introuvable" }

    // 2. Créer la facture (ou synchroniser l'existante)
    const companyId = await getCurrentCompanyId(supabase)
    let targetFactureId = ''

    // Verifier si une facture standard existe deja pour ce devis (evite les doublons)
    const { data: existingByDevis } = await supabase
        .from('factures')
        .select('id')
        .eq('devis_id', devisId)
        .eq('type', 'standard')
        .maybeSingle()

    if (existingByDevis?.id) {
        targetFactureId = existingByDevis.id
        await supabase.from('factures_items').delete().eq('facture_id', targetFactureId)
    }

    const newRef = targetFactureId
        ? ''
        : await getNextSequentialReference(supabase, 'factures', 'FAC', companyId)

    if (!targetFactureId) {
        let { data: facture, error: factureError } = await supabase
            .from('factures')
            .insert({
                chantier_id: devis.chantier_id,
                devis_id: devisId,
                status: 'en_attente',
                reference: newRef,
                created_by: user.id,
                date_emission: new Date().toISOString().split('T')[0],
                type: 'standard'
            })
            .select()
            .single()

        if (factureError && (factureError.code === 'PGRST204' || factureError.message?.includes('devis_id'))) {
            const retry = await supabase
                .from('factures')
                .insert({
                    chantier_id: devis.chantier_id,
                    status: 'en_attente',
                    reference: newRef,
                    created_by: user.id,
                    date_emission: new Date().toISOString().split('T')[0],
                    type: 'standard'
                })
                .select()
                .single()
            facture = retry.data
            factureError = retry.error
        }

        if (factureError || !facture) {
            console.error(factureError)
            return { error: "Erreur création facture" }
        }
        targetFactureId = facture.id
    }

    // 3. Copier les lignes et calculer les totaux
    let totalHT = 0
    let totalTTC = 0

    if (devis.devis_items && devis.devis_items.length > 0) {
        const sortedDevisItems = [...devis.devis_items].sort(
            (a: any, b: any) => (a.position ?? 0) - (b.position ?? 0)
        )
        const fullItemsToInsert = sortedDevisItems.map((item: any, idx: number) => {
            const isImg = item.item_type === 'image' || item.details?.is_image === true || Boolean(item.image_url || item.details?.image_url)
            const isSec = item.item_type === 'section' || item.details?.is_sub_section === true
            const dontTotalize = isImg || isSec || item.details?.dont_totalize === true
            if (!dontTotalize) {
                const disc = Number(item.details?.discount_pct) || 0
                const lineHT = (item.quantity || 0) * (item.unit_price || 0) * (1 - disc / 100)
                const lineTVA = lineHT * ((item.tva || 10) / 100)
                totalHT += lineHT
                totalTTC += (lineHT + lineTVA)
            }

            return {
                facture_id: targetFactureId,
                description: item.description,
                quantity: isImg ? 0 : item.quantity,
                unit: isImg ? '' : item.unit,
                unit_price: isImg ? 0 : item.unit_price,
                tva: isImg ? 0 : (item.tva || 10),
                article_id: item.article_id || null,
                progress_percentage: 100,
                item_type: isImg ? 'image' : (item.item_type || 'item'),
                details: item.details || {},
                position: item.position ?? idx,
            }
        })

        let { error: itemsError } = await supabase.from('factures_items').insert(fullItemsToInsert)
        if (itemsError && (itemsError.code === 'PGRST204' || itemsError.code === '42703')) {
            const baseItems = fullItemsToInsert.map(({ item_type, details, position, ...base }) => base)
            const retry = await supabase.from('factures_items').insert(baseItems)
            itemsError = retry.error
        }
        if (itemsError) console.error("Erreur copie items", itemsError)

        // Mise à jour des totaux de la facture
        await supabase.from('factures').update({
            total_ht: totalHT,
            total_ttc: totalTTC
        }).eq('id', targetFactureId)
    }

    // 4. Mettre à jour le statut du devis
    await supabase.from('devis').update({ status: 'en_attente_approbation' }).eq('id', devisId)

    revalidatePath(`/dashboard/devis`)
    revalidatePath(`/dashboard/factures`)

    // On retourne l'ID pour rediriger
    return { success: true, factureId: targetFactureId }
}

export async function createAcompte(devisId: string, percentage: number) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { error: "Non connecté" }

    // 1. Get Devis
    const { data: devis } = await supabase.from('devis').select('*').eq('id', devisId).single()
    if (!devis) return { error: "Devis introuvable" }

    // 2. Create Facture Acompte
    const companyId = await getCurrentCompanyId(supabase)
    const ref = await getNextSequentialReference(supabase, 'factures', 'AC', companyId)
    const { data: facture, error } = await supabase.from('factures').insert({
        chantier_id: devis.chantier_id,
        devis_id: devisId,
        status: 'en_attente',
        type: 'acompte',
        reference: ref,
        created_by: user.id
    }).select().single()

    if (error) return { error: "Erreur création acompte" }

    // 3. Create Item
    const totalTtcDevis = devis.total_ttc || (Number(devis.total_ht || 0) * 1.2)
    const amount = totalTtcDevis * (percentage / 100)
    // Note: Acomptes are often treated as "Non soumis à TVA" on the deposit itself until actual invoice, 
    // BUT typically we show the amount TTC. 
    // To keep simple: 1 item, Qty 1, Price = Amount TTC, TVA = 0 (or simply handle as HT for logic).
    // Better usually: HT amount line with correct Taxes.
    // Let's go simple: 1 line "Acompte X%", Qty 1, Price = Total HT * %, TVA = Same avg or just 20%.

    // Let's use logic: Total HT * %
    const amountHT = (devis.total_ht || 0) * (percentage / 100)

    await supabase.from('factures_items').insert({
        facture_id: facture.id,
        description: `Acompte de ${percentage}% sur le devis ${devis.reference || ''}`,
        quantity: 1,
        unit: 'forfait',
        unit_price: amountHT,
        tva: 20, // Default 20 for now, or fetch from devis items avg?
        progress_percentage: 100 // Fully billed line
    })

    // Update totals
    await supabase.from('factures').update({
        total_ht: amountHT,
        total_ttc: totalTtcDevis * (percentage / 100)
    }).eq('id', facture.id)

    revalidatePath('/dashboard/factures')
    return { success: true, factureId: facture.id }
}

export async function createSituation(devisId: string) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { error: "Non connecté" }

    // 1. Get Devis & Items
    const { data: devis } = await supabase.from('devis').select('*, devis_items(*)').eq('id', devisId).single()
    if (!devis) return { error: "Devis introuvable" }

    // 2. Check previous situations to increment index
    const { count } = await supabase.from('factures')
        .select('*', { count: 'exact', head: true })
        .eq('devis_id', devisId)
        .eq('type', 'situation')

    const nextIndex = (count || 0) + 1
    const ref = `S${nextIndex}-${devis.reference || 'DEVIS'}`

    // 3. Create Facture Situation
    const { data: facture, error } = await supabase.from('factures').insert({
        chantier_id: devis.chantier_id,
        devis_id: devisId,
        status: 'en_attente',
        type: 'situation',
        situation_index: nextIndex,
        reference: ref,
        created_by: user.id
    }).select().single()

    if (error) return { error: "Erreur création situation" }

    // 4. Copy Items with 0% progress initially (or 100% if user prefers pre-fill, let's do 0 for "what have we done this month?")
    // Actually, usually situations are cumulative. "Total realized: 50%".
    // For V1 user asked: "Facturer l'avancement ligne par ligne".
    // Let's init at 0% progress for this invoice.
    if (devis.devis_items) {
        const sortedDevisItems = [...devis.devis_items].sort(
            (a: any, b: any) => (a.position ?? 0) - (b.position ?? 0)
        )
        const fullSitItems = sortedDevisItems.map((item: any, idx: number) => {
            const isImg = item.item_type === 'image' || item.details?.is_image === true || Boolean(item.image_url || item.details?.image_url)
            return {
                facture_id: facture.id,
                description: item.description,
                quantity: isImg ? 0 : item.quantity,
                unit: isImg ? '' : item.unit,
                unit_price: isImg ? 0 : item.unit_price,
                tva: isImg ? 0 : item.tva,
                article_id: item.article_id || null,
                progress_percentage: 0,
                item_type: isImg ? 'image' : (item.item_type || 'item'),
                details: item.details || {},
                position: item.position ?? idx,
            }
        })
        const { error: sitErr } = await supabase.from('factures_items').insert(fullSitItems)
        if (sitErr && (sitErr.code === 'PGRST204' || sitErr.code === '42703')) {
            const baseItems = fullSitItems.map(({ item_type, details, position, ...base }) => base)
            await supabase.from('factures_items').insert(baseItems)
        }
    }

    // Update totals (starts at 0)
    await supabase.from('factures').update({ total_ht: 0, total_ttc: 0 }).eq('id', facture.id)

    revalidatePath('/dashboard/factures')
    return { success: true, factureId: facture.id }
}

export async function deleteFacture(id: string) {
    const supabase = await createClient()

    const { data: existing } = await supabase
        .from('factures')
        .select('status, reference')
        .eq('id', id)
        .maybeSingle()

    if (existing && existing.status !== 'brouillon') {
        return {
            success: false,
            error: "Conformit\u00e9 comptable : impossible de supprimer une facture \u00e9mise. Cr\u00e9ez une facture d'avoir depuis la fiche facture.",
        }
    }

    const { error } = await supabase
        .from('factures')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', id)

    if (error) {
        console.error('Erreur lors de la suppression (soft) de la facture:', error)
        return { success: false, error: error.message }
    }

    revalidatePath('/dashboard/factures')
    return { success: true }
}

export async function restoreFacture(id: string) {
    const supabase = await createClient()

    const { error } = await supabase
        .from('factures')
        .update({ deleted_at: null })
        .eq('id', id)

    if (error) {
        console.error('Erreur lors de la restauration de la facture:', error)
        return { success: false, error: error.message }
    }

    revalidatePath('/dashboard/factures')
    return { success: true }
}

export async function deleteFacturePermanently(id: string) {
    const supabase = await createClient()

    const { data: existing } = await supabase
        .from('factures')
        .select('status')
        .eq('id', id)
        .maybeSingle()

    if (existing && existing.status !== 'brouillon') {
        return {
            success: false,
            error: "Conformit\u00e9 comptable : la suppression d\u00e9finitive d'une facture \u00e9mise est interdite. Utilisez une facture d'avoir.",
        }
    }

    const { error } = await supabase
        .from('factures')
        .delete()
        .eq('id', id)

    if (error) {
        console.error('Erreur lors de la suppression définitive de la facture:', error)
        return { success: false, error: error.message }
    }

    revalidatePath('/dashboard/factures')
    return { success: true }
}

export async function fetchFacturesAction(offset: number, search: string) {
    const supabase = await createClient()
    const limit = 50
    const trimmed = search.trim()

    if (trimmed) {
        const { data, error } = await supabase
            .from('factures')
            .select(`
                *,
                factures_items (*),
                chantiers (
                    id,
                    name,
                    clients ( id, name, address_line1, city, zip_code, email, billing_email )
                )
            `)
            .order('date_emission', { ascending: false })
            .limit(400)

        if (error) {
            console.error('Error searching factures:', error)
            return []
        }

        const matched = (data || []).filter((f: any) =>
            matchesMultiWordQuery(
                [
                    f.reference,
                    f.type,
                    f.status,
                    f.chantiers?.name,
                    f.chantiers?.clients?.name,
                    f.chantiers?.clients === null ? "client supprime" : "",
                    f.total_ttc ? Number(f.total_ttc).toFixed(2) : "",
                ],
                trimmed
            )
        )

        return matched.slice(offset, offset + limit)
    }

    const { data, error } = await supabase
        .from('factures')
        .select(`
            *,
            factures_items (*),
            chantiers (
                id,
                name,
                clients ( id, name, address_line1, city, zip_code, email, billing_email )
            )
        `)
        .order('date_emission', { ascending: false })
        .range(offset, offset + limit - 1)

    if (error) {
        console.error('Error fetching factures:', error)
        return []
    }

    return data || []
}

export async function updateFactureMeta(
    factureId: string,
    payload: { status?: string; date_echeance?: string | null }
) {
    const supabase = await createClient()
    const updateData: Record<string, any> = {}
    if (payload.status !== undefined) updateData.status = payload.status
    if (payload.date_echeance !== undefined) updateData.date_echeance = payload.date_echeance

    if (Object.keys(updateData).length === 0) return { success: true }

    const { error } = await supabase
        .from('factures')
        .update(updateData)
        .eq('id', factureId)

    if (error) {
        console.error('Erreur updateFactureMeta:', error)
        return { error: error.message }
    }

    const { data: facture } = await supabase
        .from('factures')
        .select('chantier_id')
        .eq('id', factureId)
        .maybeSingle()

    if (facture?.chantier_id) {
        try {
            const { checkWorkflowIntegrity } = await import('./workflowEngine')
            await checkWorkflowIntegrity(facture.chantier_id)
        } catch {
            // non bloquant
        }
    }

    revalidatePath(`/dashboard/factures/${factureId}/edit`)
    revalidatePath('/dashboard/factures')
    return { success: true }
}

export async function saveSituationProgress(
    factureId: string,
    progressUpdates: Array<{ id: string; progress_percentage: number }>
) {
    const supabase = await createClient()

    const { data: facture } = await supabase
        .from('factures')
        .select('id, type, status, chantier_id')
        .eq('id', factureId)
        .single()

    if (!facture) return { error: 'Facture introuvable' }
    if (facture.type !== 'situation') {
        return { error: 'Seules les factures de situation peuvent ajuster leur avancement.' }
    }
    if (facture.status === 'payee') {
        return { error: 'Cette facture est deja payee et verrouillee.' }
    }

    await Promise.all(
        progressUpdates.map((u) =>
            supabase
                .from('factures_items')
                .update({
                    progress_percentage: Math.max(0, Math.min(100, Number(u.progress_percentage) || 0)),
                })
                .eq('id', u.id)
                .eq('facture_id', factureId)
        )
    )

    const { data: allItems } = await supabase
        .from('factures_items')
        .select('*')
        .eq('facture_id', factureId)

    if (allItems) {
        const totalHT = allItems.reduce((acc, item) => {
            const progress = item.progress_percentage ?? 100
            return acc + (Number(item.quantity) || 0) * (Number(item.unit_price) || 0) * (progress / 100)
        }, 0)
        const totalTTC = allItems.reduce((acc, item) => {
            const progress = item.progress_percentage ?? 100
            const lht = (Number(item.quantity) || 0) * (Number(item.unit_price) || 0) * (progress / 100)
            return acc + lht * (1 + (Number(item.tva) || 0) / 100)
        }, 0)

        await supabase
            .from('factures')
            .update({ total_ht: totalHT, total_ttc: totalTTC })
            .eq('id', factureId)
    }

    revalidatePath(`/dashboard/factures/${factureId}/edit`)
    revalidatePath('/dashboard/factures')
    return { success: true }
}

export async function recordFacturePayment(
    factureId: string,
    payment: { amount: number; date: string; method: PaymentMethod; note?: string }
) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { error: 'Non connecte' }
    const roleInfo = await getCurrentUserRoleAction(user.email)
    if (!getRolePermissions(roleInfo.role).canManageFactures) {
        return { error: "Acces refuse : vous n'avez pas les droits de facturation." }
    }
    const amount = Number(payment.amount)
    if (!amount || amount <= 0) {
        return { error: 'Le montant du reglement doit etre superieur a 0.' }
    }

    const { data: facture } = await supabase
        .from('factures')
        .select('*')
        .eq('id', factureId)
        .single()

    if (!facture) return { error: 'Facture introuvable' }

    const existingPayments = extractFacturePayments(facture)
    const nextPayment: FacturePayment = {
        id: `pay_${Date.now()}`,
        date: payment.date || new Date().toISOString().split('T')[0],
        amount: Math.round(amount * 100) / 100,
        method: payment.method || 'virement',
        note: payment.note?.trim() || undefined,
    }
    const nextPayments = [...existingPayments, nextPayment]
    const totalPaid = computePaidTotal(nextPayments)
    const totalTtc = Number(facture.total_ttc) || Number(facture.total_ht || 0) * 1.1
    const nextStatus = totalPaid >= totalTtc - 0.01 ? 'payee' : facture.status

    let { error } = await supabase
        .from('factures')
        .update({ payments: nextPayments, status: nextStatus })
        .eq('id', factureId)

    // Fallback si colonne payments pas encore migree
    if (error && (error.code === 'PGRST204' || error.code === '42703' || error.message?.includes('payments'))) {
        const retry = await supabase
            .from('factures')
            .update({ status: nextStatus })
            .eq('id', factureId)
        error = retry.error
    }

    if (error) {
        return { error: error.message }
    }

    if (nextStatus === 'payee' && facture.chantier_id) {
        try {
            const { checkWorkflowIntegrity } = await import('./workflowEngine')
            await checkWorkflowIntegrity(facture.chantier_id)
        } catch {
            // non bloquant
        }
    }

    revalidatePath(`/dashboard/factures/${factureId}/edit`)
    revalidatePath('/dashboard/factures')
    return { success: true, payments: nextPayments, status: nextStatus }
}

export async function createAvoirFacture(factureId: string) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { error: 'Non connecte' }
    const roleInfo = await getCurrentUserRoleAction(user.email)
    if (!getRolePermissions(roleInfo.role).canManageFactures) {
        return { error: "Acces refuse : vous n'avez pas les droits pour emettre un avoir." }
    }

    const { data: orig, error: origErr } = await supabase
        .from('factures')
        .select('*, factures_items(*)')
        .eq('id', factureId)
        .single()

    if (origErr || !orig) return { error: 'Facture origine introuvable' }
    if (orig.type === 'avoir') {
        return { error: "Impossible de creer un avoir sur un avoir." }
    }

    const companyId = await getCurrentCompanyId(supabase)
    const avoirRef = await getNextSequentialReference(supabase, 'factures', 'AV', companyId)
    const negHT = -Math.abs(Number(orig.total_ht) || 0)
    const negTTC = -Math.abs(Number(orig.total_ttc) || 0)

    const insertPayload: Record<string, any> = {
        chantier_id: orig.chantier_id,
        devis_id: orig.devis_id || null,
        parent_facture_id: orig.id,
        type: 'avoir',
        status: 'payee',
        reference: avoirRef,
        date_emission: new Date().toISOString().split('T')[0],
        total_ht: negHT,
        total_ttc: negTTC,
        company_id: companyId,
        created_by: user.id,
    }

    let { data: avoir, error: insErr } = await supabase
        .from('factures')
        .insert(insertPayload)
        .select()
        .single()

    if (insErr && (insErr.code === 'PGRST204' || insErr.code === '42703')) {
        const { parent_facture_id, company_id, devis_id, ...minimalPayload } = insertPayload
        const retry = await supabase
            .from('factures')
            .insert(minimalPayload)
            .select()
            .single()
        avoir = retry.data
        insErr = retry.error
    }

    if (insErr || !avoir) {
        return { error: "Erreur lors de la creation de l'avoir : " + (insErr?.message || '') }
    }

    if (orig.factures_items && orig.factures_items.length > 0) {
        const negItems = orig.factures_items.map((it: any) => ({
            facture_id: avoir.id,
            description: `Avoir ? ${it.description || 'Prestation'}`,
            quantity: it.quantity,
            unit: it.unit,
            unit_price: -Math.abs(Number(it.unit_price) || 0),
            tva: it.tva || 10,
            article_id: it.article_id || null,
            progress_percentage: it.progress_percentage ?? 100,
        }))
        await supabase.from('factures_items').insert(negItems)
    }

    revalidatePath('/dashboard/factures')
    return { success: true, avoirId: avoir.id }
}
