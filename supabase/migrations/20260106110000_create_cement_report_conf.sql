-- Create table for storing Cement Report Configuration per sample
CREATE TABLE IF NOT EXISTS public.cement_report_conf (
    id UUID DEFAULT extensions.uuid_generate_v4() PRIMARY KEY,
    sample_id UUID NOT NULL REFERENCES public.sample_definitions(id) ON DELETE CASCADE,
    hidden_param_codes TEXT[] DEFAULT '{}',
    moisture_sample_ids TEXT[] DEFAULT '{}', -- Store UUIDs of moisture samples (e.g. materials)
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by UUID REFERENCES auth.users(id),
    UNIQUE(sample_id)
);

-- Enable RLS
ALTER TABLE public.cement_report_conf ENABLE ROW LEVEL SECURITY;

-- Policies
CREATE POLICY "Enable read access for authenticated users" ON public.cement_report_conf
    FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY "Enable insert for authenticated users" ON public.cement_report_conf
    FOR INSERT
    TO authenticated
    WITH CHECK (true);

CREATE POLICY "Enable update for authenticated users" ON public.cement_report_conf
    FOR UPDATE
    TO authenticated
    USING (true)
    WITH CHECK (true);

-- Trigger for updated_at
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_timestamp
    BEFORE UPDATE ON public.cement_report_conf
    FOR EACH ROW
    EXECUTE PROCEDURE public.handle_updated_at();

-- Comment
COMMENT ON TABLE public.cement_report_conf IS 'Stores configuration for Mutu Semen report (hidden columns, extra moisture columns) per sample.';
