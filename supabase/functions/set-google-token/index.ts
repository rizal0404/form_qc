// Deploy with: supabase functions deploy set-google-token --no-verify-jwt
// This function requires the SUPABASE_SERVICE_ROLE_KEY secret

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1"

declare const Deno: any;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // 1. Create a Supabase client with the user's auth header to verify the user
    const userClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } }
    );

    // 2. Get user data to ensure the request is from an authenticated user
    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError) throw userError;
    if (!user) throw new Error("User not found.");

    // 3. Get the refresh token from the request body
    const { refreshToken } = await req.json();
    if (!refreshToken) throw new Error("Refresh token not provided in the request body.");

    // 4. Create an admin client to bypass RLS and write to app_settings
    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // 5. Prepare the settings to be saved
    const settingsToSave = [
      { 
        key: 'google_refresh_token', 
        value: refreshToken,
        description: 'OAuth2 Refresh Token for Google API access.'
      },
      { 
        key: 'google_auth_email', 
        value: user.email,
        description: 'Email of the Google account connected for exports.'
      }
    ];

    // 6. Upsert settings into the database
    const { error: upsertError } = await adminClient.from('app_settings').upsert(settingsToSave);
    if (upsertError) throw upsertError;

    return new Response(JSON.stringify({ success: true, message: "Google token saved." }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error("Error in set-google-token function:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    });
  }
});