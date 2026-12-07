export type ActionType =
    | 'play'
    | 'quote'
    | 'invoice'
    | 'setup'
    | 'site_visit'
    | 'client_choice'
    | 'email'
    | 'calendar'
    | 'material_order'
    | 'cleaning'
    | 'reception_report'
    | 'photo_report'
    | 'slack'
    | 'trello'
    | 'condition'
    | 'delay'
    | 'empty'
    | 'general'

export type WorkflowNodeStatus = 'pending' | 'waiting' | 'done' | 'error' | 'skipped'

export type ConditionField = 'devis_total_ttc' | 'devis_total_ht' | 'stock_ok' | 'facture_payee'
export type ConditionOperator = '>' | '>=' | '<' | '<=' | '==' | '!='

export type WorkflowNodeData = {
    // Document bindings
    devis_id?: string | null
    facture_id?: string | null

    // Email configuration
    custom_email?: string
    custom_subject?: string
    custom_body?: string

    // Calendar (.ics) configuration
    event_title?: string
    event_date?: string
    event_time?: string
    event_location?: string
    event_description?: string

    // Condition (Si / Sinon) configuration & state
    condition_field?: ConditionField
    condition_operator?: ConditionOperator
    condition_value?: number | string | boolean
    condition_result?: boolean | null
    /** Maps targetNodeId -> 'true' | 'false' for outgoing edges of a condition node */
    branches?: Record<string, 'true' | 'false'>

    // Delay / follow-up configuration & state
    delay_days?: number
    delay_hours?: number
    delay_started_at?: string | null
    delay_until?: string | null
    bypass_delay?: boolean

    // Webhook (Slack / Trello)
    webhook_url?: string
    webhook_message?: string

    // Material order / stock state
    notification_sent?: boolean
    order_confirmed?: boolean
    missing_items?: string[]

    // Execution & idempotence metadata
    last_executed_at?: string | null
    execution_status?: 'sent' | 'simulated' | 'failed' | 'completed' | null
    execution_error?: string | null
    branch_skipped?: boolean

    // Client tracking portal settings
    client_visible?: boolean
    client_share_enabled?: boolean
    client_share_token?: string | null

    // General internal notes
    notes?: string

    [key: string]: any
}

export type WorkflowNode = {
    id: string
    chantier_id?: string
    type: string
    action_type: ActionType
    label: string
    status: WorkflowNodeStatus
    position_x: number
    position_y: number
    data?: WorkflowNodeData | null
    created_at?: string
}

export type WorkflowEdge = {
    id: string
    chantier_id?: string
    source: string
    target: string
    source_handle?: string | null
}

export type ActionCategory = 'trigger' | 'documents' | 'logic' | 'field' | 'automation'

export type ActionMeta = {
    id: ActionType
    label: string
    shortLabel: string
    description: string
    category: ActionCategory
    accentHex: string
    badgeClass: string
    iconBgClass: string
    defaultClientVisible: boolean
}

