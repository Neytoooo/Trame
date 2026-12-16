'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { getCurrentCompanyId } from '@/lib/company'
import { getCurrentUserRoleAction } from '@/app/actions/users'
import { getRolePermissions } from '@/lib/permissions'
import {
    hydrateCompanySettings,
    mergeCompanyLegalIntoFooter,
    type CompanyLegalFields,
} from '@/lib/companySettingsMetadata'

export async function getCompanySettings() {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()
    if (!user) return null

    const companyId = await getCurrentCompanyId(supabase)

    // Tenter de récupérer les paramètres de l'entreprise si company_id est disponible
    if (companyId) {
        try {
            const { data: byCompany } = await supabase
                .from('company_settings')
                .select('*')
                .eq('company_id', companyId)
                .maybeSingle()
            if (byCompany) return hydrateCompanySettings(byCompany)
        } catch {
            // Ignorer si la colonne company_id n'existe pas encore
        }
    }

    const { data } = await supabase
        .from('company_settings')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle()

    return hydrateCompanySettings(data)
}

export async function saveCompanySettings(formData: FormData) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()
    if (!user) return { error: 'Non connecté' }

    const roleInfo = await getCurrentUserRoleAction(user.email)
    if (!getRolePermissions(roleInfo.role).canManageSettings) {
        return {
            error: "Accès refusé : seuls les administrateurs peuvent modifier les paramètres de l'entreprise.",
        }
    }

    // Logo Upload Logic
    const logoFile = formData.get('logo') as File
    let logoUrl: string | null = null
    const removeLogo = formData.get('remove_logo') === 'true'

    if (logoFile && logoFile.size > 0 && logoFile.name !== 'undefined') {
        const fileExt = logoFile.name.split('.').pop()
        const fileName = `logo-${user.id}-${Date.now()}.${fileExt}`
        const { error: uploadError } = await supabase.storage
            .from('company-assets')
            .upload(fileName, logoFile, {
                upsert: true,
            })

        if (uploadError) {
            console.error('Erreur upload logo:', uploadError)
        } else {
            const {
                data: { publicUrl },
            } = supabase.storage.from('company-assets').getPublicUrl(fileName)
            logoUrl = publicUrl
        }
    }

    const companyId = await getCurrentCompanyId(supabase)

    const legalFields: CompanyLegalFields = {
        tva_number: ((formData.get('tva_number') as string) || '').trim(),
        iban: ((formData.get('iban') as string) || '').trim(),
        bic: ((formData.get('bic') as string) || '').trim(),
        assurance_decennale: (
            (formData.get('assurance_decennale') as string) || ''
        ).trim(),
        zone_geographique_assurance: (
            (formData.get('zone_geographique_assurance') as string) || ''
        ).trim(),
        legal_form: ((formData.get('legal_form') as string) || '').trim(),
    }

    const cleanFooterText = ((formData.get('footer_text') as string) || '').trim()

    const fullData: Record<string, any> = {
        name: ((formData.get('name') as string) || '').trim(),
        address: ((formData.get('address') as string) || '').trim(),
        siret: ((formData.get('siret') as string) || '').trim(),
        email: ((formData.get('email') as string) || '').trim(),
        phone: ((formData.get('phone') as string) || '').trim(),
        footer_text: cleanFooterText,
        ...legalFields,
        user_id: user.id,
    }

    if (companyId) {
        fullData.company_id = companyId
    }

    if (logoUrl) {
        fullData.logo_url = logoUrl
    } else if (removeLogo) {
        fullData.logo_url = null
    }

    // 1. Tentative avec les colonnes dédiées (migration SQL appliquée)
    let { error } = await supabase
        .from('company_settings')
        .upsert(fullData, { onConflict: 'user_id' })

    // 2. Fallback gracieux si certaines colonnes (company_id ou champs légaux) ne sont pas encore migrées
    if (error && (error.code === 'PGRST204' || error.code === '42703')) {
        const baseFallback: Record<string, any> = {
            name: fullData.name,
            address: fullData.address,
            siret: fullData.siret,
            email: fullData.email,
            phone: fullData.phone,
            footer_text: mergeCompanyLegalIntoFooter(cleanFooterText, legalFields),
            user_id: user.id,
        }
        if (logoUrl) baseFallback.logo_url = logoUrl
        else if (removeLogo) baseFallback.logo_url = null

        // Essayer d'abord en conservant company_id si présent
        if (companyId && !error.message?.includes('company_id')) {
            baseFallback.company_id = companyId
        }

        let retry = await supabase
            .from('company_settings')
            .upsert(baseFallback, { onConflict: 'user_id' })

        if (
            retry.error &&
            (retry.error.code === 'PGRST204' ||
                retry.error.message?.includes('company_id'))
        ) {
            const { company_id, ...withoutCompanyId } = baseFallback
            retry = await supabase
                .from('company_settings')
                .upsert(withoutCompanyId, { onConflict: 'user_id' })
        }

        error = retry.error
    }

    if (error) {
        console.error('Erreur save settings:', error)
        return { error: 'Erreur lors de la sauvegarde' }
    }

    // Synchronisation avec la table companies (si existante)
    if (companyId) {
        try {
            await supabase
                .from('companies')
                .update({
                    name: fullData.name,
                    siret: fullData.siret,
                    address: fullData.address,
                    email: fullData.email,
                    phone: fullData.phone,
                    ...(logoUrl
                        ? { logo_url: logoUrl }
                        : removeLogo
                        ? { logo_url: null }
                        : {}),
                })
                .eq('id', companyId)
        } catch {
            // Silencieux si la table companies n'existe pas encore
        }
    }

    revalidatePath('/dashboard/settings')
    revalidatePath('/dashboard/devis')
    revalidatePath('/dashboard/factures')
    return { success: true }
}
