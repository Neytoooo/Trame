'use server'

import crypto from 'crypto'
import { Resend } from 'resend'
import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { getURL } from '@/utils/getURL'
import {
    getEdgeBranch,
    topologicalSortReachable,
} from '@/lib/workflow/graphUtils'
import {
    buildSafeEmailHtml,
    generateIcsContent,
    resolveTemplateString,
    type TemplateVariableContext,
} from '@/lib/workflow/templateVars'
import { createShareToken } from '@/lib/workflow/shareToken'
import type {
    ConditionOperator,
    WorkflowEdge,
    WorkflowNode,
    WorkflowNodeData,
} from '@/lib/workflow/types'

function getResendClient(): Resend | null {
    const key = process.env.RESEND_API_KEY
    if (!key) return null
    return new Resend(key)
}

function getFromEmail(): string {
    return process.env.RESEND_FROM_EMAIL || 'Trame <onboarding@resend.dev>'
}

async function writeLog(
    supabase: Awaited<ReturnType<typeof createClient>>,
    chantierId: string,
    level: 'info' | 'warning' | 'error',
    message: string
) {
    try {
        await supabase.from('chantier_logs').insert({
            chantier_id: chantierId,
            level,
            message,
        })
    } catch (err) {
        console.error('[WORKFLOW LOG ERROR]', err)
    }
}

function compareCondition(
    actual: number | boolean,
    operator: ConditionOperator,
    expectedRaw: number | string | boolean | undefined
): boolean {
    if (typeof actual === 'boolean') {
        const expectedBool =
            typeof expectedRaw === 'boolean'
                ? expectedRaw
                : String(expectedRaw).toLowerCase() === 'true' || expectedRaw === '1'
        return operator === '!=' ? actual !== expectedBool : actual === expectedBool
    }

    const expected = Number(expectedRaw ?? 0)
    if (Number.isNaN(expected)) return false

    switch (operator) {
        case '>':
            return actual > expected
        case '>=':
            return actual >= expected
        case '<':
            return actual < expected
        case '<=':
            return actual <= expected
        case '==':
            return actual === expected
        case '!=':
            return actual !== expected
        default:
            return actual > expected
    }
}

function formatRemainingDelay(untilMs: number, nowMs: number): string {
    const diffMs = Math.max(0, untilMs - nowMs)
    const hours = Math.floor(diffMs / (1000 * 60 * 60))
    const days = Math.floor(hours / 24)
    const remHours = hours % 24
    if (days > 0) return `${days}j ${remHours}h`
    if (hours > 0) return `${hours}h`
    const mins = Math.max(1, Math.ceil(diffMs / (1000 * 60)))
    return `${mins} min`
}

/**
 * CORE ENGINE V2: checkWorkflowIntegrity
 * Deterministic DAG evaluator with topological sorting, cycle safety, condition branching,
 * delay timers, aggregated stock checking, real idempotent Resend/.ics/webhook actions,
 * and structured chantier_logs auditing.
 */
