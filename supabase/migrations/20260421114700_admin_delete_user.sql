-- ============================================================================
-- Migration: Add Admin Delete User Function
-- Purpose: Allow admins to fully delete a user from auth.users
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_delete_user(target_user_id UUID)
RETURNS void
SECURITY DEFINER
SET search_path = public, auth
LANGUAGE plpgsql
AS $$
BEGIN
    -- 1. Check if the executing user is an admin
    IF NOT EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE id = auth.uid() AND role = 'admin'
    ) THEN
        RAISE EXCEPTION 'Unauthorized: Only admins can delete users';
    END IF;

    -- 2. Delete the user from auth.users (this will cascade to user_profiles)
    DELETE FROM auth.users WHERE id = target_user_id;
END;
$$;
