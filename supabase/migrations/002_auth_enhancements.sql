-- compile. Database Schema Enhancements
-- Production-grade additions to the initial schema
-- Run this AFTER 001_initial_schema.sql

-- ============================================
-- 1. AUTOMATIC UPDATED_AT TRIGGER
-- ============================================

-- Function to automatically update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply updated_at trigger to profiles
DROP TRIGGER IF EXISTS update_profiles_updated_at ON public.profiles;
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Apply updated_at trigger to projects
DROP TRIGGER IF EXISTS update_projects_updated_at ON public.projects;
CREATE TRIGGER update_projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================
-- 2. ADDITIONAL INDEXES FOR PERFORMANCE
-- ============================================

-- Index for querying projects by status (useful for dashboard filtering)
CREATE INDEX IF NOT EXISTS idx_projects_status ON public.projects(status);

-- Index for querying projects by creation date (useful for sorting)
CREATE INDEX IF NOT EXISTS idx_projects_created_at ON public.projects(created_at DESC);

-- Composite index for common dashboard query pattern
CREATE INDEX IF NOT EXISTS idx_projects_user_status ON public.projects(user_id, status);

-- Index for clips ordering within a project
CREATE INDEX IF NOT EXISTS idx_clips_project_order ON public.clips(project_id, order_index);

-- Index for segments ordering within a project
CREATE INDEX IF NOT EXISTS idx_segments_project_order ON public.segments(project_id, order_index);

-- Index for segment type queries
CREATE INDEX IF NOT EXISTS idx_segments_type ON public.segments(type);

-- Index for transcript status (for background processing)
CREATE INDEX IF NOT EXISTS idx_transcripts_status ON public.transcripts(status);

-- Index for agent logs by type and status
CREATE INDEX IF NOT EXISTS idx_agent_logs_type_status ON public.agent_logs(agent_type, status);

-- ============================================
-- 3. ADDITIONAL CONSTRAINTS
-- ============================================

-- Ensure project status is valid
ALTER TABLE public.projects DROP CONSTRAINT IF EXISTS projects_status_check;
ALTER TABLE public.projects ADD CONSTRAINT projects_status_check
  CHECK (status IN ('draft', 'processing', 'ready', 'exported'));

-- Ensure transcript status is valid
ALTER TABLE public.transcripts DROP CONSTRAINT IF EXISTS transcripts_status_check;
ALTER TABLE public.transcripts ADD CONSTRAINT transcripts_status_check
  CHECK (status IN ('pending', 'processing', 'completed', 'failed'));

-- Ensure segment type is valid
ALTER TABLE public.segments DROP CONSTRAINT IF EXISTS segments_type_check;
ALTER TABLE public.segments ADD CONSTRAINT segments_type_check
  CHECK (type IN ('video', 'broll', 'transition', 'caption', 'audio'));

-- Ensure agent log status is valid
ALTER TABLE public.agent_logs DROP CONSTRAINT IF EXISTS agent_logs_status_check;
ALTER TABLE public.agent_logs ADD CONSTRAINT agent_logs_status_check
  CHECK (status IN ('pending', 'processing', 'completed', 'failed'));

-- Ensure segment timing is valid (end after start)
ALTER TABLE public.segments DROP CONSTRAINT IF EXISTS segments_timing_check;
ALTER TABLE public.segments ADD CONSTRAINT segments_timing_check
  CHECK (end_ms > start_ms);

-- Ensure positive values for clip metadata
ALTER TABLE public.clips DROP CONSTRAINT IF EXISTS clips_file_size_check;
ALTER TABLE public.clips ADD CONSTRAINT clips_file_size_check
  CHECK (file_size IS NULL OR file_size > 0);

ALTER TABLE public.clips DROP CONSTRAINT IF EXISTS clips_duration_check;
ALTER TABLE public.clips ADD CONSTRAINT clips_duration_check
  CHECK (duration_ms IS NULL OR duration_ms > 0);

-- ============================================
-- 4. STORAGE BUCKET SETUP (PROGRAMMATIC)
-- ============================================

