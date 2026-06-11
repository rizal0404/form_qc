// @ts-nocheck
// Deploy with: supabase functions deploy set-google-token
// This function requires the SUPABASE_SERVICE_ROLE_KEY secret

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1"
import { buildCorsHeaders, requirePrivilegedAccess } from "../_shared/security.ts";

declare const Deno: any;

interface ErrorResponse {
    error: string;
    code: string;
    details?: string;
}

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
  }

  const access = await requirePrivilegedAccess(req, { roles: ['admin', 'manager'] });
  if (!access.ok) return access.response;

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !anonKey) {
      return sendError('MISSING_ENV', 'SUPABASE_URL or SUPABASE_ANON_KEY is not set.');
    }
    if (!serviceRoleKey) {
      return sendError('MISSING_SERVICE_ROLE_KEY', 'SUPABASE_SERVICE_ROLE_KEY is not set for this function.');
    }

    // 1. Parse body with validation
    const body = await req.json();
    const { refreshToken, accessToken, email } = body;
    
    if (!refreshToken) {
        return sendError('MISSING_REFRESH_TOKEN', 'Refresh token not provided in the request body.');
    }
    
    // FIX 3: Validate refresh token format (relaxed: allow slash and mixed chars, length >= 40)
    const isLikelyGoogleToken = refreshToken.length >= 40 && !/\s/.test(refreshToken);
    if (!isLikelyGoogleToken) {
        console.error('Invalid refresh token format or length', { length: refreshToken.length });
        return sendError('INVALID_TOKEN_FORMAT', 'Refresh token has invalid format.');
    }
    
    if (!accessToken) {
        return sendError('MISSING_ACCESS_TOKEN', 'Access token missing. Please sign in and try again.');
    }

    // 2. Verify user with timeout (use access token directly)
    const userClient = createClient(supabaseUrl, anonKey);

    let user;
    try {
        // FIX 3: Add timeout to getUser
        const getPromise = userClient.auth.getUser(accessToken);
        const timeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error('getUser timeout')), 5000)
        );
        
        const result = await Promise.race([getPromise, timeoutPromise]) as any;
        if (result.error) throw result.error;
        user = result.data?.user;
    } catch (error: any) {
        if (error.message?.includes('timeout')) {
            return sendError('SESSION_TIMEOUT', 'Session verification timed out. Please try again.');
        }
        if (error.message?.includes('Invalid')) {
            return sendError('INVALID_SESSION', 'Your session has expired. Please sign in again.');
        }
        return sendError('SESSION_ERROR', `Session verification failed: ${error.message || error}`);
    }
    
    if (!user) {
        return sendError('USER_NOT_FOUND', 'User account not found. Please sign in again.');
    }

    // 3. Create admin client
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // 4. Prepare settings
    const settingsToSave = [
      { key: 'google_refresh_token', value: refreshToken },
      { key: 'google_auth_email', value: email || user.email },
      { key: 'google_token_saved_at', value: new Date().toISOString() }
    ];

    // 5. Upsert with validation
    try {
        const { error: upsertError } = await adminClient
            .from('app_settings')
            .upsert(settingsToSave, { onConflict: 'key' });
            
        if (upsertError) {
            return sendError('DB_UPSERT_FAILED', `Database error: ${upsertError.message}`);
        }
    } catch (dbError: any) {
        console.error('DB error in set-google-token:', dbError);
        return sendError('DB_CONNECTION_ERROR', `Could not reach database: ${dbError.message}`);
    }

    return new Response(JSON.stringify({ 
        success: true, 
        message: "Google token saved successfully.",
        user_email: user.email
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error: any) {
    console.error("Unexpected error in set-google-token:", error);
    return sendError('INTERNAL_ERROR', `Unexpected error: ${error.message || error}`);
  }

  function sendError(code: string, message: string): Response {
    return new Response(JSON.stringify({ error: message, code }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: code === 'INVALID_SESSION' ? 401 : 
              code === 'MISSING_REFRESH_TOKEN' || code === 'MISSING_ACCESS_TOKEN' ? 400 : 500,
    });
  }
});
