-- Migration: Suivi des règlements (paiements partiels/totaux) et factures d'avoir
ALTER TABLE public.factures
    ADD COLUMN IF NOT EXISTS payments JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS parent_facture_id UUID REFERENCES public.factures(id) ON DELETE SET NULL;
