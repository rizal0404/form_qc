-- ============================================================================
-- Migration: Fix Login Tracking Trigger
-- Purpose: Switch login trigger from auth.audit_log_entries to auth.users
-- ============================================================================

-- 1. Drop the old trigger on audit_log_entries
DROP TRIGGER IF EXISTS on_auth_login ON auth.audit_log_entries;

-- 2. Create the new trigger function
CREATE OR REPLACE FUNCTION public.track_user_login()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
BEGIN
    -- Update last_sign_in_at in user_profiles
    UPDATE public.user_profiles
    SET last_sign_in_at = NEW.last_sign_in_at
    WHERE id = NEW.id;
    
    -- Insert into login history
    INSERT INTO public.user_login_history (user_id, signed_in_at, ip_address, user_agent, provider)
    VALUES (
        NEW.id, 
        NEW.last_sign_in_at, 
        'unknown', 
        'unknown', 
        COALESCE(NEW.raw_app_meta_data->>'provider', 'email')
    );
    
    RETURN NEW;
EXCEPTION
    WHEN OTHERS THEN
        RAISE WARNING 'track_user_login error: %', SQLERRM;
        RETURN NEW;
END;
$$;

-- 3. Create trigger on auth.users
DROP TRIGGER IF EXISTS on_auth_user_login ON auth.users;
CREATE TRIGGER on_auth_user_login
    AFTER UPDATE OF last_sign_in_at ON auth.users
    FOR EACH ROW
    WHEN (OLD.last_sign_in_at IS DISTINCT FROM NEW.last_sign_in_at AND NEW.last_sign_in_at IS NOT NULL)
    EXECUTE FUNCTION public.track_user_login();
