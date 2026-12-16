-- ============================================================================
-- Creation de 4 devis de test pour les automatisations dans Suivi Chantier
-- Cible par defaut : "Résidence Les Jasmins" (ou le chantier le plus recent).
-- Copier-coller dans Supabase SQL Editor -> Run.
-- ============================================================================

DO $$
DECLARE
    v_chantier_id UUID;
    v_company_id UUID;
    v_created_by UUID;
    v_suffix TEXT := to_char(NOW(), 'HH24MI');
    v_year TEXT := to_char(NOW(), 'YYYY');
    v_devis_id UUID;
BEGIN
    -- 1. Cibler "Résidence Les Jasmins" en priorite, sinon le chantier le plus recent
    SELECT id, company_id, created_by
    INTO v_chantier_id, v_company_id, v_created_by
    FROM public.chantiers
    WHERE name ILIKE '%Jasmins%'
    ORDER BY created_at DESC
    LIMIT 1;

    IF v_chantier_id IS NULL THEN
        SELECT id, company_id, created_by
        INTO v_chantier_id, v_company_id, v_created_by
        FROM public.chantiers
        ORDER BY created_at DESC
        LIMIT 1;
    END IF;

    IF v_chantier_id IS NULL THEN
        RAISE EXCEPTION 'Aucun chantier trouve dans public.chantiers.';
    END IF;

    -- 2. Devis 1 : Petit montant (< 5 000 EUR TTC) - en_attente (test signature + branche NON)
    INSERT INTO public.devis (chantier_id, company_id, created_by, reference, name, status, total_ht, notes)
    VALUES (
        v_chantier_id, v_company_id, v_created_by,
        'DEV-' || v_year || '-PETIT-' || v_suffix,
        'Test Auto — Petit montant (< 5 000 €)',
        'en_attente',
        2400.00,
        'Devis de test automatisation (< 5 000 € TTC). A signer pour tester la branche NON.'
    )
    RETURNING id INTO v_devis_id;

    INSERT INTO public.devis_items (devis_id, item_type, description, quantity, unit, unit_price, cost_price, tva, position, details)
    VALUES
        (v_devis_id, 'section', '1. Préparation & Travaux légers', 1, '', 0, 0, 20, 0, '{}'::jsonb),
        (v_devis_id, 'item', 'Protection de chantier et bâchage complet', 1, 'forfait', 600, 250, 20, 1, '{}'::jsonb),
        (v_devis_id, 'item', 'Reprise d''enduit localisée et peinture façade (2 couches)', 30, 'm²', 60, 28, 20, 2, '{}'::jsonb);

    -- 3. Devis 2 : Gros montant (> 5 000 EUR TTC) - en_attente (test signature + branche OUI)
    INSERT INTO public.devis (chantier_id, company_id, created_by, reference, name, status, total_ht, notes)
    VALUES (
        v_chantier_id, v_company_id, v_created_by,
        'DEV-' || v_year || '-GROS-' || v_suffix,
        'Test Auto — Gros montant (> 5 000 €)',
        'en_attente',
        8500.00,
        'Devis de test automatisation (> 5 000 € TTC). A signer pour tester la branche OUI.'
    )
    RETURNING id INTO v_devis_id;

    INSERT INTO public.devis_items (devis_id, item_type, description, quantity, unit, unit_price, cost_price, tva, position, details)
    VALUES
        (v_devis_id, 'section', '1. Installation & Ravalement complet', 1, '', 0, 0, 20, 0, '{}'::jsonb),
        (v_devis_id, 'item', 'Montage, location et démontage d''échafaudage sécurisé', 1, 'forfait', 2500, 1200, 20, 1, '{}'::jsonb),
        (v_devis_id, 'item', 'Ravalement complet façade avec revêtement imperméable I3', 100, 'm²', 60, 30, 20, 2, '{}'::jsonb);

    -- 4. Devis 3 : Deja signe (> 5 000 EUR TTC) - signe (declenchement immediat en cascade)
    INSERT INTO public.devis (chantier_id, company_id, created_by, reference, name, status, total_ht, notes)
    VALUES (
        v_chantier_id, v_company_id, v_created_by,
        'DEV-' || v_year || '-SIGNE-' || v_suffix,
        'Test Auto — Déjà signé (> 5 000 €)',
        'signe',
        12000.00,
        'Devis de test déjà signé (14 400 € TTC). Déclenche immédiatement la cascade dès sa liaison.'
    )
    RETURNING id INTO v_devis_id;

    INSERT INTO public.devis_items (devis_id, item_type, description, quantity, unit, unit_price, cost_price, tva, position, details)
    VALUES
        (v_devis_id, 'section', '1. Rénovation façade & zinguerie', 1, '', 0, 0, 20, 0, '{}'::jsonb),
        (v_devis_id, 'item', 'Traitement fissures, sous-couche et finition minérale', 150, 'm²', 60, 32, 20, 1, '{}'::jsonb),
        (v_devis_id, 'item', 'Fourniture et pose couvertines aluminium sur acrotères', 50, 'ml', 60, 28, 20, 2, '{}'::jsonb);

    -- 5. Devis 4 : Brouillon - brouillon (verifie que le workflow reste en attente)
    INSERT INTO public.devis (chantier_id, company_id, created_by, reference, name, status, total_ht, notes)
    VALUES (
        v_chantier_id, v_company_id, v_created_by,
        'DEV-' || v_year || '-BROUILLON-' || v_suffix,
        'Test Auto — Brouillon (en préparation)',
        'brouillon',
        3500.00,
        'Devis de test en brouillon. Permet de vérifier que le workflow reste en attente.'
    )
    RETURNING id INTO v_devis_id;

    INSERT INTO public.devis_items (devis_id, item_type, description, quantity, unit, unit_price, cost_price, tva, position, details)
    VALUES
        (v_devis_id, 'section', '1. Lot peinture intérieure', 1, '', 0, 0, 20, 0, '{}'::jsonb),
        (v_devis_id, 'item', 'Préparation supports et mise en peinture acrylique mate', 100, 'm²', 35, 16, 20, 1, '{}'::jsonb);
END;
$$;