-- Note: Storage bucket creation must be done via Supabase Dashboard or API
-- These are the SQL commands for storage policies once bucket is created

-- Insert storage bucket if it doesn't exist (requires service role)
-- This might fail if already exists, that's OK
DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES (
    'videos',
    'videos',
    false,
    524288000, -- 500MB limit
    ARRAY['video/mp4', 'video/quicktime', 'video/webm', 'video/x-msvideo', 'video/mpeg']
  )
  ON CONFLICT (id) DO UPDATE SET
    file_size_limit = 524288000,
    allowed_mime_types = ARRAY['video/mp4', 'video/quicktime', 'video/webm', 'video/x-msvideo', 'video/mpeg'];
EXCEPTION
  WHEN OTHERS THEN
    -- Bucket already exists or permission denied, that's OK
    NULL;
END $$;

-- Storage policies for videos bucket
DROP POLICY IF EXISTS "Users can upload videos" ON storage.objects;
CREATE POLICY "Users can upload videos" ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'videos'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can view own videos" ON storage.objects;
CREATE POLICY "Users can view own videos" ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'videos'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can update own videos" ON storage.objects;
CREATE POLICY "Users can update own videos" ON storage.objects
  FOR UPDATE
  USING (
    bucket_id = 'videos'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can delete own videos" ON storage.objects;
CREATE POLICY "Users can delete own videos" ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'videos'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================
-- 5. HELPER FUNCTIONS
-- ============================================

-- Function to get user's total storage usage
CREATE OR REPLACE FUNCTION public.get_user_storage_usage(user_uuid UUID)
RETURNS BIGINT AS $$
DECLARE
  total_size BIGINT;
BEGIN
  SELECT COALESCE(SUM(c.file_size), 0)
  INTO total_size
  FROM public.clips c
  JOIN public.projects p ON c.project_id = p.id
  WHERE p.user_id = user_uuid;

  RETURN total_size;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get project clip count
CREATE OR REPLACE FUNCTION public.get_project_clip_count(project_uuid UUID)
RETURNS INTEGER AS $$
DECLARE
  clip_count INTEGER;
BEGIN
  SELECT COUNT(*)
  INTO clip_count
  FROM public.clips
  WHERE project_id = project_uuid;

  RETURN clip_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- 6. DELETE CASCADE IMPROVEMENTS
-- ============================================

-- Ensure transcripts are deleted with clips (handled by ON DELETE CASCADE)
-- Ensure segments with clip references handle clip deletion gracefully
ALTER TABLE public.segments DROP CONSTRAINT IF EXISTS segments_clip_id_fkey;
ALTER TABLE public.segments ADD CONSTRAINT segments_clip_id_fkey
  FOREIGN KEY (clip_id) REFERENCES public.clips(id) ON DELETE SET NULL;

-- ============================================
-- 7. PROFILE SYNC IMPROVEMENTS
-- ============================================

-- Improved function to handle user profile creation and updates
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
    updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Recreate trigger with improved function
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================
-- 8. GRANT PERMISSIONS
-- ============================================

-- Grant usage on schema
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO anon;

-- Grant select on all tables to authenticated users (RLS will filter)
GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT INSERT ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT UPDATE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

-- Grant execute on functions
GRANT EXECUTE ON FUNCTION public.get_user_storage_usage(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_project_clip_count(UUID) TO authenticated;

-- ============================================
-- 9. REALTIME SUBSCRIPTIONS (OPTIONAL)
-- ============================================

-- Enable realtime for projects table (useful for collaborative editing)
-- ALTER publication supabase_realtime ADD TABLE public.projects;
-- ALTER publication supabase_realtime ADD TABLE public.clips;
-- ALTER publication supabase_realtime ADD TABLE public.segments;

-- ============================================
-- MIGRATION COMPLETE
-- ============================================

-- Log migration completion
DO $$
BEGIN
  RAISE NOTICE 'Migration 002_auth_enhancements completed successfully';
END $$;
