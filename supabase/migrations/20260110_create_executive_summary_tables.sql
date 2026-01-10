-- Create executive_report_config table
CREATE TABLE IF NOT EXISTS public.executive_report_config (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    plant_id uuid REFERENCES public.plants(id) ON DELETE CASCADE,
    section text NOT NULL CHECK (section IN ('rawmeal', 'kilnfeed', 'clinker', 'cement')),
    chart_parameter_ids uuid[] DEFAULT '{}',
    summary_parameter_ids uuid[] DEFAULT '{}',
    qaf_parameter_ids uuid[] DEFAULT '{}',
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now(),
    UNIQUE(plant_id, section)
);

-- Create executive_report_notes table
CREATE TABLE IF NOT EXISTS public.executive_report_notes (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    date date NOT NULL,
    section text NOT NULL CHECK (section IN ('rawmeal', 'kilnfeed', 'clinker', 'cement')),
    plant_id uuid REFERENCES public.plants(id) ON DELETE CASCADE,
    content text,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now(),
    updated_by uuid REFERENCES auth.users(id),
    UNIQUE(plant_id, date, section)
);

-- RLS Policies for executive_report_config
ALTER TABLE public.executive_report_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read access to executive_report_config"
    ON public.executive_report_config FOR SELECT
    USING (true);

CREATE POLICY "Allow admin/editor write access to executive_report_config"
    ON public.executive_report_config FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.user_profiles
            WHERE user_profiles.id = auth.uid()
            AND user_profiles.role IN ('admin', 'editor', 'analyst')
        )
    );

-- RLS Policies for executive_report_notes
ALTER TABLE public.executive_report_notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read access to executive_report_notes"
    ON public.executive_report_notes FOR SELECT
    USING (true);

CREATE POLICY "Allow authorized users to write executive_report_notes"
    ON public.executive_report_notes FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.user_profiles
            WHERE user_profiles.id = auth.uid()
            AND user_profiles.role IN ('admin', 'editor', 'analyst', 'operator')
        )
    );
