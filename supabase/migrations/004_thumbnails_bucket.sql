-- compile. Thumbnails Storage Migration
-- Creates a storage bucket for thumbnail images
-- Run this AFTER 003_transcripts_bucket.sql

-- ============================================
-- 1. CREATE THUMBNAILS STORAGE BUCKET
-- ============================================

-- Create the thumbnails bucket (stores PNG/JPEG thumbnail images)
DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES (
    'thumbnails',
    'thumbnails',
    true, -- Public so thumbnails can be displayed without signed URLs
    10485760, -- 10MB limit
    ARRAY['image/png', 'image/jpeg', 'image/webp']
  )
  ON CONFLICT (id) DO UPDATE SET
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp'],
    public = true;
EXCEPTION
  WHEN OTHERS THEN
    -- Bucket already exists or permission denied, that's OK
    NULL;
END $$;

-- ============================================
-- 2. STORAGE POLICIES FOR THUMBNAILS BUCKET
-- ============================================

-- Policy: Allow authenticated users to upload thumbnails
DROP POLICY IF EXISTS "Users can upload thumbnails" ON storage.objects;
CREATE POLICY "Users can upload thumbnails" ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'thumbnails'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Policy: Allow anyone to view thumbnails (public bucket)
DROP POLICY IF EXISTS "Anyone can view thumbnails" ON storage.objects;
CREATE POLICY "Anyone can view thumbnails" ON storage.objects
  FOR SELECT
  USING (bucket_id = 'thumbnails');

-- Policy: Allow users to update their own thumbnails
DROP POLICY IF EXISTS "Users can update own thumbnails" ON storage.objects;
CREATE POLICY "Users can update own thumbnails" ON storage.objects
  FOR UPDATE
  USING (
    bucket_id = 'thumbnails'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Policy: Allow users to delete their own thumbnails
DROP POLICY IF EXISTS "Users can delete own thumbnails" ON storage.objects;
CREATE POLICY "Users can delete own thumbnails" ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'thumbnails'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================
-- MIGRATION COMPLETE
-- ============================================

DO $$
BEGIN
  RAISE NOTICE 'Migration 004_thumbnails_bucket completed successfully';
END $$;
