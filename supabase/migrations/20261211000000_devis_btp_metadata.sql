-- Migration: Persistance des métadonnées métier BTP sur les devis
ALTER TABLE public.devis
    ADD COLUMN IF NOT EXISTS btp_metadata JSONB NOT NULL DEFAULT '{}'::jsonb;