export async function checkWorkflowIntegrity(chantierId: string) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { success: false, error: 'Non authentifié' }
    }

    // 1. Fetch graph & full business context in parallel
    const [nodesRes, edgesRes, chantierRes, devisRes, facturesRes, companyRes] = await Promise.all([
        supabase.from('chantier_nodes').select('*').eq('chantier_id', chantierId),
        supabase.from('chantier_edges').select('*').eq('chantier_id', chantierId),
        supabase.from('chantiers').select('*, clients(*)').eq('id', chantierId).single(),
        supabase
            .from('devis')
            .select('*, devis_items(*)')
            .eq('chantier_id', chantierId)
            .order('created_at', { ascending: false }),
        supabase
            .from('factures')
            .select('*, factures_items(*)')
            .eq('chantier_id', chantierId)
            .is('deleted_at', null)
            .order('date_emission', { ascending: false }),
        supabase.from('company_settings').select('*').eq('user_id', user.id).maybeSingle(),
    ])

    const nodes = (nodesRes.data || []) as WorkflowNode[]
    const edges = (edgesRes.data || []) as WorkflowEdge[]
    const chantier = chantierRes.data
    const devisList = devisRes.data || []
    const facturesList = facturesRes.data || []
    const company = companyRes.data || null

    if (nodes.length === 0) {
        return { success: true, message: 'Aucun nœud sur ce chantier', updates: [] }
    }

    const startNode = nodes.find((n) => n.action_type === 'play')
    if (!startNode) {
        return { success: false, error: 'Aucun nœud Lancement (play) trouvé sur le graphe' }
    }

    // 2. Topological sort over reachable subgraph from Lancement
    const { orderedIds, reachableIds, hasCycle } = topologicalSortReachable(
        nodes,
        edges,
        startNode.id
    )

    if (hasCycle) {
        await writeLog(
            supabase,
            chantierId,
            'warning',
            'Cycle détecté dans le graphe : certains liens circulaires ont été ignorés par sécurité.'
        )
    }

    // Live in-memory working state for single-pass cascade propagation
    const nodeMap = new Map<string, WorkflowNode>()
    const nextStatus = new Map<string, string>()
    const nextData = new Map<string, WorkflowNodeData>()
    const dataChanged = new Set<string>()
    const statusChanged = new Set<string>()

    for (const n of nodes) {
        nodeMap.set(n.id, n)
        nextStatus.set(n.id, n.status)
        nextData.set(n.id, { ...(n.data || {}) })
    }

    const setNodeStatus = (id: string, status: string) => {
        if (nextStatus.get(id) !== status) {
            nextStatus.set(id, status)
            statusChanged.add(id)
        }
    }

    const patchNodeData = (id: string, patch: Partial<WorkflowNodeData>) => {
        const current = nextData.get(id) || {}
        let changed = false
        for (const [k, v] of Object.entries(patch)) {
            if (JSON.stringify(current[k]) !== JSON.stringify(v)) {
                changed = true
                break
            }
        }
        if (changed) {
            nextData.set(id, { ...current, ...patch })
            dataChanged.add(id)
        }
    }

    // Helper: Build client share URL if sharing is enabled
    const shareEnabled = Boolean(
        chantier?.share_enabled ?? startNode.data?.client_share_enabled ?? false
    )
    const shareToken = chantier?.share_token || startNode.data?.client_share_token || null
    const baseSiteUrl = getURL().replace(/\/$/, '')
    const suiviUrl =
        shareEnabled && shareToken ? `${baseSiteUrl}/suivi/${chantierId}?token=${shareToken}` : null

    // Helper: Find best associated quote for a node (explicit devis_id -> parent quote node -> latest chantier quote)
    const resolveQuoteForNode = (node: WorkflowNode, incomingEdges: WorkflowEdge[]) => {
        const d = nextData.get(node.id)
        if (d?.devis_id) {
            const direct = devisList.find((q: any) => q.id === d.devis_id)
            if (direct) return direct
        }
        for (const e of incomingEdges) {
            const parent = nodeMap.get(e.source)
            const parentDevisId = parent ? nextData.get(parent.id)?.devis_id : null
            if (parentDevisId) {
                const fromParent = devisList.find((q: any) => q.id === parentDevisId)
                if (fromParent) return fromParent
            }
        }
        return devisList[0] || null
    }

    // Helper: Aggregate article quantities & check stock against DB
    const evaluateStockForQuote = async (quote: any) => {
        if (!quote || !quote.devis_items || quote.devis_items.length === 0) {
            return { hasItems: false, stockOk: false, missingItems: [] as string[] }
        }

        const requiredByArticle = new Map<string, number>()
        for (const item of quote.devis_items) {
            if (!item.article_id) continue
            const qty = Number(item.quantity) || 0
            if (qty <= 0) continue
            requiredByArticle.set(
                item.article_id,
                (requiredByArticle.get(item.article_id) || 0) + qty
            )
        }

        const articleIds = Array.from(requiredByArticle.keys())
        if (articleIds.length === 0) {
            return { hasItems: true, stockOk: true, missingItems: [] as string[] }
        }

        const { data: articles } = await supabase
            .from('articles')
            .select('id, stock, name, unit')
            .in('id', articleIds)

        const articlesMap = new Map<string, any>((articles || []).map((a: any) => [a.id, a]))
        const missingItems: string[] = []

        for (const [articleId, totalRequired] of requiredByArticle.entries()) {
            const art = articlesMap.get(articleId)
            if (!art) continue
            const currentStock = Number(art.stock) || 0
            if (currentStock < totalRequired) {
                missingItems.push(
                    `${art.name} (Stock: ${currentStock}, Requis: ${totalRequired}${art.unit ? ' ' + art.unit : ''})`
                )
            }
        }

        return {
            hasItems: true,
            stockOk: missingItems.length === 0,
            missingItems,
        }
    }

    // Build incoming edges index
    const incomingByNode = new Map<string, WorkflowEdge[]>()
    for (const e of edges) {
        const arr = incomingByNode.get(e.target) || []
        arr.push(e)
        incomingByNode.set(e.target, arr)
    }

    const isPlayActive = nextStatus.get(startNode.id) === 'done'
    const logEntries: { level: 'info' | 'warning' | 'error'; message: string }[] = []

    // 3. Evaluate reachable nodes in strict topological order
    for (const nodeId of orderedIds) {
        const node = nodeMap.get(nodeId)
        if (!node) continue
        if (node.id === startNode.id) continue

        const currentData = nextData.get(node.id) || {}
        const incoming = (incomingByNode.get(node.id) || []).filter((e) =>
            reachableIds.has(e.source)
        )

        // If Lancement is OFF, revert non-start reachable nodes to pending & clear skip flag
        if (!isPlayActive) {
            if (nextStatus.get(node.id) !== 'pending') {
                setNodeStatus(node.id, 'pending')
            }
            if (currentData.branch_skipped) {
                patchNodeData(node.id, { branch_skipped: false })
            }
            continue
        }

        // Check parent statuses & conditional branch routing
        // Supports clean merge/join nodes downstream of a Condition (If/Else):
        // a node is skipped ONLY if ALL its incoming paths were skipped/rejected.
        let activeParentCount = 0
        let allActiveParentsDone = true
        let anyRejectedByBranch = false

        for (const edge of incoming) {
            const parentNode = nodeMap.get(edge.source)
            const parentStatus = nextStatus.get(edge.source)
            const parentData = nextData.get(edge.source)

            // This incoming path was skipped upstream
            if (parentData?.branch_skipped) {
                anyRejectedByBranch = true
                continue
            }

            // If parent is a condition node that has evaluated, check if this edge is on the chosen branch
            if (parentNode?.action_type === 'condition') {
                const edgeBranch = getEdgeBranch(edge, {
                    action_type: parentNode.action_type,
                    data: parentData,
                })
                const condResult = parentData?.condition_result
                if (typeof condResult === 'boolean') {
                    const expectedBranch = condResult ? 'true' : 'false'
                    if (edgeBranch !== expectedBranch) {
                        anyRejectedByBranch = true
                        continue
                    }
                } else {
                    activeParentCount++
                    allActiveParentsDone = false
                    continue
                }
            }

            activeParentCount++
            if (parentStatus !== 'done') {
                allActiveParentsDone = false
            }
        }

        const blockedByFalseBranch = incoming.length > 0 && activeParentCount === 0 && anyRejectedByBranch
        const allParentsDone = activeParentCount > 0 && allActiveParentsDone

        if (blockedByFalseBranch) {
            patchNodeData(node.id, { branch_skipped: true })
            if (nextStatus.get(node.id) !== 'pending') {
                setNodeStatus(node.id, 'pending')
            }
            continue
        } else if (currentData.branch_skipped) {
            patchNodeData(node.id, { branch_skipped: false })
        }

        if (!allParentsDone) {
            if (nextStatus.get(node.id) === 'done' || nextStatus.get(node.id) === 'waiting') {
                setNodeStatus(node.id, 'pending')
            }
            continue
        }

        // All parents are DONE & branch is active -> evaluate this node's business logic!
        const actionType = node.action_type

        // A. QUOTE (Création de devis)
        if (actionType === 'quote') {
            const linkedDevisId = currentData.devis_id
            const validStatuses = ['en_attente_approbation', 'valide', 'signe', 'approuve']
            let isValid = false

            if (linkedDevisId) {
                const linkedQuote = devisList.find((d: any) => d.id === linkedDevisId)
                isValid = Boolean(linkedQuote && validStatuses.includes(linkedQuote.status))
            } else {
                isValid = devisList.some((d: any) => validStatuses.includes(d.status))
            }

            if (isValid) {
                if (nextStatus.get(node.id) !== 'done') {
                    setNodeStatus(node.id, 'done')
                    logEntries.push({
                        level: 'info',
                        message: `✅ Étape "${node.label}" validée automatiquement (devis approuvé).`,
                    })
                }
            } else if (nextStatus.get(node.id) === 'done') {
                setNodeStatus(node.id, 'pending')
            }
        }

        // B. INVOICE (Création de facture — per-node facture_id binding!)
        else if (actionType === 'invoice') {
            const linkedFactureId = currentData.facture_id
            const paidStatuses = ['payee', 'paye']
            let isPaid = false

            if (linkedFactureId) {
                const linkedFacture = facturesList.find((f: any) => f.id === linkedFactureId)
                isPaid = Boolean(linkedFacture && paidStatuses.includes(linkedFacture.status))
            } else {
                isPaid = facturesList.some((f: any) => paidStatuses.includes(f.status))
            }

            if (isPaid) {
                if (nextStatus.get(node.id) !== 'done') {
                    setNodeStatus(node.id, 'done')
                    logEntries.push({
                        level: 'info',
                        message: `💶 Étape "${node.label}" validée automatiquement (facture encaissée).`,
                    })
                }
            } else if (nextStatus.get(node.id) === 'done') {
                setNodeStatus(node.id, 'pending')
            }
        }

        // C. CLIENT CHOICE (Validation choix matériaux / devis rempli)
        else if (actionType === 'client_choice') {
            const quoteToCheck = resolveQuoteForNode(node, incoming)
            if (quoteToCheck) {
                const hasItems =
                    Array.isArray(quoteToCheck.devis_items) && quoteToCheck.devis_items.length > 0
                const validStatus = [
                    'en_attente',
                    'en_attente_approbation',
                    'valide',
                    'signe',
                    'approuve',
                ].includes(quoteToCheck.status)

                if (hasItems && validStatus) {
                    if (nextStatus.get(node.id) !== 'done') {
                        setNodeStatus(node.id, 'done')
                        logEntries.push({
                            level: 'info',
                            message: `🎨 Étape "${node.label}" validée (devis ${quoteToCheck.reference || ''} complété).`,
                        })
                    }
                } else if (nextStatus.get(node.id) === 'done') {
                    setNodeStatus(node.id, 'pending')
                }
            }
        }

        // D. MATERIAL ORDER (Stock Check avec agrégation par article)
        else if (actionType === 'material_order') {
            const quoteToCheck = resolveQuoteForNode(node, incoming)

            if (!quoteToCheck || quoteToCheck.status === 'refuse') {
                if (nextStatus.get(node.id) !== 'waiting') {
                    setNodeStatus(node.id, 'waiting')
                    logEntries.push({
                        level: 'warning',
                        message: `⏳ "${node.label}" en attente : aucun devis actif trouvé pour vérifier le stock.`,
                    })
                }
                continue
            }

            const { hasItems, stockOk, missingItems } = await evaluateStockForQuote(quoteToCheck)

            if (!hasItems) {
                if (nextStatus.get(node.id) !== 'waiting') {
                    setNodeStatus(node.id, 'waiting')
                }
                continue
            }

            const orderConfirmed = currentData.order_confirmed === true

            if (stockOk) {
                patchNodeData(node.id, {
                    missing_items: [],
                    notification_sent: false,
                    order_confirmed: false,
                })
                if (nextStatus.get(node.id) !== 'done') {
                    setNodeStatus(node.id, 'done')
                    logEntries.push({
                        level: 'info',
                        message: `📦 Stock suffisant pour "${node.label}" — étape validée automatiquement.`,
                    })
                }
            } else if (orderConfirmed) {
                patchNodeData(node.id, { missing_items: missingItems })
                if (nextStatus.get(node.id) !== 'done') {
                    setNodeStatus(node.id, 'done')
                    logEntries.push({
                        level: 'info',
                        message: `📦 Commande confirmée manuellement pour "${node.label}" — étape débloquée.`,
                    })
                }
            } else {
                patchNodeData(node.id, { missing_items: missingItems })

                if (!currentData.notification_sent) {
                    const missingText = missingItems.join(', ')
                    const targetUserId = quoteToCheck.created_by || chantier?.created_by || user.id

                    const { error: notifError } = await supabase.from('notifications').insert({
                        user_id: targetUserId,
                        type: 'material_request',
                        title: `Commande Requise : ${node.label}`,
                        message: `Stock insuffisant pour le chantier "${chantier?.name || ''}". Manquants : ${missingText}.`,
                        data: {
                            chantier_id: chantierId,
                            node_id: node.id,
                            missing_items: missingItems,
                        },
                    })

                    if (!notifError) {
                        patchNodeData(node.id, { notification_sent: true })
                        logEntries.push({
                            level: 'warning',
                            message: `⚠️ Rupture de stock sur "${node.label}" : ${missingText}. Alerte envoyée dans Annonces.`,
                        })
                    } else {
                        logEntries.push({
                            level: 'error',
                            message: `❌ Impossible de créer la notification de stock : ${notifError.message}`,
                        })
                    }
                }

                if (nextStatus.get(node.id) !== 'waiting') {
                    setNodeStatus(node.id, 'waiting')
                }
            }
        }

        // E. CONDITION (Si / Sinon)
        else if (actionType === 'condition') {
            const field = currentData.condition_field || 'devis_total_ttc'
            const operator = (currentData.condition_operator || '>') as ConditionOperator
            const threshold = currentData.condition_value ?? 5000
            const quoteToCheck = resolveQuoteForNode(node, incoming)

            let result = false
            let detail = ''

            if (field === 'devis_total_ttc') {
                const computed = Array.isArray(quoteToCheck?.devis_items)
                    ? quoteToCheck.devis_items.reduce((acc: number, it: any) => {
                          if (it.item_type === 'section' || it.details?.is_sub_section || it.details?.dont_totalize) return acc
                          const disc = Number(it.details?.discount_pct) || 0
                          const ht = (Number(it.quantity) || 0) * (Number(it.unit_price) || 0) * (1 - disc / 100)
                          const tva = it.tva !== undefined && it.tva !== null ? Number(it.tva) : 20
                          return acc + ht * (1 + tva / 100)
                      }, 0)
                    : 0
                const val = computed > 0 ? computed : Number(quoteToCheck?.total_ht ?? 0) * 1.2
                result = compareCondition(val, operator, threshold)
                detail = `Devis TTC (${val.toFixed(2)} €) ${operator} ${threshold} € → ${result ? 'OUI' : 'NON'}`
            } else if (field === 'devis_total_ht') {
                const val = Number(quoteToCheck?.total_ht ?? 0)
                result = compareCondition(val, operator, threshold)
                detail = `Devis HT (${val.toFixed(2)} €) ${operator} ${threshold} € → ${result ? 'OUI' : 'NON'}`
            } else if (field === 'stock_ok') {
                const stockEval = await evaluateStockForQuote(quoteToCheck)
                result = compareCondition(stockEval.stockOk, operator === '!=' ? '!=' : '==', true)
                detail = `Stock disponible (${stockEval.stockOk ? 'OK' : 'Manquant'}) → ${result ? 'OUI' : 'NON'}`
            } else if (field === 'facture_payee') {
                const linkedFactureId = currentData.facture_id
                const paid = linkedFactureId
                    ? facturesList.some(
                          (f: any) =>
                              f.id === linkedFactureId &&
                              ['payee', 'paye'].includes(f.status)
                      )
                    : facturesList.some((f: any) => ['payee', 'paye'].includes(f.status))
                result = compareCondition(paid, operator === '!=' ? '!=' : '==', true)
                detail = `Facture payée (${paid ? 'Oui' : 'Non'}) → ${result ? 'OUI' : 'NON'}`
            }

            const prevResult = currentData.condition_result
            patchNodeData(node.id, { condition_result: result })
            if (nextStatus.get(node.id) !== 'done' || prevResult !== result) {
                setNodeStatus(node.id, 'done')
                logEntries.push({
                    level: 'info',
                    message: `🔀 Condition "${node.label}" évaluée : ${detail}`,
                })
            }
        }

        // F. DELAY (Délai / Relance)
        else if (actionType === 'delay') {
            const days = Number(currentData.delay_days ?? 0)
            const hours = Number(currentData.delay_hours ?? 0)
            const totalMs = Math.max(0, (days * 24 + hours) * 60 * 60 * 1000)

            if (currentData.bypass_delay || totalMs === 0) {
                if (nextStatus.get(node.id) !== 'done') {
                    setNodeStatus(node.id, 'done')
                    logEntries.push({
                        level: 'info',
                        message: `⏱️ Délai "${node.label}" validé${currentData.bypass_delay ? ' (passé manuellement)' : ''}.`,
                    })
                }
            } else {
                const nowMs = Date.now()
                let startedAt = currentData.delay_started_at
                let untilIso = currentData.delay_until

                if (!startedAt || !untilIso) {
                    startedAt = new Date(nowMs).toISOString()
                    untilIso = new Date(nowMs + totalMs).toISOString()
                    patchNodeData(node.id, {
                        delay_started_at: startedAt,
                        delay_until: untilIso,
                    })
                    logEntries.push({
                        level: 'info',
                        message: `⏳ Délai "${node.label}" démarré (${days}j ${hours}h — déblocage prévu le ${new Date(untilIso).toLocaleString('fr-FR')}).`,
                    })
                }

                const untilMs = new Date(untilIso).getTime()
                if (nowMs >= untilMs) {
                    if (nextStatus.get(node.id) !== 'done') {
                        setNodeStatus(node.id, 'done')
                        logEntries.push({
                            level: 'info',
                            message: `⏱️ Délai "${node.label}" écoulé — suite du flux débloquée.`,
                        })
                    }
                } else {
                    if (nextStatus.get(node.id) !== 'waiting') {
                        setNodeStatus(node.id, 'waiting')
                        logEntries.push({
                            level: 'info',
                            message: `⏳ "${node.label}" en attente (reste ${formatRemainingDelay(untilMs, nowMs)}).`,
                        })
                    }
                }
            }
        }

        // G. EMAIL AUTOMATIQUE (Idempotent + Variables dynamiques + HTML sécurisé)
        else if (actionType === 'email') {
            if (currentData.last_executed_at) {
                if (nextStatus.get(node.id) !== 'done') {
                    setNodeStatus(node.id, 'done')
                }
                continue
            }

            const recipient =
                currentData.custom_email?.trim() ||
                chantier?.clients?.email ||
                chantier?.email_contact ||
                null

            if (!recipient) {
                patchNodeData(node.id, {
                    execution_status: 'failed',
                    execution_error: 'Aucun email destinataire configuré ni trouvé sur le client.',
                })
                setNodeStatus(node.id, 'error')
                logEntries.push({
                    level: 'error',
                    message: `❌ Email "${node.label}" bloqué : aucune adresse email destinataire trouvée.`,
                })
                continue
            }

            const quoteRef = resolveQuoteForNode(node, incoming)
            const factureRef = currentData.facture_id
                ? facturesList.find((f: any) => f.id === currentData.facture_id)
                : facturesList[0]

            const varCtx: TemplateVariableContext = {
                client: chantier?.clients,
                chantier: {
                    name: chantier?.name,
                    address: chantier?.address_line1,
                    status: chantier?.status,
                },
                devis: quoteRef,
                facture: factureRef,
                company,
                suiviUrl,
                nodeLabel: node.label,
            }

            const rawSubject =
                currentData.custom_subject?.trim() ||
                `Suivi chantier {{chantier.name}} — {{node.label}}`
            const rawBody =
                currentData.custom_body?.trim() ||
                `Bonjour {{client.name}},\n\nVotre chantier "{{chantier.name}}" vient de passer à l'étape : {{node.label}}.\n\nCordialement,\n{{company.name}}`

            const resolvedSubject = resolveTemplateString(rawSubject, varCtx)
            const resolvedBody = resolveTemplateString(rawBody, varCtx)
            const html = buildSafeEmailHtml({
                subject: resolvedSubject,
                bodyText: resolvedBody,
                companyName: company?.name || 'Trame',
                chantierName: chantier?.name || 'Chantier',
                suiviUrl,
            })

            const resend = getResendClient()
            if (!resend) {
                patchNodeData(node.id, {
                    last_executed_at: new Date().toISOString(),
                    execution_status: 'simulated',
                    execution_error: null,
                })
                setNodeStatus(node.id, 'done')
                logEntries.push({
                    level: 'info',
                    message: `📧 [Simulation] Email "${resolvedSubject}" préparé pour ${recipient} (RESEND_API_KEY absente).`,
                })
            } else {
                try {
                    const { error: sendError } = await resend.emails.send({
                        from: getFromEmail(),
                        to: [recipient],
                        subject: resolvedSubject,
                        html,
                    })
                    if (sendError) {
                        throw new Error(sendError.message || 'Erreur Resend')
                    }
                    patchNodeData(node.id, {
                        last_executed_at: new Date().toISOString(),
                        execution_status: 'sent',
                        execution_error: null,
                    })
                    setNodeStatus(node.id, 'done')
                    logEntries.push({
                        level: 'info',
                        message: `📧 Email envoyé à ${recipient} — Objet : "${resolvedSubject}".`,
                    })
                } catch (err: any) {
                    patchNodeData(node.id, {
                        execution_status: 'failed',
                        execution_error: err?.message || 'Erreur envoi Resend',
                    })
                    setNodeStatus(node.id, 'error')
                    logEntries.push({
                        level: 'error',
                        message: `❌ Échec envoi email "${node.label}" vers ${recipient} : ${err?.message || 'Erreur inconnue'}`,
                    })
                }
            }
        }

        // H. CALENDAR (.ics RFC 5545 Invitation via Resend)
        else if (actionType === 'calendar') {
            if (currentData.last_executed_at) {
                if (nextStatus.get(node.id) !== 'done') {
                    setNodeStatus(node.id, 'done')
                }
                continue
            }

            const recipient =
                currentData.custom_email?.trim() ||
                chantier?.clients?.email ||
                user.email ||
                null

            const title = currentData.event_title?.trim() || `RDV : ${node.label} — ${chantier?.name || ''}`
            const location = currentData.event_location?.trim() || chantier?.address_line1 || ''
            const description =
                currentData.event_description?.trim() ||
                `Rendez-vous planifié pour le chantier ${chantier?.name || ''}.`

            const icsContent = generateIcsContent({
                uid: `${node.id}-${Date.now()}`,
                title,
                date: currentData.event_date,
                time: currentData.event_time,
                location,
                description,
                organizerName: company?.name || 'Trame',
                organizerEmail: company?.email || user.email || undefined,
            })

            const resend = getResendClient()
            if (!resend || !recipient) {
                patchNodeData(node.id, {
                    last_executed_at: new Date().toISOString(),
                    execution_status: 'simulated',
                    execution_error: null,
                })
                setNodeStatus(node.id, 'done')
                logEntries.push({
                    level: 'info',
                    message: `📅 [Simulation] Invitation .ics "${title}" (${currentData.event_date || 'demain'} ${currentData.event_time || '09:00'}) générée pour ${recipient || 'équipe'}.`,
                })
            } else {
                try {
                    const html = buildSafeEmailHtml({
                        subject: `Invitation : ${title}`,
                        bodyText: `Bonjour,\n\nVous trouverez en pièce jointe l'invitation calendrier (.ics) pour :\n• Événement : ${title}\n• Date : ${currentData.event_date || 'À confirmer'} à ${currentData.event_time || '09:00'}\n${location ? `• Lieu : ${location}\n` : ''}\n${description}`,
                        companyName: company?.name || 'Trame',
                        chantierName: chantier?.name || 'Chantier',
                        suiviUrl,
                    })
                    const { error: sendError } = await resend.emails.send({
                        from: getFromEmail(),
                        to: [recipient],
                        subject: `📅 Invitation : ${title}`,
                        html,
                        attachments: [
                            {
                                filename: 'invitation-chantier.ics',
                                content: Buffer.from(icsContent, 'utf-8'),
                            },
                        ],
                    })
                    if (sendError) throw new Error(sendError.message)

                    patchNodeData(node.id, {
                        last_executed_at: new Date().toISOString(),
                        execution_status: 'sent',
                        execution_error: null,
                    })
                    setNodeStatus(node.id, 'done')
                    logEntries.push({
                        level: 'info',
                        message: `📅 Invitation .ics "${title}" envoyée à ${recipient}.`,
                    })
                } catch (err: any) {
                    patchNodeData(node.id, {
                        execution_status: 'failed',
                        execution_error: err?.message || 'Erreur envoi .ics',
                    })
                    setNodeStatus(node.id, 'error')
                    logEntries.push({
                        level: 'error',
                        message: `❌ Échec envoi invitation .ics "${node.label}" : ${err?.message || 'Erreur inconnue'}`,
                    })
                }
            }
        }

        // I. SLACK / TRELLO WEBHOOKS
        else if (actionType === 'slack' || actionType === 'trello') {
            const webhookUrl = currentData.webhook_url?.trim()
            if (!webhookUrl) {
                // No webhook configured -> manual step
                continue
            }

            if (currentData.last_executed_at) {
                if (nextStatus.get(node.id) !== 'done') {
                    setNodeStatus(node.id, 'done')
                }
                continue
            }

            if (!webhookUrl.startsWith('https://')) {
                patchNodeData(node.id, {
                    execution_status: 'failed',
                    execution_error: 'URL Webhook invalide (HTTPS requis).',
                })
                setNodeStatus(node.id, 'error')
                logEntries.push({
                    level: 'error',
                    message: `❌ Webhook "${node.label}" refusé : seule une URL HTTPS est autorisée.`,
                })
                continue
            }

            const quoteRef = resolveQuoteForNode(node, incoming)
            const text = resolveTemplateString(
                currentData.webhook_message?.trim() ||
                    `[Trame] Chantier {{chantier.name}} — Étape "{{node.label}}" déclenchée.`,
                {
                    client: chantier?.clients,
                    chantier: {
                        name: chantier?.name,
                        address: chantier?.address_line1,
                        status: chantier?.status,
                    },
                    devis: quoteRef,
                    company,
                    suiviUrl,
                    nodeLabel: node.label,
                }
            )

            try {
                const controller = new AbortController()
                const timer = setTimeout(() => controller.abort(), 5000)
                const res = await fetch(webhookUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        text,
                        chantier_id: chantierId,
                        chantier_name: chantier?.name,
                        node_id: node.id,
                        node_label: node.label,
                        action_type: actionType,
                    }),
                    signal: controller.signal,
                })
                clearTimeout(timer)

                if (!res.ok) throw new Error(`HTTP ${res.status}`)

                patchNodeData(node.id, {
                    last_executed_at: new Date().toISOString(),
                    execution_status: 'sent',
                    execution_error: null,
                })
                setNodeStatus(node.id, 'done')
                logEntries.push({
                    level: 'info',
                    message: `🔔 Webhook ${actionType.toUpperCase()} "${node.label}" exécuté avec succès.`,
                })
            } catch (err: any) {
                patchNodeData(node.id, {
                    execution_status: 'failed',
                    execution_error: err?.message || 'Erreur Webhook',
                })
                setNodeStatus(node.id, 'error')
                logEntries.push({
                    level: 'error',
                    message: `❌ Échec Webhook "${node.label}" : ${err?.message || 'Timeout/Erreur réseau'}`,
                })
            }
        }
    }

    // 4. Commit all status & data mutations
    const touchedIds = new Set([...statusChanged, ...dataChanged])
    const updates: { id: string; status: string }[] = []

    for (const id of touchedIds) {
        const payload: Record<string, any> = {}
        if (statusChanged.has(id)) {
            payload.status = nextStatus.get(id)
            updates.push({ id, status: nextStatus.get(id)! })
        }
        if (dataChanged.has(id)) {
            payload.data = nextData.get(id)
        }
        await supabase.from('chantier_nodes').update(payload).eq('id', id)
    }

    // 5. Persist structured logs
    for (const entry of logEntries) {
        await writeLog(supabase, chantierId, entry.level, entry.message)
    }

    if (touchedIds.size > 0) {
        revalidatePath(`/dashboard/chantiers/${chantierId}`)
        revalidatePath(`/dashboard/chantiers/${chantierId}/suivi`)
        revalidatePath('/dashboard/trello')
        revalidatePath('/dashboard')
    }

    return {
        success: true,
        updates,
        logsCount: logEntries.length,
    }
}

