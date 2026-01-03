-- Create wuzapi_webhook_logs table
CREATE TABLE IF NOT EXISTS wuzapi_webhook_logs (
  id BIGSERIAL PRIMARY KEY,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  headers JSONB NOT NULL,
  body JSONB,
  raw_body TEXT
);

-- Enable RLS for wuzapi_webhook_logs
ALTER TABLE wuzapi_webhook_logs ENABLE ROW LEVEL SECURITY;

-- Policy for reading logs (admins only)
CREATE POLICY "Enable read access for admins" ON wuzapi_webhook_logs
  FOR SELECT USING (
    exists (
      select 1 from user_profiles
      where id = auth.uid() and role = 'admin'
    )
  );

-- Create lims_hourly_recipients table
CREATE TABLE IF NOT EXISTS lims_hourly_recipients (
  id BIGSERIAL PRIMARY KEY,
  phone_e164 TEXT NOT NULL, -- Format: 62812xxxxxxx (without +)
  enabled BOOLEAN NOT NULL DEFAULT true,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Enable RLS for lims_hourly_recipients
ALTER TABLE lims_hourly_recipients ENABLE ROW LEVEL SECURITY;

-- Policies for lims_hourly_recipients
CREATE POLICY "Enable read access for authenticated users" ON lims_hourly_recipients
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Enable write access for admins" ON lims_hourly_recipients
  FOR ALL USING (
    exists (
      select 1 from user_profiles
      where id = auth.uid() and role = 'admin'
    )
  );

-- Enable extensions (Skipping vault as it may not be available locally)
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
-- CREATE EXTENSION IF NOT EXISTS vault WITH SCHEMA extensions; -- Commented out due to compatibility issues

-- Trigger for updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
   NEW.updated_at = now(); 
   RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_lims_hourly_recipients_updated_at ON lims_hourly_recipients;

CREATE TRIGGER update_lims_hourly_recipients_updated_at
  BEFORE UPDATE ON lims_hourly_recipients
  FOR EACH ROW
  EXECUTE PROCEDURE update_updated_at_column();
