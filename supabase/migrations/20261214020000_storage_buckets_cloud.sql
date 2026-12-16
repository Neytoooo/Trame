-- Migration: Buckets Supabase Storage pour médias Devis & Dépôt Photos en production cloud
INSERT INTO storage.buckets (id, name, public)
VALUES
    ('devis-media', 'devis-media', true),
    ('depot-photos', 'depot-photos', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public read devis-media" ON storage.objects;
CREATE POLICY "Public read devis-media"
    ON storage.objects FOR SELECT
    USING (bucket_id IN ('devis-media', 'depot-photos'));

DROP POLICY IF EXISTS "Authenticated upload devis-media" ON storage.objects;
CREATE POLICY "Authenticated upload devis-media"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (bucket_id IN ('devis-media', 'depot-photos'));

DROP POLICY IF EXISTS "Authenticated update devis-media" ON storage.objects;
CREATE POLICY "Authenticated update devis-media"
    ON storage.objects FOR UPDATE
    TO authenticated
    USING (bucket_id IN ('devis-media', 'depot-photos'));
