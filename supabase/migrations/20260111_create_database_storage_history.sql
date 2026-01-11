-- Create table for tracking database storage history
CREATE TABLE IF NOT EXISTS public.database_storage_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    service TEXT NOT NULL, -- 'supabase' or 'neon'
    size_bytes BIGINT NOT NULL,
    recorded_date DATE DEFAULT CURRENT_DATE NOT NULL
);

-- Index for faster queries
CREATE INDEX IF NOT EXISTS idx_db_storage_history_date ON public.database_storage_history(recorded_date);
CREATE INDEX IF NOT EXISTS idx_db_storage_history_service ON public.database_storage_history(service);

-- Unique constraint to prevent multiple entries per day per service
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'unique_service_date') THEN
        ALTER TABLE public.database_storage_history ADD CONSTRAINT unique_service_date UNIQUE (service, recorded_date);
    END IF;
END $$;

-- Enable RLS
ALTER TABLE public.database_storage_history ENABLE ROW LEVEL SECURITY;

-- Allow read for all authenticated users
CREATE POLICY "Allow read for all" ON public.database_storage_history FOR SELECT TO authenticated USING (true);

-- Allow service role to insert/update
CREATE POLICY "Allow service role insert" ON public.database_storage_history FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "Allow service role update" ON public.database_storage_history FOR UPDATE TO service_role USING (true);
