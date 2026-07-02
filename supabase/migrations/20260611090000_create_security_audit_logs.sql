CREATE TABLE IF NOT EXISTS public.security_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    actor_email TEXT,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT,
    metadata JSONB DEFAULT '{}'::jsonb,
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_audit_actor
    ON public.security_audit_logs(actor_user_id);

CREATE INDEX IF NOT EXISTS idx_security_audit_action
    ON public.security_audit_logs(action);

CREATE INDEX IF NOT EXISTS idx_security_audit_created_at
    ON public.security_audit_logs(created_at DESC);

ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read security audit logs" ON public.security_audit_logs;
CREATE POLICY "Admins can read security audit logs"
    ON public.security_audit_logs
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.user_profiles
            WHERE id = auth.uid()
              AND role IN ('admin', 'manager')
        )
    );

DROP POLICY IF EXISTS "Service role can insert security audit logs" ON public.security_audit_logs;
CREATE POLICY "Service role can insert security audit logs"
    ON public.security_audit_logs
    FOR INSERT
    TO service_role
    WITH CHECK (true);
