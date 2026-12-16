import { createClient, getCachedUser } from '@/utils/supabase/server'
import { notFound, redirect } from 'next/navigation'
import FactureEditor from '@/components/factures/FactureEditor'
import { hydrateCompanySettings } from '@/lib/companySettingsMetadata'
import { extractFacturePayments } from '@/lib/facturePayments'
import {
    extractSourceDevisRefFromFactureRef,
    mergeDevisPhotosIntoFactureItems,
} from '@/lib/facturePhotoSync'
import { getCurrentUserRoleAction } from '@/app/actions/users'
import { getRolePermissions } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

export default async function EditFacturePage({
    params,
}: {
    params: Promise<{ id: string }>
}) {
    const user = await getCachedUser()
    if (!user?.email) redirect('/')
    const roleInfo = await getCurrentUserRoleAction(user.email)
    if (!getRolePermissions(roleInfo.role).canAccessFactures) {
        redirect('/dashboard')
    }

    const { id } = await params
    const supabase = await createClient()

    // 1. Récupérer la Facture + Client (avec email) + Chantier
    const { data: facture, error } = await supabase
        .from('factures')
        .select(`
            *,
            chantiers (
                id,
                name,
                clients ( id, name, email, billing_email, address_line1, city, zip_code )
            )
        `)
        .eq('id', id)
        .single()

    if (error || !facture) return notFound()

    // 2. Récupérer les lignes et les paramètres entreprise en parallèle
    const [itemsRes, companyRes] = await Promise.all([
        supabase
            .from('factures_items')
            .select('*')
            .eq('facture_id', id)
            .order('created_at', { ascending: true }),
        supabase.from('company_settings').select('*').maybeSingle(),
    ])

    const items = itemsRes.data || []
    let enrichedItems = items

    // 2.5 Enrichissement avec les composants d'ouvrages (lecture seule)
    if (items.length > 0) {
        const parentIds = items.map((i: any) => i.article_id).filter(Boolean)
        if (parentIds.length > 0) {
            try {
                const { data: liaisons } = await supabase
                    .from('article_composants')
                    .select('parent_article_id, child_article_id, quantity')
                    .in('parent_article_id', parentIds)

                if (liaisons && liaisons.length > 0) {
                    const childIds = liaisons.map((l: any) => l.child_article_id)
                    const { data: childArticles } = await supabase
                        .from('articles')
                        .select('id, name, unit')
                        .in('id', childIds)

                    enrichedItems = items.map((item: any) => {
                        const itemLiaisons = liaisons.filter(
                            (l: any) => l.parent_article_id === item.article_id
                        )
                        if (itemLiaisons.length > 0) {
                            const components = itemLiaisons.map((l: any) => {
                                const child = childArticles?.find(
                                    (c: any) => c.id === l.child_article_id
                                )
                                return {
                                    name: child?.name || 'Composant',
                                    quantity: l.quantity,
                                    unit: child?.unit || 'u',
                                }
                            })
                            return { ...item, components }
                        }
                        return item
                    })
                }
            } catch {
                // ignore
            }
        }
    }

    // 2.6 Synchronisation automatique des photos depuis le devis source
    // (fonctionne immédiatement même sur les factures déjà générées ou sans migration SQL)
    let sourceDevisId: string | null = facture.devis_id || null
    let sourceDevisItems: any[] = []
    try {
        if (!sourceDevisId) {
            const guessedRef = extractSourceDevisRefFromFactureRef(facture.reference)
            if (guessedRef) {
                const { data: matchedDevis } = await supabase
                    .from('devis')
                    .select('id')
                    .eq('reference', guessedRef)
                    .maybeSingle()
                if (matchedDevis?.id) sourceDevisId = matchedDevis.id
            }
        }
        if (!sourceDevisId && facture.chantier_id) {
            const { data: latestChantierDevis } = await supabase
                .from('devis')
                .select('id')
                .eq('chantier_id', facture.chantier_id)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle()
            if (latestChantierDevis?.id) sourceDevisId = latestChantierDevis.id
        }
        if (sourceDevisId) {
            const { data: dItems } = await supabase
                .from('devis_items')
                .select('*')
                .eq('devis_id', sourceDevisId)
                .order('position', { ascending: true })
            if (dItems) sourceDevisItems = dItems
        }
    } catch {
        // non bloquant
    }

    enrichedItems = mergeDevisPhotosIntoFactureItems(enrichedItems, sourceDevisItems)

    const client = facture.chantiers?.clients
    const initialCompanySettings = companyRes.data
        ? hydrateCompanySettings(companyRes.data)
        : null
    const initialPayments = extractFacturePayments(facture)

    return (
        <div className="h-full flex flex-col overflow-hidden animate-in fade-in duration-200">
            <FactureEditor
                initialItems={enrichedItems}
                factureId={facture.id}
                devisId={sourceDevisId}
                chantierId={facture.chantiers?.id || null}
                initialReference={facture.reference}
                initialStatus={facture.status}
                initialDateEcheance={facture.date_echeance}
                initialType={facture.type || 'standard'}
                initialSituationIndex={facture.situation_index}
                initialPayments={initialPayments}
                chantierName={facture.chantiers?.name}
                client={client}
                dateEmission={facture.date_emission}
                initialCompanySettings={initialCompanySettings}
            />
        </div>
    )
}