/**
 * Confirm Material Order from Notifications or Graph UI
 */
export async function confirmMaterialOrder(nodeId: string, notificationId?: string) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) return { error: 'Non authentifié' }

    const { data: node } = await supabase
        .from('chantier_nodes')
        .select('*')
        .eq('id', nodeId)
        .single()
    if (!node) return { error: 'Étape introuvable' }

    const newData = { ...(node.data || {}), order_confirmed: true }
    await supabase.from('chantier_nodes').update({ data: newData }).eq('id', nodeId)

    if (notificationId) {
        await supabase.from('notifications').update({ status: 'archived' }).eq('id', notificationId)
    }

    await writeLog(
        supabase,
        node.chantier_id,
        'info',
        `📦 Commande matériaux confirmée par ${user.email || 'utilisateur'} pour "${node.label}".`
    )

    await checkWorkflowIntegrity(node.chantier_id)

    revalidatePath('/dashboard/annonces')
    revalidatePath(`/dashboard/chantiers/${node.chantier_id}`)
    revalidatePath(`/dashboard/chantiers/${node.chantier_id}/suivi`)
    return { success: true }
}

/**
 * Intentionally resets execution flags on an automation node so it can re-run.
 */
export async function resetNodeExecution(nodeId: string, chantierId: string) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()
    if (!user) return { error: 'Non authentifié' }

    const { data: node } = await supabase
        .from('chantier_nodes')
        .select('*')
        .eq('id', nodeId)
        .eq('chantier_id', chantierId)
        .single()
    if (!node) return { error: 'Nœud introuvable' }

    const updatedData = {
        ...(node.data || {}),
        last_executed_at: null,
        execution_status: null,
        execution_error: null,
        notification_sent: false,
        delay_started_at: null,
        delay_until: null,
        bypass_delay: false,
    }

    await supabase
        .from('chantier_nodes')
        .update({ status: 'pending', data: updatedData })
        .eq('id', nodeId)

    await writeLog(
        supabase,
        chantierId,
        'info',
        `🔄 Exécution réinitialisée sur "${node.label}" par ${user.email || 'utilisateur'}.`
    )

    await checkWorkflowIntegrity(chantierId)
    return { success: true }
}