export const ACTION_CATALOG: ActionMeta[] = [
    {
        id: 'play',
        label: 'Lancement',
        shortLabel: 'Départ',
        description: "Point de départ de l'automatisation du chantier",
        category: 'trigger',
        accentHex: '#16a34a',
        badgeClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
        iconBgClass: 'bg-emerald-600',
        defaultClientVisible: true,
    },
    {
        id: 'quote',
        label: 'Création de devis',
        shortLabel: 'Devis',
        description: 'Créer ou lier un devis et suivre sa validation',
        category: 'documents',
        accentHex: '#3b82f6',
        badgeClass: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30',
        iconBgClass: 'bg-blue-600',
        defaultClientVisible: true,
    },
    {
        id: 'invoice',
        label: 'Création de facture',
        shortLabel: 'Facture',
        description: 'Lier une facture (acompte, situation ou solde) et suivre le règlement',
        category: 'documents',
        accentHex: '#22c55e',
        badgeClass: 'bg-green-500/15 text-green-600 dark:text-green-400 border-green-500/30',
        iconBgClass: 'bg-green-600',
        defaultClientVisible: true,
    },
    {
        id: 'condition',
        label: 'Condition (Si / Sinon)',
        shortLabel: 'Condition',
        description: 'Bifurquer le flux selon le montant du devis, le stock ou le paiement',
        category: 'logic',
        accentHex: '#f59e0b',
        badgeClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
        iconBgClass: 'bg-amber-500',
        defaultClientVisible: false,
    },
    {
        id: 'delay',
        label: 'Délai / Relance',
        shortLabel: 'Délai',
        description: 'Attendre un nombre de jours ou heures avant de déclencher la suite',
        category: 'logic',
        accentHex: '#0ea5e9',
        badgeClass: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30',
        iconBgClass: 'bg-sky-500',
        defaultClientVisible: false,
    },
    {
        id: 'empty',
        label: 'Point de passage',
        shortLabel: 'Étape',
        description: 'Jalon simple ou point de jonction sans action automatique',
        category: 'logic',
        accentHex: '#64748b',
        badgeClass: 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/30',
        iconBgClass: 'bg-slate-600',
        defaultClientVisible: false,
    },
    {
        id: 'site_visit',
        label: 'Visite de Chantier',
        shortLabel: 'Visite',
        description: "Point d'étape et relevé sur place",
        category: 'field',
        accentHex: '#84cc16',
        badgeClass: 'bg-lime-500/15 text-lime-700 dark:text-lime-400 border-lime-500/30',
        iconBgClass: 'bg-lime-600',
        defaultClientVisible: true,
    },
    {
        id: 'client_choice',
        label: 'Choix Matériaux',
        shortLabel: 'Matériaux',
        description: 'Validation carrelage, peinture, équipements avec le client',
        category: 'field',
        accentHex: '#db2777',
        badgeClass: 'bg-pink-500/15 text-pink-600 dark:text-pink-400 border-pink-500/30',
        iconBgClass: 'bg-pink-600',
        defaultClientVisible: true,
    },
    {
        id: 'material_order',
        label: 'Commande Matériaux',
        shortLabel: 'Stock & Achats',
        description: 'Vérification automatique du stock et alerte de commande fournisseur',
        category: 'field',
        accentHex: '#6366f1',
        badgeClass: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30',
        iconBgClass: 'bg-indigo-600',
        defaultClientVisible: true,
    },
    {
        id: 'setup',
        label: 'Mise en place chantier',
        shortLabel: 'Installation',
        description: 'Préparation du terrain, approvisionnement et démarrage équipes',
        category: 'field',
        accentHex: '#f97316',
        badgeClass: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30',
        iconBgClass: 'bg-orange-500',
        defaultClientVisible: true,
    },
    {
        id: 'photo_report',
        label: 'Envoi Photos',
        shortLabel: 'Photos',
        description: "Partage des photos d'avancement du chantier",
        category: 'field',
        accentHex: '#f43f5e',
        badgeClass: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
        iconBgClass: 'bg-rose-500',
        defaultClientVisible: true,
    },
    {
        id: 'cleaning',
        label: 'Nettoyage Pro',
        shortLabel: 'Nettoyage',
        description: 'Nettoyage complet et repli de fin de chantier',
        category: 'field',
        accentHex: '#06b6d4',
        badgeClass: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border-cyan-500/30',
        iconBgClass: 'bg-cyan-500',
        defaultClientVisible: true,
    },
    {
        id: 'reception_report',
        label: 'PV de réception',
        shortLabel: 'Réception',
        description: 'Signature du procès-verbal de fin de chantier',
        category: 'field',
        accentHex: '#14b8a6',
        badgeClass: 'bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-500/30',
        iconBgClass: 'bg-teal-600',
        defaultClientVisible: true,
    },
    {
        id: 'email',
        label: 'Email Automatique',
        shortLabel: 'Email',
        description: 'Envoyer un email personnalisé avec variables dynamiques via Resend',
        category: 'automation',
        accentHex: '#a855f7',
        badgeClass: 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30',
        iconBgClass: 'bg-purple-600',
        defaultClientVisible: false,
    },
    {
        id: 'calendar',
        label: 'Invitation Calendrier (.ics)',
        shortLabel: 'Agenda',
        description: 'Envoyer une invitation agenda .ics (Google Calendar / Outlook)',
        category: 'automation',
        accentHex: '#eab308',
        badgeClass: 'bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 border-yellow-500/30',
        iconBgClass: 'bg-yellow-500',
        defaultClientVisible: false,
    },
    {
        id: 'slack',
        label: 'Notification Slack / Webhook',
        shortLabel: 'Slack',
        description: 'Envoyer une alerte vers un webhook Slack, Teams ou Make',
        category: 'automation',
        accentHex: '#ec4899',
        badgeClass: 'bg-pink-500/15 text-pink-600 dark:text-pink-400 border-pink-500/30',
        iconBgClass: 'bg-pink-500',
        defaultClientVisible: false,
    },
    {
        id: 'trello',
        label: 'Webhook Trello / Tâche',
        shortLabel: 'Trello',
        description: 'Notifier un tableau externe ou créer une carte via webhook',
        category: 'automation',
        accentHex: '#0284c7',
        badgeClass: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30',
        iconBgClass: 'bg-sky-600',
        defaultClientVisible: false,
    },
]

export const ACTION_META_MAP: Record<string, ActionMeta> = Object.fromEntries(
    ACTION_CATALOG.map((item) => [item.id, item])
)

export function getActionMeta(actionType?: string): ActionMeta {
    if (actionType && ACTION_META_MAP[actionType]) {
        return ACTION_META_MAP[actionType]
    }
    return ACTION_META_MAP['empty']
}

/**
 * Strips chantier-specific IDs and runtime execution flags before saving a template.
 */
export function sanitizeNodeDataForTemplate(data?: WorkflowNodeData | null): WorkflowNodeData {
    if (!data || typeof data !== 'object') return {}

    const cleaned: WorkflowNodeData = {}

    // Keep reusable configuration fields only
    if (data.custom_subject) cleaned.custom_subject = data.custom_subject
    if (data.custom_body) cleaned.custom_body = data.custom_body
    if (data.event_title) cleaned.event_title = data.event_title
    if (data.event_description) cleaned.event_description = data.event_description
    if (data.condition_field) cleaned.condition_field = data.condition_field
    if (data.condition_operator) cleaned.condition_operator = data.condition_operator
    if (data.condition_value !== undefined) cleaned.condition_value = data.condition_value
    if (data.branches) cleaned.branches = { ...data.branches }
    if (data.delay_days !== undefined) cleaned.delay_days = data.delay_days
    if (data.delay_hours !== undefined) cleaned.delay_hours = data.delay_hours
    if (data.webhook_message) cleaned.webhook_message = data.webhook_message
    if (data.notes) cleaned.notes = data.notes
    if (typeof data.client_visible === 'boolean') cleaned.client_visible = data.client_visible

    // Explicitly omitted: devis_id, facture_id, custom_email, webhook_url,
    // notification_sent, order_confirmed, missing_items, last_executed_at,
    // execution_status, execution_error, condition_result, delay_started_at,
    // delay_until, bypass_delay, branch_skipped, client_share_token, client_share_enabled

    return cleaned
}
