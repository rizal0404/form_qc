-- Migration: Convert archiving system to redundant backup storage
-- This migration:
-- 1. Renames archiving_logs to backup_sync_logs
-- 2. Adds last_backup_sync tracking to app_settings
-- 3. Adds updated_at column to analysis_records for incremental sync
-- 4. Creates trigger to auto-update updated_at

-- 1. Rename archiving_logs to backup_sync_logs
ALTER TABLE IF EXISTS archiving_logs RENAME TO backup_sync_logs;

-- 2. Remove retention_days setting (no longer needed for auto-deletion)
-- Keep it for reference but add new backup sync tracking
INSERT INTO app_settings (key, value) 
VALUES ('last_backup_sync', '1970-01-01T00:00:00Z')
ON CONFLICT (key) DO NOTHING;

-- 3. Add updated_at column to analysis_records if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'analysis_records' AND column_name = 'updated_at'
    ) THEN
        ALTER TABLE analysis_records ADD COLUMN updated_at TIMESTAMPTZ DEFAULT NOW();
    END IF;
END $$;

-- 4. Add updated_at columns to sample_definitions and parameters for incremental sync
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'sample_definitions' AND column_name = 'updated_at'
    ) THEN
        ALTER TABLE sample_definitions ADD COLUMN updated_at TIMESTAMPTZ DEFAULT NOW();
    END IF;
    
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'parameters' AND column_name = 'updated_at'
    ) THEN
        ALTER TABLE parameters ADD COLUMN updated_at TIMESTAMPTZ DEFAULT NOW();
    END IF;
END $$;

-- 5. Create trigger function to auto-update updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE 'plpgsql';

-- 6. Create triggers for all tables that need updated_at tracking
DROP TRIGGER IF EXISTS update_analysis_records_updated_at ON analysis_records;
CREATE TRIGGER update_analysis_records_updated_at
    BEFORE UPDATE ON analysis_records
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_sample_definitions_updated_at ON sample_definitions;
CREATE TRIGGER update_sample_definitions_updated_at
    BEFORE UPDATE ON sample_definitions
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_parameters_updated_at ON parameters;
CREATE TRIGGER update_parameters_updated_at
    BEFORE UPDATE ON parameters
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- 7. Create RPC function for manual data cleanup
CREATE OR REPLACE FUNCTION delete_old_records(
    p_before_date TIMESTAMPTZ,
    p_sample_id UUID DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    IF p_sample_id IS NOT NULL THEN
        DELETE FROM analysis_records
        WHERE scheduled_time < p_before_date
        AND sample_definition_id = p_sample_id;
    ELSE
        DELETE FROM analysis_records
        WHERE scheduled_time < p_before_date;
    END IF;
    
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    
    RETURN json_build_object(
        'success', true,
        'deleted_count', deleted_count,
        'before_date', p_before_date,
        'sample_id', p_sample_id
    );
END;
$$;

-- 8. Grant execute permission on the RPC function
GRANT EXECUTE ON FUNCTION delete_old_records(TIMESTAMPTZ, UUID) TO authenticated;

-- 9. Update RLS policies for backup_sync_logs (renamed from archiving_logs)
DROP POLICY IF EXISTS "Authenticated users can read archiving_logs" ON backup_sync_logs;
DROP POLICY IF EXISTS "Service role can insert archiving_logs" ON backup_sync_logs;
DROP POLICY IF EXISTS "Admins can manage archiving_logs" ON backup_sync_logs;

CREATE POLICY "Authenticated users can read backup_sync_logs" ON backup_sync_logs
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Service role can insert backup_sync_logs" ON backup_sync_logs
    FOR INSERT TO service_role WITH CHECK (true);

CREATE POLICY "Admins can manage backup_sync_logs" ON backup_sync_logs
    FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM user_roles 
            WHERE user_id = auth.uid() AND role = 'admin'
        )
    );
