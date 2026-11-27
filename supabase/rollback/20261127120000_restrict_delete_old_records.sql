-- Disable RPC access for application roles while retaining the internal admin check.
-- Reapply the forward migration to reopen the admin workflow.
BEGIN;

REVOKE ALL ON FUNCTION public.delete_old_records(TIMESTAMPTZ, UUID)
    FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
