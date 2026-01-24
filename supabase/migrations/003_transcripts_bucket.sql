-- compile. Transcripts Storage Migration
-- Creates a storage bucket for transcript files and adds metadata tracking
-- Run this AFTER 002_auth_enhancements.sql

-- ============================================
-- 1. CREATE TRANSCRIPTS STORAGE BUCKET
-- ============================================

-- Create the transcripts bucket (stores JSON transcript files)
DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES (
    'transcripts',
    'transcripts',
    false,
    10485760, -- 10MB limit (transcripts are JSON, should be small)
    ARRAY['application/json', 'text/plain']
  )
  ON CONFLICT (id) DO UPDATE SET
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['application/json', 'text/plain'];
EXCEPTION
  WHEN OTHERS THEN
    -- Bucket already exists or permission denied, that's OK
    NULL;
END $$;

-- ============================================
-- 2. STORAGE POLICIES FOR TRANSCRIPTS BUCKET
-- ============================================

-- Policy: Allow authenticated users to upload transcripts
DROP POLICY IF EXISTS "Users can upload transcripts" ON storage.objects;
CREATE POLICY "Users can upload transcripts" ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'transcripts'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Policy: Allow users to view their own transcripts
DROP POLICY IF EXISTS "Users can view own transcripts storage" ON storage.objects;
CREATE POLICY "Users can view own transcripts storage" ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'transcripts'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Policy: Allow users to update their own transcripts
DROP POLICY IF EXISTS "Users can update own transcripts storage" ON storage.objects;
CREATE POLICY "Users can update own transcripts storage" ON storage.objects
  FOR UPDATE
  USING (
    bucket_id = 'transcripts'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Policy: Allow users to delete their own transcripts
DROP POLICY IF EXISTS "Users can delete own transcripts storage" ON storage.objects;
CREATE POLICY "Users can delete own transcripts storage" ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'transcripts'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================
-- 3. ADD TRANSCRIPT PATH TO CLIPS TABLE
-- ============================================

-- Add column to store path to transcript file in storage (for backup/redundancy)
ALTER TABLE public.clips 
ADD COLUMN IF NOT EXISTS transcript_path TEXT;

-- Add column to track transcription status directly on clips
-- This allows us to know if transcription is in progress even without a transcript record
ALTER TABLE public.clips 
ADD COLUMN IF NOT EXISTS transcription_status TEXT DEFAULT NULL;

-- Add constraint for valid transcription statuses
ALTER TABLE public.clips DROP CONSTRAINT IF EXISTS clips_transcription_status_check;
ALTER TABLE public.clips ADD CONSTRAINT clips_transcription_status_check
  CHECK (transcription_status IS NULL OR transcription_status IN ('pending', 'processing', 'completed', 'failed'));

-- Add index for querying clips by transcription status
CREATE INDEX IF NOT EXISTS idx_clips_transcription_status ON public.clips(transcription_status);

-- ============================================
-- 4. ADD UNIQUE CONSTRAINT ON TRANSCRIPTS
-- ============================================

-- Ensure only one transcript per clip (prevents duplicates)
ALTER TABLE public.transcripts DROP CONSTRAINT IF EXISTS transcripts_clip_id_unique;
ALTER TABLE public.transcripts ADD CONSTRAINT transcripts_clip_id_unique UNIQUE (clip_id);

-- ============================================
-- 5. FUNCTION TO SYNC TRANSCRIPT STATUS
-- ============================================

-- Function to automatically update clip transcription_status when transcript is created/updated
CREATE OR REPLACE FUNCTION public.sync_clip_transcription_status()
RETURNS TRIGGER AS $$
BEGIN
  -- Update the clip's transcription_status when a transcript is inserted or updated
  UPDATE public.clips
  SET transcription_status = NEW.status
  WHERE id = NEW.clip_id;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to sync status on transcript insert/update
DROP TRIGGER IF EXISTS sync_transcription_status_on_insert ON public.transcripts;
CREATE TRIGGER sync_transcription_status_on_insert
  AFTER INSERT ON public.transcripts
  FOR EACH ROW EXECUTE FUNCTION public.sync_clip_transcription_status();

DROP TRIGGER IF EXISTS sync_transcription_status_on_update ON public.transcripts;
CREATE TRIGGER sync_transcription_status_on_update
  AFTER UPDATE ON public.transcripts
  FOR EACH ROW EXECUTE FUNCTION public.sync_clip_transcription_status();

-- Function to clear clip transcription_status when transcript is deleted
CREATE OR REPLACE FUNCTION public.clear_clip_transcription_status()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE public.clips
  SET transcription_status = NULL
  WHERE id = OLD.clip_id;
  
  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to clear status on transcript delete
DROP TRIGGER IF EXISTS clear_transcription_status_on_delete ON public.transcripts;
CREATE TRIGGER clear_transcription_status_on_delete
  AFTER DELETE ON public.transcripts
  FOR EACH ROW EXECUTE FUNCTION public.clear_clip_transcription_status();

-- ============================================
-- 6. UPDATE DATABASE TYPES (for TypeScript)
-- ============================================

-- Add comment to help with type generation
COMMENT ON COLUMN public.clips.transcript_path IS 'Path to transcript JSON file in transcripts storage bucket';
COMMENT ON COLUMN public.clips.transcription_status IS 'Current transcription status: pending, processing, completed, failed';

-- ============================================
-- MIGRATION COMPLETE
-- ============================================

DO $$
BEGIN
  RAISE NOTICE 'Migration 003_transcripts_bucket completed successfully';
END $$;
