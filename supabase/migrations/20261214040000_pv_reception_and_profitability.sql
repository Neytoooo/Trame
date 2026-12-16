-- Migration Étape 8 : PV de Réception de Travaux signé électroniquement + Rentabilité réelle par chantier

-- 1. Table des dépenses réelles par chantier (Matériaux, Fournisseurs, Sous-traitance, Main-d'œuvre)
CREATE TABLE IF NOT EXISTS public.chantier_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chantier_id UUID NOT NULL REFERENCES public.chantiers(id) ON DELETE CASCADE,
    company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
    category TEXT NOT NULL DEFAULT 'materiaux'
        CHECK (category IN ('materiaux', 'fournisseur', 'sous_traitance', 'main_oeuvre', 'location', 'autre')),
    label TEXT NOT NULL,
    supplier_name TEXT,
    expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
    hours NUMERIC(10, 2),
    hourly_rate NUMERIC(10, 2),
    amount_ht NUMERIC(12, 2) NOT NULL DEFAULT 0,
    notes TEXT,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chantier_expenses_chantier ON public.chantier_expenses(chantier_id);
CREATE INDEX IF NOT EXISTS idx_chantier_expenses_company ON public.chantier_expenses(company_id);

ALTER TABLE public.chantier_expenses ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'chantier_expenses' AND policyname = 'Authenticated users manage chantier_expenses'
    ) THEN
        CREATE POLICY "Authenticated users manage chantier_expenses" ON public.chantier_expenses
            FOR ALL USING (auth.role() = 'authenticated');
    END IF;
END $$;

-- 2. Table des PV de Réception de Travaux signés électroniquement (SHA-256 + OTP)
CREATE TABLE IF NOT EXISTS public.pv_receptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chantier_id UUID NOT NULL REFERENCES public.chantiers(id) ON DELETE CASCADE,
    company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
    reference TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('draft', 'pending', 'signed')),
    reception_date DATE NOT NULL DEFAULT CURRENT_DATE,
    has_reserves BOOLEAN NOT NULL DEFAULT FALSE,
    reserves JSONB NOT NULL DEFAULT '[]'::jsonb,
    observations TEXT,
    client_name TEXT NOT NULL,
    client_email TEXT NOT NULL,
    document_hash TEXT NOT NULL,
    otp_hash TEXT,
    otp_expires_at TIMESTAMPTZ,
    otp_verified_at TIMESTAMPTZ,
    signature_image TEXT,
    signed_at TIMESTAMPTZ,
    signer_name TEXT,
    signer_ip TEXT,
    signer_user_agent TEXT,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pv_receptions_chantier ON public.pv_receptions(chantier_id);
CREATE INDEX IF NOT EXISTS idx_pv_receptions_token ON public.pv_receptions(token);

ALTER TABLE public.pv_receptions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'pv_receptions' AND policyname = 'Authenticated users manage pv_receptions'
    ) THEN
        CREATE POLICY "Authenticated users manage pv_receptions" ON public.pv_receptions
            FOR ALL USING (auth.role() = 'authenticated');
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'pv_receptions' AND policyname = 'Public token read pv_receptions'
    ) THEN
        CREATE POLICY "Public token read pv_receptions" ON public.pv_receptions
            FOR SELECT USING (true);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'pv_receptions' AND policyname = 'Public token update pending pv_receptions'
    ) THEN
        CREATE POLICY "Public token update pending pv_receptions" ON public.pv_receptions
            FOR UPDATE USING (status = 'pending');
    END IF;
END $$;
