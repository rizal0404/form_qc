-- ============================================================================
-- Migration: Add User Login Tracking
-- Purpose: Track last login time and login history for all users
-- ============================================================================

-- 1. Add last_sign_in_at column to user_profiles
ALTER TABLE public.user_profiles 
ADD COLUMN IF NOT EXISTS last_sign_in_at TIMESTAMPTZ;

-- 2. Create user_login_history table
CREATE TABLE IF NOT EXISTS public.user_login_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    signed_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ip_address TEXT,
    user_agent TEXT,
    provider TEXT DEFAULT 'email',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create index for fast lookups by user
CREATE INDEX IF NOT EXISTS idx_login_history_user_id ON public.user_login_history(user_id);
CREATE INDEX IF NOT EXISTS idx_login_history_signed_in_at ON public.user_login_history(signed_in_at DESC);

-- 3. Enable RLS on login history table
ALTER TABLE public.user_login_history ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies for user_login_history
-- Admins can view all login history
CREATE POLICY "Admins can view all login history" ON public.user_login_history
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.user_profiles
            WHERE user_profiles.id = auth.uid()
            AND user_profiles.role = 'admin'
        )
    );

-- Users can view their own login history
CREATE POLICY "Users can view own login history" ON public.user_login_history
    FOR SELECT
    USING (user_id = auth.uid());

-- System can insert login records (via trigger)
CREATE POLICY "System can insert login records" ON public.user_login_history
    FOR INSERT
    WITH CHECK (true);

-- 5. Create trigger function to capture login events
CREATE OR REPLACE FUNCTION public.handle_auth_login()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
DECLARE
    v_user_id UUID;
    v_ip TEXT;
    v_user_agent TEXT;
    v_provider TEXT;
BEGIN
    -- Only process login events
    IF NEW.action NOT IN ('login', 'token_refreshed') THEN
        RETURN NEW;
    END IF;
    
    -- Skip token refresh for history logging (too noisy), but still update last_sign_in_at
    IF NEW.action = 'token_refreshed' THEN
        UPDATE public.user_profiles
        SET last_sign_in_at = NOW()
        WHERE id = NEW.user_id;
        RETURN NEW;
    END IF;
    
    -- Extract user ID from the audit log
    v_user_id := NEW.user_id;
    
    -- Extract metadata (may be in different formats depending on Supabase version)
    v_ip := COALESCE(
        NEW.ip_address,
        (NEW.payload->>'ip_address'),
        'unknown'
    );
    
    v_user_agent := COALESCE(
        (NEW.payload->>'user_agent'),
        (NEW.payload->'traits'->>'user_agent'),
        'unknown'
    );
    
    v_provider := COALESCE(
        (NEW.payload->>'provider'),
        (NEW.payload->'traits'->>'provider'),
        'email'
    );
    
    -- Update last_sign_in_at in user_profiles
    UPDATE public.user_profiles
    SET last_sign_in_at = NOW()
    WHERE id = v_user_id;
    
    -- Insert into login history
    INSERT INTO public.user_login_history (user_id, signed_in_at, ip_address, user_agent, provider)
    VALUES (v_user_id, NOW(), v_ip, v_user_agent, v_provider);
    
    RETURN NEW;
EXCEPTION
    WHEN OTHERS THEN
        -- Log error but don't fail the login
        RAISE WARNING 'handle_auth_login error: %', SQLERRM;
        RETURN NEW;
END;
$$;

-- 6. Create trigger on auth.audit_log_entries
-- Note: This requires the audit log to be enabled in your Supabase project
DROP TRIGGER IF EXISTS on_auth_login ON auth.audit_log_entries;
CREATE TRIGGER on_auth_login
    AFTER INSERT ON auth.audit_log_entries
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_auth_login();

-- 7. Backfill last_sign_in_at from auth.users for existing users
UPDATE public.user_profiles up
SET last_sign_in_at = au.last_sign_in_at
FROM auth.users au
WHERE up.id = au.id
AND up.last_sign_in_at IS NULL
AND au.last_sign_in_at IS NOT NULL;

-- 8. Grant necessary permissions
GRANT SELECT ON public.user_login_history TO authenticated;
GRANT INSERT ON public.user_login_history TO authenticated;

-- ============================================================================
-- Verification Query (run after migration to verify setup):
-- SELECT * FROM public.user_login_history ORDER BY signed_in_at DESC LIMIT 5;
-- SELECT id, full_name, last_sign_in_at FROM public.user_profiles;
-- ============================================================================
