'use server'

import crypto from 'crypto'
import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { sanitizeNodeDataForTemplate } from '@/lib/workflow/types'

export async function saveTemplate(name: string, description: string, nodes: any[], edges: any[]) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) return { error: 'Non connecté' }
    if (!name || !name.trim()) return { error: 'Le nom du modèle est requis' }

    // Sanitize every node so chantier-specific devis_id, facture_id, emails and runtime flags never leak
    const sanitizedNodes = (nodes || []).map((n: any) => ({
        id: n.id,
        type: n.type || 'step',
        action_type: n.action_type || 'empty',
        label: n.label || 'Étape',
        position_x: Math.round(Number(n.position_x) || 0),
        position_y: Math.round(Number(n.position_y) || 0),
        data: sanitizeNodeDataForTemplate(n.data),
    }))

    const sanitizedEdges = (edges || []).map((e: any) => ({
        source: e.source,
        target: e.target,
        source_handle: e.source_handle || null,
    }))

    const { data, error } = await supabase
        .from('chantier_templates')
        .insert({
            name: name.trim(),
            description: description?.trim() || '',
            nodes: sanitizedNodes,
            edges: sanitizedEdges,
            is_public: false,
        })
        .select()
        .single()

    if (error) {
        console.error('Save Template Error:', error)
        return { error: 'Erreur lors de la sauvegarde du modèle' }
    }

    return { success: true, data }
}

export async function getTemplates() {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) return { error: 'Non connecté', data: [] }

    const { data, error } = await supabase
        .from('chantier_templates')
        .select('*')
        .order('created_at', { ascending: false })

    if (error) {
        console.error('Get Templates Error:', error)
        return { error: 'Impossible de récupérer les modèles', data: [] }
    }

    return { data }
}

export async function loadTemplate(chantierId: string, templateId: string) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) return { error: 'Non connecté' }

    // 1. Fetch Template
    const { data: template, error: templateError } = await supabase
        .from('chantier_templates')
        .select('*')
        .eq('id', templateId)
        .single()

    if (templateError || !template) {
        return { error: 'Modèle introuvable' }
    }

    const templateNodes = Array.isArray(template.nodes) ? template.nodes : []
    const templateEdges = Array.isArray(template.edges) ? template.edges : []

    // 2. Remap old IDs to fresh UUIDs (including condition branches!)
    const idMap = new Map<string, string>()
    for (const node of templateNodes) {
        idMap.set(node.id, crypto.randomUUID())
    }

    const newNodes = templateNodes.map((node: any) => {
        const newId = idMap.get(node.id) || crypto.randomUUID()
        const cleanData = sanitizeNodeDataForTemplate(node.data)

        // Remap condition branches map from old target IDs -> new target IDs
        if (cleanData.branches && typeof cleanData.branches === 'object') {
            const remappedBranches: Record<string, 'true' | 'false'> = {}
            for (const [oldTargetId, branch] of Object.entries(cleanData.branches)) {
                const mappedTarget = idMap.get(oldTargetId)
                if (mappedTarget && (branch === 'true' || branch === 'false')) {
                    remappedBranches[mappedTarget] = branch
                }
            }
            cleanData.branches = remappedBranches
        }

        return {
            id: newId,
            chantier_id: chantierId,
            type: node.type || 'step',
            action_type: node.action_type || 'empty',
            label: node.label || 'Étape',
            status: 'pending',
            position_x: Math.round(Number(node.position_x) || 0),
            position_y: Math.round(Number(node.position_y) || 0),
            data: cleanData,
        }
    })

    const newEdgesWithHandle = templateEdges
        .map((edge: any) => {
            const source = idMap.get(edge.source)
            const target = idMap.get(edge.target)
            if (!source || !target) return null
            return {
                id: crypto.randomUUID(),
                chantier_id: chantierId,
                source,
                target,
                source_handle: edge.source_handle || null,
            }
        })
        .filter(Boolean)

    // 3. Try atomic RPC first (from migration 20261207000000_workflow_v2.sql)
    const { error: rpcError } = await supabase.rpc('replace_chantier_graph', {
        p_chantier_id: chantierId,
        p_nodes: newNodes,
        p_edges: newEdgesWithHandle,
    })

    if (rpcError) {
        // Fallback when RPC migration has not yet been applied
        await supabase.from('chantier_edges').delete().eq('chantier_id', chantierId)
        await supabase.from('chantier_nodes').delete().eq('chantier_id', chantierId)

        if (newNodes.length > 0) {
            const { error: nodesError } = await supabase.from('chantier_nodes').insert(newNodes)
            if (nodesError) {
                console.error('Insert Nodes Error:', nodesError)
                return { error: "Erreur lors de l'import des étapes" }
            }
        }

        if (newEdgesWithHandle.length > 0) {
            // Try with source_handle; if column doesn't exist yet, insert without it
            const { error: edgesError } = await supabase
                .from('chantier_edges')
                .insert(newEdgesWithHandle)
            if (edgesError) {
                const legacyEdges = newEdgesWithHandle.map(({ source_handle, ...rest }: any) => rest)
                const { error: legacyEdgesError } = await supabase
                    .from('chantier_edges')
                    .insert(legacyEdges)
                if (legacyEdgesError) {
                    console.error('Insert Edges Error:', legacyEdgesError)
                    return { error: "Erreur lors de l'import des liens" }
                }
            }
        }
    }

    await supabase.from('chantier_logs').insert({
        chantier_id: chantierId,
        level: 'info',
        message: `📂 Modèle "${template.name}" chargé (${newNodes.length} étapes).`,
    })

    revalidatePath(`/dashboard/chantiers/${chantierId}`)
    revalidatePath(`/dashboard/chantiers/${chantierId}/suivi`)
    return { success: true, nodes: newNodes, edges: newEdgesWithHandle }
}
