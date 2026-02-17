-- Add user mapping for the 'authenticated' role to access 'neon_server'
-- This is required because the application (running as 'authenticated') triggers a write to the foreign table on 'neon_server'.

-- REPLACE 'REPLACE_WITH_NEON_USER' and 'REPLACE_WITH_NEON_PASSWORD' with actual credentials
CREATE USER MAPPING IF NOT EXISTS FOR authenticated SERVER neon_server 
OPTIONS (user 'neondb_owner', password 'npg_2SJLIKFyuh7A');
