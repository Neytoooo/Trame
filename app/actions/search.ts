'use server'

import { createClient } from '@/utils/supabase/server'
import { getCurrentCompanyId } from '@/lib/company'
import { BTP_PRESTATIONS_CATALOG } from '@/lib/btpCatalog'
import { getMobileDevis } from '@/lib/mobileDevisStore'
import { matchesMultiWordQuery } from '@/lib/searchUtils'

export interface GlobalSearchResultItem {
    id: string
    type: 'devis' | 'facture' | 'article' | 'chantier' | 'client'
    title: string
    subtitle: string
    meta?: string
    status?: string
    href: string
}

export interface GlobalSearchResponse {
    devis: GlobalSearchResultItem[]
    factures: GlobalSearchResultItem[]
    articles: GlobalSearchResultItem[]
    chantiers: GlobalSearchResultItem[]
    clients: GlobalSearchResultItem[]
}

export async function globalSearchAction(rawQuery: string): Promise<GlobalSearchResponse> {
    const query = rawQuery.trim()
    if (query.length < 2) {
        return { devis: [], factures: [], articles: [], chantiers: [], clients: [] }
    }

    const supabase = await createClient()
    const currentCompanyId = await getCurrentCompanyId(supabase)
    const isUuidCompany = Boolean(currentCompanyId && currentCompanyId.length === 36)
    const scope = (q: any) => (isUuidCompany ? q.eq('company_id', currentCompanyId) : q)

    const [devisRes, facturesRes, articlesRes, chantiersRes, clientsRes] = await Promise.all([
        scope(
            supabase
                .from('devis')
                .select('id, reference, name, status, total_ht, notes, chantiers(id, name, clients(id, name))')
                .order('created_at', { ascending: false })
                .limit(200)
        ),
        scope(
            supabase
                .from('factures')
                .select('id, reference, type, status, total_ttc, deleted_at, chantiers(id, name, clients(id, name))')
                .is('deleted_at', null)
                .order('date_emission', { ascending: false })
                .limit(200)
        ),
        scope(
            supabase
                .from('articles')
                .select('id, name, reference, category, unit, price_ht, supplier')
                .order('created_at', { ascending: false })
                .limit(300)
        ),
        scope(
            supabase
                .from('chantiers')
                .select('id, name, status, address_line1, clients(id, name)')
                .order('created_at', { ascending: false })
                .limit(150)
        ),
        scope(
            supabase
                .from('clients')
                .select('id, name, email, city, phone_mobile, phone_fixe')
                .order('name', { ascending: true })
                .limit(150)
        ),
    ])

    // Merge DB + mobile devis (scopé à l'entreprise)
    const dbDevis = devisRes.data || []
    const mobileDevis = getMobileDevis(currentCompanyId)
    const seenIds = new Set(dbDevis.map((d: any) => d.id))
    const seenRefs = new Set(dbDevis.map((d: any) => d.reference))
    const allDevis = [
        ...dbDevis,
        ...mobileDevis.filter((m: any) => !seenIds.has(m.id) && !seenRefs.has(m.reference)),
    ]

    const matchedDevis: GlobalSearchResultItem[] = allDevis
        .filter((d: any) =>
            matchesMultiWordQuery(
                [
                    d.reference,
                    d.name,
                    d.status,
                    d.notes,
                    d.chantiers?.name,
                    d.chantiers?.clients?.name,
                    d.total_ht ? (Number(d.total_ht) * 1.2).toFixed(2) : '',
                ],
                query
            )
        )
        .slice(0, 6)
        .map((d: any) => {
            const ttc = d.total_ttc
                ? Number(d.total_ttc)
                : d.total_ht
                  ? Number(d.total_ht) * 1.2
                  : 0
            return {
                id: d.id,
                type: 'devis',
                title: d.name || d.reference || 'Devis sans titre',
                subtitle: [d.reference, d.chantiers?.clients?.name, d.chantiers?.name]
                    .filter(Boolean)
                    .join(' · '),
                meta: `${ttc.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € TTC`,
                status: d.status || 'brouillon',
                href: `/dashboard/devis/${d.id}/edit`,
            }
        })

    const matchedFactures: GlobalSearchResultItem[] = (facturesRes.data || [])
        .filter((f: any) =>
            matchesMultiWordQuery(
                [
                    f.reference,
                    f.type,
                    f.status,
                    f.chantiers?.name,
                    f.chantiers?.clients?.name,
                    f.total_ttc ? Number(f.total_ttc).toFixed(2) : '',
                ],
                query
            )
        )
        .slice(0, 6)
        .map((f: any) => ({
            id: f.id,
            type: 'facture',
            title: f.reference || 'Facture sans réf.',
            subtitle: [
                f.type && f.type !== 'standard' ? f.type : null,
                f.chantiers?.clients?.name,
                f.chantiers?.name,
            ]
                .filter(Boolean)
                .join(' · '),
            meta: f.total_ttc
                ? `${Number(f.total_ttc).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € TTC`
                : undefined,
            status: f.status || 'en_attente',
            href: `/dashboard/factures/${f.id}/edit`,
        }))

    // Merge DB articles + BTP catalog fallback
    const dbArticles = articlesRes.data || []
    const existingRefs = new Set(
        dbArticles.map((a: any) => a.reference?.trim().toLowerCase()).filter(Boolean)
    )
    const existingNames = new Set(
        dbArticles.map((a: any) => a.name?.trim().toLowerCase()).filter(Boolean)
    )
    const catalogExtras = BTP_PRESTATIONS_CATALOG.filter((a) => {
        const ref = (a.reference || '').trim().toLowerCase()
        const n1 = a.name.trim().toLowerCase()
        const n2 = `${a.name}\n${a.complement}`.trim().toLowerCase()
        return !existingNames.has(n1) && !existingNames.has(n2) && (!ref || !existingRefs.has(ref))
    }).map((a, idx) => ({
        id: `btp_demo_${idx}`,
        name: `${a.name}\n${a.complement}`,
        reference: a.reference,
        category: a.category,
        unit: a.unit,
        price_ht: a.price_ht,
        supplier: `${a.metier} - ${a.famille}`,
    }))

    const allArticles = [...dbArticles, ...catalogExtras]
    const matchedArticles: GlobalSearchResultItem[] = allArticles
        .filter((a: any) =>
            matchesMultiWordQuery(
                [a.name, a.reference, a.supplier, a.category, a.unit, a.price_ht],
                query
            )
        )
        .slice(0, 6)
        .map((a: any) => {
            const firstLine = (a.name || 'Sans nom').split('\n')[0]
            return {
                id: a.id,
                type: 'article',
                title: firstLine,
                subtitle: [a.reference, a.supplier || a.category].filter(Boolean).join(' · '),
                meta: `${Number(a.price_ht || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € HT / ${a.unit || 'u'}`,
                href: `/dashboard/articles?q=${encodeURIComponent(a.reference || firstLine)}`,
            }
        })

    const matchedChantiers: GlobalSearchResultItem[] = (chantiersRes.data || [])
        .filter((c: any) =>
            matchesMultiWordQuery([c.name, c.address_line1, c.status, c.clients?.name], query)
        )
        .slice(0, 4)
        .map((c: any) => ({
            id: c.id,
            type: 'chantier',
            title: c.name || 'Chantier',
            subtitle: [c.clients?.name, c.address_line1].filter(Boolean).join(' · '),
            status: c.status,
            href: `/dashboard/chantiers/${c.id}`,
        }))

    const matchedClients: GlobalSearchResultItem[] = (clientsRes.data || [])
        .filter((cl: any) =>
            matchesMultiWordQuery([cl.name, cl.email, cl.city, cl.phone_mobile, cl.phone_fixe], query)
        )
        .slice(0, 4)
        .map((cl: any) => ({
            id: cl.id,
            type: 'client',
            title: cl.name || 'Client',
            subtitle: [cl.city, cl.email].filter(Boolean).join(' · '),
            href: `/dashboard/clients`,
        }))

    return {
        devis: matchedDevis,
        factures: matchedFactures,
        articles: matchedArticles,
        chantiers: matchedChantiers,
        clients: matchedClients,
    }
}
