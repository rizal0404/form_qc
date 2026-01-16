-- =====================================================
-- RESTORE LOGS & SNAPSHOTS TABLES
-- =====================================================
-- Creates tables for restore logging and undo capability
-- =====================================================

-- Tabel untuk mencatat log restore
CREATE TABLE IF NOT EXISTS restore_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  restore_type TEXT, -- 'config' | 'data' | 'undo'
  source TEXT, -- 'cloud' | 'local'
  executed_at TIMESTAMPTZ DEFAULT NOW(),
  status TEXT, -- 'success' | 'error' | 'preview'
  records_restored INT,
  snapshot_id UUID, -- referensi ke snapshot yang dibuat
  message TEXT,
  restored_by UUID REFERENCES auth.users(id),
  duration_ms INT
);

-- Tabel untuk menyimpan snapshot sebelum restore (untuk undo)
CREATE TABLE IF NOT EXISTS restore_snapshots (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  snapshot_type TEXT, -- 'config' | 'data'
  created_at TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id),
  data JSONB, -- data yang di-backup sebelum restore
  tables_affected TEXT[], -- list tabel yang terdampak
  record_count INT,
  expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '7 days'),
  is_used BOOLEAN DEFAULT false -- apakah sudah digunakan untuk undo
);

-- Index untuk cleanup expired snapshots
CREATE INDEX IF NOT EXISTS idx_snapshots_expires ON restore_snapshots(expires_at);
CREATE INDEX IF NOT EXISTS idx_restore_logs_executed ON restore_logs(executed_at DESC);

-- RLS: Hanya admin yang bisa restore
ALTER TABLE restore_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE restore_snapshots ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if any
DROP POLICY IF EXISTS "Admin only restore_logs" ON restore_logs;
DROP POLICY IF EXISTS "Admin only restore_snapshots" ON restore_snapshots;

-- Create admin-only policies
CREATE POLICY "Admin only restore_logs" ON restore_logs
  FOR ALL USING (public.is_admin());
  
CREATE POLICY "Admin only restore_snapshots" ON restore_snapshots
  FOR ALL USING (public.is_admin());

-- Function to clean up expired snapshots (can be called by cron)
CREATE OR REPLACE FUNCTION cleanup_expired_snapshots()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM restore_snapshots
  WHERE expires_at < NOW()
  AND is_used = false;
  
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;
