-- Migration: Add Style Profiles for Video Style Cloning Feature
-- This enables users to save, share, and apply video editing styles

-- ============================================================================
-- STYLE PROFILES TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS style_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,

  -- Basic info
  name VARCHAR(255) NOT NULL,
  description TEXT,
  thumbnail_url TEXT,
  source_video_url TEXT,  -- Original reference video used for analysis

  -- Style components (stored as JSONB for flexibility)
  caption_style JSONB NOT NULL DEFAULT '{
    "fontFamily": "Inter, sans-serif",
    "fontSize": 24,
    "fontWeight": 700,
    "color": "#ffffff",
    "strokeColor": null,
    "strokeWidth": 0,
    "backgroundColor": "transparent",
    "position": "bottom",
    "animation": "highlight",
    "highlightColor": "#3b82f6",
    "letterSpacing": 0,
    "textTransform": "none",
    "shadow": null,
    "behindSubject": false
  }',

  color_grading JSONB NOT NULL DEFAULT '{
    "lutData": null,
    "brightness": 0,
    "contrast": 0,
    "saturation": 0,
    "temperature": 0,
    "dominantColors": []
  }',

  pacing JSONB NOT NULL DEFAULT '{
    "averageCutLengthMs": 2000,
    "cutsPerMinute": 30,
    "rhythmPattern": []
  }',

  text_positioning JSONB NOT NULL DEFAULT '{
    "x": 0.5,
    "y": 0.85,
    "avoidSubject": false,
    "subjectMaskEnabled": false
  }',

  -- Metadata
  is_public BOOLEAN DEFAULT false,
  use_count INTEGER DEFAULT 0,

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for fast user lookups
CREATE INDEX IF NOT EXISTS idx_style_profiles_user_id ON style_profiles(user_id);

-- Index for browsing public styles
CREATE INDEX IF NOT EXISTS idx_style_profiles_public ON style_profiles(is_public)
  WHERE is_public = true;

-- Index for popular styles (by use count)
CREATE INDEX IF NOT EXISTS idx_style_profiles_popular ON style_profiles(use_count DESC)
  WHERE is_public = true;

-- ============================================================================
-- STYLE APPLICATIONS TABLE (logging/analytics)
-- ============================================================================

CREATE TABLE IF NOT EXISTS style_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  style_profile_id UUID REFERENCES style_profiles(id) ON DELETE SET NULL,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,

  -- Application configuration
  options JSONB NOT NULL DEFAULT '{
    "applyCaptions": true,
    "applyColorGrading": true,
    "applyPacing": false,
    "applyTextBehindSubject": true,
    "intensity": 1.0
  }',

  -- Result data
  result JSONB,
  status VARCHAR(50) DEFAULT 'pending',  -- pending, processing, completed, failed

  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for project history
CREATE INDEX IF NOT EXISTS idx_style_applications_project ON style_applications(project_id);

-- Index for user history
CREATE INDEX IF NOT EXISTS idx_style_applications_user ON style_applications(user_id);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

-- Enable RLS
ALTER TABLE style_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE style_applications ENABLE ROW LEVEL SECURITY;

-- Style Profiles: Users can view their own profiles and public ones
CREATE POLICY "Users can view own style profiles" ON style_profiles
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can view public style profiles" ON style_profiles
  FOR SELECT USING (is_public = true);

CREATE POLICY "Users can insert own style profiles" ON style_profiles
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own style profiles" ON style_profiles
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own style profiles" ON style_profiles
  FOR DELETE USING (auth.uid() = user_id);

-- Style Applications: Users can only manage their own applications
CREATE POLICY "Users can view own style applications" ON style_applications
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own style applications" ON style_applications
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own style applications" ON style_applications
  FOR UPDATE USING (auth.uid() = user_id);

-- ============================================================================
-- TRIGGER: Auto-update updated_at timestamp
-- ============================================================================

CREATE OR REPLACE FUNCTION update_style_profile_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER style_profiles_updated_at
  BEFORE UPDATE ON style_profiles
  FOR EACH ROW
  EXECUTE FUNCTION update_style_profile_updated_at();

-- ============================================================================
-- TRIGGER: Increment use_count when style is applied
-- ============================================================================

CREATE OR REPLACE FUNCTION increment_style_use_count()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status = 'completed' AND NEW.style_profile_id IS NOT NULL THEN
    UPDATE style_profiles
    SET use_count = use_count + 1
    WHERE id = NEW.style_profile_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER style_applications_increment_use
  AFTER INSERT OR UPDATE ON style_applications
  FOR EACH ROW
  EXECUTE FUNCTION increment_style_use_count();
