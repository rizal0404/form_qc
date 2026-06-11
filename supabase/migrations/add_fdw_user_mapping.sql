-- Add user mapping for the 'authenticated' role to access 'neon_server'
-- This is required because the application (running as 'authenticated') triggers a write to the foreign table on 'neon_server'.

-- Replace the placeholders at deploy time with credentials from a secret manager.
-- Never commit real FDW/database credentials to source control.
CREATE USER MAPPING IF NOT EXISTS FOR authenticated SERVER neon_server 
OPTIONS (user 'REPLACE_WITH_NEON_USER', password 'REPLACE_WITH_NEON_PASSWORD');