/**
 * Enable/disable the Public Client Tracking Portal for a chantier and return its signed URL.
 */
export async function toggleChantierShare(chantierId: string, enabled: boolean, regenerate = false) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()
    if (!user) return { error: 'Non authentifié' }

    const { data: playNode } = await supabase
        .from('chantier_nodes')
        .select('*')
        .eq('chantier_id', chantierId)
        .eq('action_type', 'play')
        .maybeSingle()

    const { data: chantier } = await supabase
        .from('chantiers')
        .select('*')
        .eq('id', chantierId)
        .single()

    if (!chantier) return { error: 'Chantier introuvable' }

    let token: string | null =
        (!regenerate && (chantier.share_token || playNode?.data?.client_share_token)) || null

    if (enabled && (!token || regenerate)) {
        const nonce = crypto.randomBytes(16).toString('hex')
        token = createShareToken(chantierId, nonce)
    }

    // Store on play node data (works immediately without requiring SQL migration)
    if (playNode) {
        const nextPlayData = {
            ...(playNode.data || {}),
            client_share_enabled: enabled,
            client_share_token: token,
        }
        await supabase.from('chantier_nodes').update({ data: nextPlayData }).eq('id', playNode.id)
    }

    // Opportunistically update chantiers.share_enabled / share_token if migration applied
    await supabase
        .from('chantiers')
        .update({ share_enabled: enabled, share_token: token } as any)
        .eq('id', chantierId)

    await writeLog(
        supabase,
        chantierId,
        'info',
        enabled
            ? `🔗 Portail de suivi client ${regenerate ? 'régénéré' : 'activé'} par ${user.email || 'utilisateur'}.`
            : `🔒 Portail de suivi client désactivé par ${user.email || 'utilisateur'}.`
    )

    const baseSiteUrl = getURL().replace(/\/$/, '')
    const url = enabled && token ? `${baseSiteUrl}/suivi/${chantierId}?token=${token}` : null

    revalidatePath(`/dashboard/chantiers/${chantierId}/suivi`)
    return { success: true, enabled, token, url }
}

/**
 * Unified Kanban status toggle: updates node status safely and runs checkWorkflowIntegrity.
 */
export async function updateKanbanNodeStatus(
    nodeId: string,
    chantierId: string,
    newStatus: 'pending' | 'done'
) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Non authentifié' }

    const { error } = await supabase
        .from('chantier_nodes')
        .update({ status: newStatus })
        .eq('id', nodeId)
        .eq('chantier_id', chantierId)

    if (error) {
        return { success: false, error: error.message }
    }

    await writeLog(
        supabase,
        chantierId,
        'info',
        `📋 Tâche mise à jour via Kanban (${newStatus === 'done' ? 'Terminé' : 'À faire'}).`
    )

    const result = await checkWorkflowIntegrity(chantierId)
    revalidatePath('/dashboard/trello')
    return result
}
