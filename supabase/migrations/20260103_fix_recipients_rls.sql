-- Fix RLS policies for lims_hourly_recipients to allow DELETE
-- The FOR ALL policy should work, but adding explicit policies for safety

-- Drop existing policies
DROP POLICY IF EXISTS "Enable write access for admins" ON lims_hourly_recipients;

-- Recreate with explicit INSERT, UPDATE, DELETE policies
CREATE POLICY "Enable insert for admins" ON lims_hourly_recipients
  FOR INSERT WITH CHECK (
    exists (
      select 1 from user_profiles
      where id = auth.uid() and role in ('admin', 'superadmin')
    )
  );

CREATE POLICY "Enable update for admins" ON lims_hourly_recipients
  FOR UPDATE USING (
    exists (
      select 1 from user_profiles
      where id = auth.uid() and role in ('admin', 'superadmin')
    )
  );

CREATE POLICY "Enable delete for admins" ON lims_hourly_recipients
  FOR DELETE USING (
    exists (
      select 1 from user_profiles
      where id = auth.uid() and role in ('admin', 'superadmin')
    )
  );
