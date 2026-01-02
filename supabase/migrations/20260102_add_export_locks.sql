-- Migration: Add export_run_locks table for concurrency control
-- Used by export-daily-report edge function

CREATE TABLE IF NOT EXISTS export_run_locks (
    plant_id uuid NOT NULL,
    target_date date NOT NULL,
    phase text NOT NULL,
    started_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (plant_id, target_date, phase)
);

-- Enable RLS
ALTER TABLE export_run_locks ENABLE ROW LEVEL SECURITY;

-- Grant access to service_role (Edge Functions usually run as service_role, or authenticated)
GRANT ALL ON export_run_locks TO service_role;
GRANT ALL ON export_run_locks TO postgres;
GRANT ALL ON export_run_locks TO authenticated;

-- Policies (Optional if using service_role, but good practice)
CREATE POLICY "Enable insert for authenticated users" ON export_run_locks
    FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Enable select for authenticated users" ON export_run_locks
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Enable delete for authenticated users" ON export_run_locks
    FOR DELETE TO authenticated USING (true);

COMMENT ON TABLE export_run_locks IS 'Locks to prevent overlapping execution of daily report exports';
