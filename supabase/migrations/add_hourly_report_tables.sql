-- Create hourly_report_templates table
CREATE TABLE hourly_report_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  plant_id UUID REFERENCES plants(id) ON DELETE CASCADE,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Create hourly_report_items table
CREATE TABLE hourly_report_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID REFERENCES hourly_report_templates(id) ON DELETE CASCADE,
  sample_id UUID REFERENCES sample_definitions(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  section_header TEXT,
  order_index INTEGER NOT NULL,
  parameters TEXT[], -- Array of parameter codes
  parameter_labels TEXT,
  show_estimasi_indeks BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Enable RLS
ALTER TABLE hourly_report_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE hourly_report_items ENABLE ROW LEVEL SECURITY;

-- Policies for hourly_report_templates
CREATE POLICY "Enable read access for authenticated users" ON hourly_report_templates
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Enable write access for admins and operators" ON hourly_report_templates
  FOR ALL USING (
    exists (
      select 1 from user_profiles
      where id = auth.uid() and role in ('admin', 'operator')
    )
  );

-- Policies for hourly_report_items
CREATE POLICY "Enable read access for authenticated users" ON hourly_report_items
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Enable write access for admins and operators" ON hourly_report_items
  FOR ALL USING (
    exists (
      select 1 from user_profiles
      where id = auth.uid() and role in ('admin', 'operator')
    )
  );

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
   NEW.updated_at = now(); 
   RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_hourly_report_templates_updated_at
  BEFORE UPDATE ON hourly_report_templates
  FOR EACH ROW
  EXECUTE PROCEDURE update_updated_at_column();
