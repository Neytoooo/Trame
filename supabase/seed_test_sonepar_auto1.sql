-- ============================================================================
-- Schema de test Automatisation Signature Devis : Chantier Sonepar + Devis auto1
-- Copier-coller entier (Ctrl+A -> Run) dans Supabase SQL Editor.
-- ============================================================================

DO $$
DECLARE
    v_chantier_id UUID;
    v_devis_id UUID;
    v_devis_ref TEXT;
    n_play UUID := gen_random_uuid();
    n_quote UUID := gen_random_uuid();
    n_cond UUID := gen_random_uuid();
    n_inv UUID := gen_random_uuid();
    n_mat UUID := gen_random_uuid();
    n_mail UUID := gen_random_uuid();
    n_setup UUID := gen_random_uuid();
BEGIN
    -- 1. Trouver le chantier Sonepar (par nom du chantier ou par nom du client)
    SELECT c.id INTO v_chantier_id
    FROM public.chantiers c
    LEFT JOIN public.clients cl ON cl.id = c.client_id
    WHERE c.name ILIKE '%sonepar%' OR cl.name ILIKE '%sonepar%'
    ORDER BY c.created_at DESC
    LIMIT 1;

    -- 2. Trouver le devis auto1 (dans ce chantier en priorite, sinon globalement)
    SELECT d.id, d.chantier_id, d.reference
    INTO v_devis_id, v_chantier_id, v_devis_ref
    FROM public.devis d
    WHERE (d.name ILIKE '%auto1%' OR d.reference ILIKE '%auto1%')
      AND (v_chantier_id IS NULL OR d.chantier_id = v_chantier_id)
    ORDER BY d.created_at DESC
    LIMIT 1;

    IF v_devis_id IS NULL THEN
        SELECT d.id, d.chantier_id, d.reference
        INTO v_devis_id, v_chantier_id, v_devis_ref
        FROM public.devis d
        WHERE d.name ILIKE '%auto1%' OR d.reference ILIKE '%auto1%'
        ORDER BY d.created_at DESC
        LIMIT 1;
    END IF;

    IF v_chantier_id IS NULL THEN
        RAISE EXCEPTION 'Chantier Sonepar introuvable. Verifiez le nom du chantier ou du client.';
    END IF;

    IF v_devis_id IS NULL THEN
        RAISE EXCEPTION 'Devis auto1 introuvable. Verifiez le nom ou la reference du devis.';
    END IF;

    -- Remettre le devis auto1 en attente de signature pour le test
    UPDATE public.devis
    SET status = 'en_attente'
    WHERE id = v_devis_id;

    -- 3. Nettoyer le graphe actuel de Sonepar
    DELETE FROM public.chantier_edges WHERE chantier_id = v_chantier_id;
    DELETE FROM public.chantier_nodes WHERE chantier_id = v_chantier_id;

    -- 4. Creer les 7 blocs du scenario de test automatise
    INSERT INTO public.chantier_nodes (id, chantier_id, type, action_type, label, status, position_x, position_y, data)
    VALUES
        (
            n_play,
            v_chantier_id,
            'step',
            'play',
            'Lancement Sonepar',
            'done',
            60,
            230,
            jsonb_build_object('client_visible', true)
        ),
        (
            n_quote,
            v_chantier_id,
            'step',
            'quote',
            'Validation Devis auto1',
            'pending',
            380,
            230,
            jsonb_build_object('devis_id', v_devis_id::TEXT, 'client_visible', true)
        ),
        (
            n_cond,
            v_chantier_id,
            'step',
            'condition',
            'Devis > 5 000 EUR ?',
            'pending',
            710,
            230,
            jsonb_build_object(
                'condition_field', 'devis_total_ttc',
                'condition_operator', '>',
                'condition_value', 5000,
                'branches', jsonb_build_object(n_inv::TEXT, 'true', n_mat::TEXT, 'false'),
                'client_visible', false
            )
        ),
        (
            n_inv,
            v_chantier_id,
            'step',
            'invoice',
            'Facture Acompte 30%',
            'pending',
            1060,
            100,
            jsonb_build_object('client_visible', true)
        ),
        (
            n_mat,
            v_chantier_id,
            'step',
            'material_order',
            'Verification Stock Materiaux',
            'pending',
            1060,
            360,
            jsonb_build_object('client_visible', true)
        ),
        (
            n_mail,
            v_chantier_id,
            'step',
            'email',
            'Email Confirmation Client',
            'pending',
            1410,
            230,
            jsonb_build_object(
                'custom_subject', 'Confirmation de votre devis {{devis.reference}} - {{chantier.name}}',
                'custom_body', 'Bonjour {{client.name}},\n\nMerci pour votre signature sur le devis {{devis.reference}} ({{devis.total_ttc}}).\nVotre chantier {{chantier.name}} passe maintenant en preparation !\n\nCordialement,\n{{company.name}}',
                'client_visible', false
            )
        ),
        (
            n_setup,
            v_chantier_id,
            'step',
            'setup',
            'Demarrage Chantier',
            'pending',
            1740,
            230,
            jsonb_build_object('client_visible', true)
        );

    -- 5. Creer les liaisons orientees (incluant branches OUI / NON sur la condition)
    INSERT INTO public.chantier_edges (id, chantier_id, source, target, source_handle)
    VALUES
        (gen_random_uuid(), v_chantier_id, n_play, n_quote, NULL),
        (gen_random_uuid(), v_chantier_id, n_quote, n_cond, NULL),
        (gen_random_uuid(), v_chantier_id, n_cond, n_inv, 'true'),
        (gen_random_uuid(), v_chantier_id, n_cond, n_mat, 'false'),
        (gen_random_uuid(), v_chantier_id, n_inv, n_mail, NULL),
        (gen_random_uuid(), v_chantier_id, n_mat, n_mail, NULL),
        (gen_random_uuid(), v_chantier_id, n_mail, n_setup, NULL);

    -- 6. Log de demarrage dans chantier_logs
    INSERT INTO public.chantier_logs (chantier_id, level, message)
    VALUES (
        v_chantier_id,
        'info',
        'Schema de test cree et lie au devis auto1 (' || COALESCE(v_devis_ref, v_devis_id::TEXT) || '). En attente de signature client.'
    );
END;
$$;
