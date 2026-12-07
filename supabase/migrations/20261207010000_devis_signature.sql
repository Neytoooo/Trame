-- Migration: Signature Electronique de Devis + Preuve SHA-256 + OTP

CREATE TABLE IF NOT EXISTS public.devis_signatures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    devis_id UUID NOT NULL REFERENCES public.devis(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'signed', 'refused', 'expired')),
    recipient_email TEXT,
    recipient_name TEXT,
    otp_hash TEXT,
    otp_expires_at TIMESTAMPTZ,
    otp_verified BOOLEAN NOT NULL DEFAULT FALSE,
    signer_name TEXT,
    signer_email TEXT,
    signature_image TEXT,
    signed_at TIMESTAMPTZ,
    signer_ip TEXT,
    signer_user_agent TEXT,
    document_hash TEXT,
    refusal_reason TEXT,
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
    created_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_devis_signatures_devis_id ON public.devis_signatures(devis_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_devis_signatures_token ON public.devis_signatures(token);

ALTER TABLE public.devis_signatures ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can manage devis_signatures" ON public.devis_signatures;
CREATE POLICY "Authenticated users can manage devis_signatures"
    ON public.devis_signatures
    FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.get_public_devis_for_signature(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sig RECORD;
    v_devis RECORD;
    v_chantier_name TEXT;
    v_chantier_addr TEXT;
    v_chantier_owner UUID;
    v_client_name TEXT;
    v_client_addr TEXT;
    v_client_city TEXT;
    v_client_zip TEXT;
    v_client_email TEXT;
    v_company_name TEXT;
    v_company_logo TEXT;
    v_company_addr TEXT;
    v_company_phone TEXT;
    v_company_email TEXT;
    v_company_siret TEXT;
    v_company_footer TEXT;
    v_items JSONB;
    v_total_ht DOUBLE PRECISION := 0;
    v_total_ttc DOUBLE PRECISION := 0;
BEGIN
    SELECT * INTO v_sig
    FROM public.devis_signatures
    WHERE token = p_token
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    SELECT id, chantier_id, reference, name, status, notes, date_emission, total_ht, created_by
    INTO v_devis
    FROM public.devis
    WHERE id = v_sig.devis_id;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    SELECT c.name, c.address_line1, c.created_by,
           cl.name, cl.address_line1, cl.city, cl.zip_code, cl.email
    INTO v_chantier_name, v_chantier_addr, v_chantier_owner,
         v_client_name, v_client_addr, v_client_city, v_client_zip, v_client_email
    FROM public.chantiers c
    LEFT JOIN public.clients cl ON cl.id = c.client_id
    WHERE c.id = v_devis.chantier_id;

    SELECT name, logo_url, address, phone, email, siret, footer_text
    INTO v_company_name, v_company_logo, v_company_addr, v_company_phone, v_company_email, v_company_siret, v_company_footer
    FROM public.company_settings
    WHERE user_id = COALESCE(v_devis.created_by, v_chantier_owner, v_sig.created_by)
    LIMIT 1;

    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', i.id,
            'description', i.description,
            'quantity', COALESCE(i.quantity, 0),
            'unit', COALESCE(i.unit, 'u'),
            'unit_price', COALESCE(i.unit_price, 0),
            'tva', COALESCE(i.tva, 20),
            'item_type', COALESCE(i.item_type, 'item'),
            'position', COALESCE(i.position, 0),
            'discount_pct', COALESCE((CASE WHEN i.details IS NOT NULL AND jsonb_typeof(i.details::JSONB) = 'object' THEN (i.details::JSONB->>'discount_pct')::DOUBLE PRECISION ELSE 0 END), 0),
            'complement', CASE WHEN i.details IS NOT NULL AND jsonb_typeof(i.details::JSONB) = 'object' THEN i.details::JSONB->>'complement' ELSE NULL END,
            'is_sub_section', CASE WHEN i.details IS NOT NULL AND jsonb_typeof(i.details::JSONB) = 'object' THEN COALESCE((i.details::JSONB->>'is_sub_section')::BOOLEAN, FALSE) ELSE FALSE END,
            'is_image', CASE WHEN i.details IS NOT NULL AND jsonb_typeof(i.details::JSONB) = 'object' THEN COALESCE((i.details::JSONB->>'is_image')::BOOLEAN, FALSE) ELSE FALSE END,
            'dont_totalize', CASE WHEN i.details IS NOT NULL AND jsonb_typeof(i.details::JSONB) = 'object' THEN COALESCE((i.details::JSONB->>'dont_totalize')::BOOLEAN, FALSE) ELSE FALSE END
        )
        ORDER BY COALESCE(i.position, 0) ASC, i.id ASC
    ), '[]'::JSONB)
    INTO v_items
    FROM public.devis_items i
    WHERE i.devis_id = v_devis.id;

    SELECT
        COALESCE(SUM(
            CASE
                WHEN COALESCE(i.item_type, 'item') = 'section' THEN 0
                WHEN i.details IS NOT NULL AND jsonb_typeof(i.details::JSONB) = 'object' AND (
                    COALESCE((i.details::JSONB->>'is_sub_section')::BOOLEAN, FALSE)
                    OR COALESCE((i.details::JSONB->>'is_image')::BOOLEAN, FALSE)
                    OR COALESCE((i.details::JSONB->>'dont_totalize')::BOOLEAN, FALSE)
                ) THEN 0
                ELSE (COALESCE(i.quantity, 0) * COALESCE(i.unit_price, 0) * (1 - COALESCE((CASE WHEN i.details IS NOT NULL AND jsonb_typeof(i.details::JSONB) = 'object' THEN (i.details::JSONB->>'discount_pct')::DOUBLE PRECISION ELSE 0 END), 0) / 100.0))
            END
        ), 0),
        COALESCE(SUM(
            CASE
                WHEN COALESCE(i.item_type, 'item') = 'section' THEN 0
                WHEN i.details IS NOT NULL AND jsonb_typeof(i.details::JSONB) = 'object' AND (
                    COALESCE((i.details::JSONB->>'is_sub_section')::BOOLEAN, FALSE)
                    OR COALESCE((i.details::JSONB->>'is_image')::BOOLEAN, FALSE)
                    OR COALESCE((i.details::JSONB->>'dont_totalize')::BOOLEAN, FALSE)
                ) THEN 0
                ELSE (COALESCE(i.quantity, 0) * COALESCE(i.unit_price, 0) * (1 - COALESCE((CASE WHEN i.details IS NOT NULL AND jsonb_typeof(i.details::JSONB) = 'object' THEN (i.details::JSONB->>'discount_pct')::DOUBLE PRECISION ELSE 0 END), 0) / 100.0)) * (1 + COALESCE(i.tva, 20) / 100.0)
            END
        ), 0)
    INTO v_total_ht, v_total_ttc
    FROM public.devis_items i
    WHERE i.devis_id = v_devis.id;

    IF v_total_ht = 0 AND COALESCE(v_devis.total_ht, 0) > 0 THEN
        v_total_ht := v_devis.total_ht;
        v_total_ttc := v_devis.total_ht * 1.2;
    END IF;

    RETURN jsonb_build_object(
        'signature', jsonb_build_object(
            'id', v_sig.id,
            'token', v_sig.token,
            'status', CASE WHEN v_sig.status = 'pending' AND v_sig.expires_at < NOW() THEN 'expired' ELSE v_sig.status END,
            'recipient_email', COALESCE(v_sig.recipient_email, v_client_email),
            'recipient_name', COALESCE(v_sig.recipient_name, v_client_name),
            'otp_required', (v_sig.otp_hash IS NOT NULL),
            'otp_verified', v_sig.otp_verified,
            'signer_name', v_sig.signer_name,
            'signer_email', v_sig.signer_email,
            'signature_image', v_sig.signature_image,
            'signed_at', v_sig.signed_at,
            'document_hash', v_sig.document_hash,
            'refusal_reason', v_sig.refusal_reason,
            'expires_at', v_sig.expires_at
        ),
        'devis', jsonb_build_object(
            'id', v_devis.id,
            'chantier_id', v_devis.chantier_id,
            'reference', v_devis.reference,
            'name', v_devis.name,
            'status', v_devis.status,
            'notes', v_devis.notes,
            'date_emission', v_devis.date_emission,
            'total_ht', ROUND(v_total_ht::NUMERIC, 2),
            'total_ttc', ROUND(v_total_ttc::NUMERIC, 2),
            'owner_id', COALESCE(v_devis.created_by, v_chantier_owner, v_sig.created_by)
        ),
        'chantier', jsonb_build_object(
            'id', v_devis.chantier_id,
            'name', v_chantier_name,
            'address', v_chantier_addr
        ),
        'client', jsonb_build_object(
            'name', v_client_name,
            'address_line1', v_client_addr,
            'city', v_client_city,
            'zip_code', v_client_zip,
            'email', v_client_email
        ),
        'company', jsonb_build_object(
            'name', COALESCE(v_company_name, 'Trame'),
            'logo_url', v_company_logo,
            'address', v_company_addr,
            'phone', v_company_phone,
            'email', v_company_email,
            'siret', v_company_siret,
            'footer_text', v_company_footer
        ),
        'items', v_items
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.set_public_signature_otp(
    p_token TEXT,
    p_otp_hash TEXT,
    p_expires_at TIMESTAMPTZ
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    UPDATE public.devis_signatures
    SET otp_hash = p_otp_hash,
        otp_expires_at = p_expires_at,
        otp_verified = FALSE
    WHERE token = p_token
      AND status = 'pending'
      AND expires_at >= NOW();

    RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_public_devis_signature(
    p_token TEXT,
    p_action TEXT,
    p_signer_name TEXT,
    p_signer_email TEXT,
    p_signature_image TEXT,
    p_signer_ip TEXT,
    p_signer_user_agent TEXT,
    p_document_hash TEXT,
    p_otp_hash TEXT DEFAULT NULL,
    p_refusal_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sig RECORD;
    v_devis RECORD;
    v_owner_id UUID;
    v_otp_ok BOOLEAN := FALSE;
    v_now TIMESTAMPTZ := NOW();
BEGIN
    SELECT * INTO v_sig
    FROM public.devis_signatures
    WHERE token = p_token
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Lien de signature introuvable');
    END IF;

    IF v_sig.status <> 'pending' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Ce devis a deja ete traite');
    END IF;

    IF v_sig.expires_at < v_now THEN
        UPDATE public.devis_signatures SET status = 'expired' WHERE id = v_sig.id;
        RETURN jsonb_build_object('success', FALSE, 'error', 'Ce lien de signature a expire');
    END IF;

    SELECT id, chantier_id, reference, name, created_by
    INTO v_devis
    FROM public.devis
    WHERE id = v_sig.devis_id;

    SELECT COALESCE(v_devis.created_by, c.created_by, v_sig.created_by)
    INTO v_owner_id
    FROM public.chantiers c
    WHERE c.id = v_devis.chantier_id;

    IF p_action = 'sign' THEN
        IF v_sig.otp_hash IS NOT NULL THEN
            IF p_otp_hash IS NULL OR p_otp_hash <> v_sig.otp_hash THEN
                RETURN jsonb_build_object('success', FALSE, 'error', 'Code de verification OTP invalide');
            END IF;
            IF v_sig.otp_expires_at IS NOT NULL AND v_sig.otp_expires_at < v_now THEN
                RETURN jsonb_build_object('success', FALSE, 'error', 'Code de verification OTP expire');
            END IF;
            v_otp_ok := TRUE;
        END IF;

        UPDATE public.devis_signatures
        SET status = 'signed',
            signer_name = p_signer_name,
            signer_email = p_signer_email,
            signature_image = p_signature_image,
            signed_at = v_now,
            signer_ip = p_signer_ip,
            signer_user_agent = p_signer_user_agent,
            document_hash = p_document_hash,
            otp_verified = v_otp_ok
        WHERE id = v_sig.id;

        UPDATE public.devis
        SET status = 'signe'
        WHERE id = v_devis.id;

        INSERT INTO public.notifications (user_id, type, title, message, data)
        VALUES (
            v_owner_id,
            'automation_start',
            'Devis signe : ' || COALESCE(v_devis.reference, 'Devis'),
            p_signer_name || ' a signe electroniquement le devis ' || COALESCE(v_devis.reference, '') || '.',
            jsonb_build_object(
                'devis_id', v_devis.id,
                'chantier_id', v_devis.chantier_id,
                'signer_name', p_signer_name,
                'document_hash', p_document_hash
            )
        );

        IF v_devis.chantier_id IS NOT NULL THEN
            INSERT INTO public.chantier_logs (chantier_id, level, message)
            VALUES (
                v_devis.chantier_id,
                'info',
                'Devis ' || COALESCE(v_devis.reference, '') || ' signe electroniquement par ' || p_signer_name || ' (SHA-256: ' || LEFT(p_document_hash, 12) || ').'
            );

            UPDATE public.chantier_nodes
            SET status = 'done'
            WHERE chantier_id = v_devis.chantier_id
              AND action_type = 'quote'
              AND (data::JSONB->>'devis_id' = v_devis.id::TEXT OR data::JSONB->>'devis_id' IS NULL);
        END IF;

        RETURN jsonb_build_object(
            'success', TRUE,
            'status', 'signed',
            'signed_at', v_now,
            'chantier_id', v_devis.chantier_id,
            'devis_id', v_devis.id,
            'document_hash', p_document_hash,
            'otp_verified', v_otp_ok
        );

    ELSIF p_action = 'refuse' THEN
        UPDATE public.devis_signatures
        SET status = 'refused',
            signer_name = p_signer_name,
            signer_email = p_signer_email,
            signed_at = v_now,
            signer_ip = p_signer_ip,
            signer_user_agent = p_signer_user_agent,
            refusal_reason = p_refusal_reason
        WHERE id = v_sig.id;

        UPDATE public.devis
        SET status = 'refuse'
        WHERE id = v_devis.id;

        INSERT INTO public.notifications (user_id, type, title, message, data)
        VALUES (
            v_owner_id,
            'low_stock',
            'Devis refuse : ' || COALESCE(v_devis.reference, 'Devis'),
            COALESCE(p_signer_name, 'Le client') || ' a refuse le devis' || COALESCE(' - Motif : ' || p_refusal_reason, '.'),
            jsonb_build_object('devis_id', v_devis.id, 'chantier_id', v_devis.chantier_id, 'reason', p_refusal_reason)
        );

        IF v_devis.chantier_id IS NOT NULL THEN
            INSERT INTO public.chantier_logs (chantier_id, level, message)
            VALUES (
                v_devis.chantier_id,
                'warning',
                'Devis ' || COALESCE(v_devis.reference, '') || ' refuse par ' || COALESCE(p_signer_name, 'le client') || COALESCE(' (' || p_refusal_reason || ')', '') || '.'
            );
        END IF;

        RETURN jsonb_build_object('success', TRUE, 'status', 'refused');
    ELSE
        RETURN jsonb_build_object('success', FALSE, 'error', 'Action non reconnue');
    END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_devis_for_signature(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_public_signature_otp(TEXT, TEXT, TIMESTAMPTZ) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_public_devis_signature(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
