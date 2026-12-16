-- Migration: Conservation des photos, sections et métadonnées issues du devis sur factures_items
ALTER TABLE public.factures_items
    ADD COLUMN IF NOT EXISTS item_type TEXT DEFAULT 'item',
    ADD COLUMN IF NOT EXISTS details JSONB DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS position INTEGER DEFAULT 0;
