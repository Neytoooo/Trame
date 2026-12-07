-- Migration: Workflow Engine V2 et Portail de Suivi Client

ALTER TABLE IF EXISTS public.chantier_nodes REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.chantier_edges REPLICA IDENTITY FULL;

ALTER TABLE IF EXISTS public.chantier_edges
    ADD COLUMN IF NOT EXISTS source_handle TEXT;

ALTER TABLE IF EXISTS public.chantiers
    ADD COLUMN IF NOT EXISTS share_enabled BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS share_token TEXT;

CREATE INDEX IF NOT EXISTS idx_chantier_nodes_chantier_id ON public.chantier_nodes(chantier_id);
CREATE INDEX IF NOT EXISTS idx_chantier_edges_chantier_id ON public.chantier_edges(chantier_id);
CREATE INDEX IF NOT EXISTS idx_chantier_logs_chantier_created ON public.chantier_logs(chantier_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.replace_chantier_graph(
    p_chantier_id UUID,
    p_nodes JSONB,
    p_edges JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
BEGIN
    DELETE FROM public.chantier_edges WHERE chantier_id = p_chantier_id;
    DELETE FROM public.chantier_nodes WHERE chantier_id = p_chantier_id;

    INSERT INTO public.chantier_nodes (
        id, chantier_id, type, action_type, label, status, position_x, position_y, data
    )
    SELECT
        (n->>'id')::UUID,
        p_chantier_id,
        COALESCE(n->>'type', 'step'),
        COALESCE(n->>'action_type', 'empty'),
        COALESCE(n->>'label', 'Etape'),
        COALESCE(n->>'status', 'pending'),
        COALESCE((n->>'position_x')::DOUBLE PRECISION, 0),
        COALESCE((n->>'position_y')::DOUBLE PRECISION, 0),
        COALESCE(n->'data', '{}'::JSONB)
    FROM jsonb_array_elements(p_nodes) AS n;

    INSERT INTO public.chantier_edges (
        id, chantier_id, source, target, source_handle
    )
    SELECT
        (e->>'id')::UUID,
        p_chantier_id,
        (e->>'source')::UUID,
        (e->>'target')::UUID,
        e->>'source_handle'
    FROM jsonb_array_elements(p_edges) AS e;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_public_chantier_tracking(
    p_chantier_id UUID,
    p_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_chantier RECORD;
    v_play_data JSONB;
    v_company_name TEXT;
    v_company_logo TEXT;
    v_company_phone TEXT;
    v_company_email TEXT;
    v_nodes JSONB;
    v_stored_token TEXT;
    v_enabled BOOLEAN;
BEGIN
    SELECT c.id, c.name, c.status, c.address_line1, c.date_debut, c.created_by,
           c.share_enabled, c.share_token, cl.name AS client_name
    INTO v_chantier
    FROM public.chantiers c
    LEFT JOIN public.clients cl ON cl.id = c.client_id
    WHERE c.id = p_chantier_id;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    SELECT data::JSONB INTO v_play_data
    FROM public.chantier_nodes
    WHERE chantier_id = p_chantier_id AND action_type = 'play'
    LIMIT 1;

    v_enabled := COALESCE(v_chantier.share_enabled, (v_play_data->>'client_share_enabled')::BOOLEAN, FALSE);
    v_stored_token := COALESCE(v_chantier.share_token, v_play_data->>'client_share_token');

    IF NOT v_enabled OR v_stored_token IS NULL OR v_stored_token <> p_token THEN
        RETURN NULL;
    END IF;

    SELECT name, logo_url, phone, email
    INTO v_company_name, v_company_logo, v_company_phone, v_company_email
    FROM public.company_settings
    WHERE user_id = v_chantier.created_by
    LIMIT 1;

    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', n.id,
            'label', n.label,
            'action_type', n.action_type,
            'status', n.status,
            'position_x', n.position_x,
            'position_y', n.position_y,
            'client_visible', COALESCE((n.data::JSONB->>'client_visible')::BOOLEAN, n.action_type NOT IN ('email', 'calendar', 'slack', 'trello', 'condition', 'delay', 'empty')),
            'branch_skipped', COALESCE((n.data::JSONB->>'branch_skipped')::BOOLEAN, FALSE)
        )
        ORDER BY n.position_x ASC, n.position_y ASC
    ), '[]'::JSONB)
    INTO v_nodes
    FROM public.chantier_nodes n
    WHERE n.chantier_id = p_chantier_id;

    RETURN jsonb_build_object(
        'chantier', jsonb_build_object(
            'id', v_chantier.id,
            'name', v_chantier.name,
            'status', v_chantier.status,
            'address', v_chantier.address_line1,
            'date_debut', v_chantier.date_debut,
            'client_name', v_chantier.client_name
        ),
        'company', jsonb_build_object(
            'name', COALESCE(v_company_name, 'Trame'),
            'logo_url', v_company_logo,
            'phone', v_company_phone,
            'email', v_company_email
        ),
        'nodes', v_nodes
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_chantier_tracking(UUID, TEXT) TO anon, authenticated;
