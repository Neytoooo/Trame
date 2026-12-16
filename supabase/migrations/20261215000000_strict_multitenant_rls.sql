-- =========================================================================
-- MIGRATION PRIORITÉ 1 : ISOLATION MULTI-TENANT STRICTE PAR company_id (RLS)
-- =========================================================================

-- 1. Fonction SQL sécurisée retournant le company_id de l'utilisateur connecté
CREATE OR REPLACE FUNCTION public.current_user_company_id()
RETURNS UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_company_id UUID;
    v_email TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN NULL;
    END IF;

    v_email := lower(coalesce(auth.jwt() ->> 'email', ''));

    -- 1. Via authorized_users (membre invité ou admin)
    IF v_email <> '' AND to_regclass('public.authorized_users') IS NOT NULL THEN
        SELECT company_id INTO v_company_id
        FROM public.authorized_users
        WHERE lower(email) = v_email AND status <> 'suspendu'
        LIMIT 1;
        IF v_company_id IS NOT NULL THEN
            RETURN v_company_id;
        END IF;
    END IF;

    -- 2. Via companies (propriétaire)
    IF to_regclass('public.companies') IS NOT NULL THEN
        SELECT id INTO v_company_id
        FROM public.companies
        WHERE owner_id = auth.uid()
        LIMIT 1;
        IF v_company_id IS NOT NULL THEN
            RETURN v_company_id;
        END IF;
    END IF;

    -- 3. Via company_settings
    IF to_regclass('public.company_settings') IS NOT NULL THEN
        SELECT company_id INTO v_company_id
        FROM public.company_settings
        WHERE user_id = auth.uid()
        LIMIT 1;
        IF v_company_id IS NOT NULL THEN
            RETURN v_company_id;
        END IF;
    END IF;

    RETURN NULL;
END;
$$;

-- 2. Appliquer l'isolation stricte par company_id sur chaque table métier existante
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'clients',
        'chantiers',
        'devis',
        'factures',
        'articles',
        'company_settings',
        'depot_photos',
        'planning_interventions',
        'chantier_expenses'
    ];
BEGIN
    FOREACH tbl IN ARRAY tables LOOP
        IF to_regclass('public.' || tbl) IS NOT NULL THEN
            -- Garantir la colonne company_id
            EXECUTE format(
                'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE',
                tbl
            );
            EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);

            -- Remplacer l'ancienne politique trop permissive si présente
            EXECUTE format('DROP POLICY IF EXISTS "Tenant isolation %s" ON public.%I', tbl, tbl);
            EXECUTE format(
                'CREATE POLICY "Tenant isolation %s" ON public.%I FOR ALL USING (company_id IS NOT NULL AND company_id = public.current_user_company_id()) WITH CHECK (company_id = public.current_user_company_id())',
                tbl,
                tbl
            );
        END IF;
    END LOOP;
END $$;
