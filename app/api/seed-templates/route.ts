import { createClient } from '@/utils/supabase/server'
import { getCurrentUserRoleAction } from '@/app/actions/users'
import { NextResponse } from 'next/server'

const BUILTIN_TEMPLATES = [
    {
        name: '🛠️ Dépannage Express',
        description: 'Processus rapide pour petites interventions (Plomberie, Électricité, Serrurerie)',
        is_public: true,
        nodes: [
            { id: '1', type: 'step', action_type: 'play', label: 'Lancement', position_x: 60, position_y: 180, data: { client_visible: true } },
            { id: '2', type: 'step', action_type: 'quote', label: 'Devis Rapide', position_x: 380, position_y: 180, data: { client_visible: true } },
            { id: '3', type: 'step', action_type: 'setup', label: 'Intervention', position_x: 700, position_y: 180, data: { client_visible: true } },
            { id: '4', type: 'step', action_type: 'invoice', label: 'Facturation', position_x: 1020, position_y: 180, data: { client_visible: true } },
        ],
        edges: [
            { source: '1', target: '2' },
            { source: '2', target: '3' },
            { source: '3', target: '4' },
        ],
    },
    {
        name: '🏠 Rénovation Standard',
        description: 'Workflow complet : Visite, Devis, Commande Matériaux, Travaux et Réception',
        is_public: true,
        nodes: [
            { id: '1', type: 'step', action_type: 'play', label: 'Lancement', position_x: 60, position_y: 220, data: { client_visible: true } },
            { id: '2', type: 'step', action_type: 'site_visit', label: 'Visite Technique', position_x: 360, position_y: 220, data: { client_visible: true } },
            { id: '3', type: 'step', action_type: 'quote', label: 'Devis Détaillé', position_x: 660, position_y: 220, data: { client_visible: true } },
            { id: '4', type: 'step', action_type: 'invoice', label: 'Facture Acompte', position_x: 960, position_y: 100, data: { client_visible: true } },
            { id: '5', type: 'step', action_type: 'material_order', label: 'Commande Matériaux', position_x: 960, position_y: 340, data: { client_visible: true } },
            { id: '6', type: 'step', action_type: 'setup', label: 'Installation & Travaux', position_x: 1280, position_y: 220, data: { client_visible: true } },
            { id: '7', type: 'step', action_type: 'cleaning', label: 'Nettoyage Fin', position_x: 1580, position_y: 220, data: { client_visible: true } },
            { id: '8', type: 'step', action_type: 'reception_report', label: 'PV Réception', position_x: 1880, position_y: 220, data: { client_visible: true } },
            { id: '9', type: 'step', action_type: 'invoice', label: 'Facture Solde', position_x: 2180, position_y: 220, data: { client_visible: true } },
        ],
        edges: [
            { source: '1', target: '2' },
            { source: '2', target: '3' },
            { source: '3', target: '4' },
            { source: '3', target: '5' },
            { source: '4', target: '6' },
            { source: '5', target: '6' },
            { source: '6', target: '7' },
            { source: '7', target: '8' },
            { source: '8', target: '9' },
        ],
    },
    {
        name: '⚡ Rénovation Intelligente (Condition + Relance)',
        description: 'Modèle avancé V2 : bifurcation Si Devis > 5 000 € (Acompte 30%), vérif stock, email auto et délai de relance.',
        is_public: true,
        nodes: [
            { id: '1', type: 'step', action_type: 'play', label: 'Lancement', position_x: 60, position_y: 240, data: { client_visible: true } },
            { id: '2', type: 'step', action_type: 'quote', label: 'Devis Client', position_x: 360, position_y: 240, data: { client_visible: true } },
            {
                id: '3',
                type: 'step',
                action_type: 'condition',
                label: 'Devis > 5 000 € ?',
                position_x: 680,
                position_y: 240,
                data: {
                    condition_field: 'devis_total_ttc',
                    condition_operator: '>',
                    condition_value: 5000,
                    branches: { '4': 'true', '5': 'false' },
                    client_visible: false,
                },
            },
            { id: '4', type: 'step', action_type: 'invoice', label: 'Facture Acompte 30%', position_x: 1020, position_y: 110, data: { client_visible: true } },
            { id: '5', type: 'step', action_type: 'material_order', label: 'Commande Matériaux', position_x: 1020, position_y: 360, data: { client_visible: true } },
            {
                id: '6',
                type: 'step',
                action_type: 'email',
                label: 'Email Démarrage Client',
                position_x: 1360,
                position_y: 240,
                data: {
                    custom_subject: 'Démarrage de votre chantier {{chantier.name}}',
                    custom_body: 'Bonjour {{client.name}},\n\nTout est prêt pour le démarrage de votre chantier {{chantier.name}} ({{devis.reference}}).\nSuivez chaque étape en direct grâce au bouton ci-dessous.\n\nBien cordialement,\n{{company.name}}',
                    client_visible: false,
                },
            },
            { id: '7', type: 'step', action_type: 'setup', label: 'Travaux & Pose', position_x: 1680, position_y: 240, data: { client_visible: true } },
            { id: '8', type: 'step', action_type: 'reception_report', label: 'PV de Réception', position_x: 2000, position_y: 240, data: { client_visible: true } },
            {
                id: '9',
                type: 'step',
                action_type: 'delay',
                label: 'Délai Satisfaction (3j)',
                position_x: 2320,
                position_y: 240,
                data: { delay_days: 3, delay_hours: 0, client_visible: false },
            },
            {
                id: '10',
                type: 'step',
                action_type: 'email',
                label: 'Email Avis Client',
                position_x: 2640,
                position_y: 240,
                data: {
                    custom_subject: 'Votre avis sur {{chantier.name}}',
                    custom_body: 'Bonjour {{client.name}},\n\nMerci pour votre confiance pour le chantier {{chantier.name}} ! N\'hésitez pas à nous faire part de votre retour.\n\nL\'équipe {{company.name}}',
                    client_visible: false,
                },
            },
        ],
        edges: [
            { source: '1', target: '2' },
            { source: '2', target: '3' },
            { source: '3', target: '4', source_handle: 'true' },
            { source: '3', target: '5', source_handle: 'false' },
            { source: '4', target: '6' },
            { source: '5', target: '6' },
            { source: '6', target: '7' },
            { source: '7', target: '8' },
            { source: '8', target: '9' },
            { source: '9', target: '10' },
        ],
    },
]

export async function POST() {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user?.email) {
        return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
    }
    const roleInfo = await getCurrentUserRoleAction(user.email)
    if (!roleInfo.isAdmin) {
        return NextResponse.json({ error: 'Accès réservé aux administrateurs' }, { status: 403 })
    }
    if (false) {
        return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
    }

    const { data: existing } = await supabase
        .from('chantier_templates')
        .select('name')
        .eq('is_public', true)

    const existingNames = new Set((existing || []).map((t: any) => t.name))
    const toInsert = BUILTIN_TEMPLATES.filter((t) => !existingNames.has(t.name))

    if (toInsert.length === 0) {
        return NextResponse.json({
            success: true,
            inserted: 0,
            message: 'Les modèles standards sont déjà présents.',
        })
    }

    const { error } = await supabase.from('chantier_templates').insert(toInsert)
    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({
        success: true,
        inserted: toInsert.length,
        message: `${toInsert.length} modèle(s) ajouté(s) avec succès.`,
    })
}

export async function GET() {
    return NextResponse.json(
        { error: 'Utilisez POST pour initialiser les modèles (authentification requise).' },
        { status: 405 }
    )
}
