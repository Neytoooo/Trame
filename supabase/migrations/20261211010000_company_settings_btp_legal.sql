-- Migration: Champs bancaires et conformité légale BTP sur company_settings
ALTER TABLE public.company_settings
    ADD COLUMN IF NOT EXISTS tva_number TEXT,
    ADD COLUMN IF NOT EXISTS iban TEXT,
    ADD COLUMN IF NOT EXISTS bic TEXT,
    ADD COLUMN IF NOT EXISTS assurance_decennale TEXT,
    ADD COLUMN IF NOT EXISTS zone_geographique_assurance TEXT,
    ADD COLUMN IF NOT EXISTS legal_form TEXT;
