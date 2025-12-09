# Recommended Code Fixes for Google Sheets Integration

## Fix 1: Enhanced Token Retrieval After OAuth
**File:** `services/api.ts`

### Problem:
`session?.provider_refresh_token` tidak selalu tersedia setelah OAuth callback.

### Solution:
```typescript
saveGoogleToken: async (refreshToken: string) => {
    try {
        // Get current session with retry
        let sessionData;
        let retries = 0;
        while (!sessionData?.session && retries < 3) {
            const { data } = await supabase.auth.getSession();
            sessionData = data;
            if (!sessionData?.session) {
                await new Promise(r => setTimeout(r, 500)); // Wait 500ms before retry
                retries++;
            }
        }
        
        if (!sessionData?.session) {
            throw new Error('Session not found. Please try signing in again.');
        }

        const accessToken = sessionData.session.access_token;
        const email = sessionData.session.user?.email;
        
        if (!accessToken) {
            throw new Error('Access token not found. Please refresh the page and try again.');
        }
        
        if (!email) {
            throw new Error('User email not found in session.');
        }

        // Validate refresh token format (basic check)
        if (!refreshToken || refreshToken.length < 50) {
            throw new Error('Invalid refresh token received from Google. Please try reconnecting.');
        }

        const { error } = await supabase.functions.invoke('set-google-token', {
            body: { refreshToken, accessToken, email }
        });
        
        if (error) {
            // More specific error messages
            if (error.message.includes('User not found')) {
                throw new Error('Your session has expired. Please sign in again.');
            }
            throw error;
        }
    } catch (error: any) {
        console.error('Token save error:', error);
        throw new Error(error.message || 'Failed to save Google connection.');
    }
},
```

---

## Fix 2: Enhanced OAuth Session Listener
**File:** `pages/Configuration.tsx`

### Problem:
Listener tidak reliably menangkap `provider_refresh_token`, dan tidak ada fallback.

### Solution:
```typescript
// NEW: Add helper to validate Google connection after OAuth
const validateGoogleConnection = async () => {
    try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return false;
        
        // Check if we have a stored refresh token
        const settings = await api.system.getGoogleSettings();
        return settings.connected;
    } catch (error) {
        console.error('Google connection validation failed:', error);
        return false;
    }
};

// In the useEffect that handles OAuth callback:
useEffect(() => {
    let isSubscribed = true;
    
    const handleAuthStateChange = async (event: string, session: any) => {
        if (!isSubscribed) return;
        
        // Case 1: Standard OAuth flow (user just signed in with Google)
        if (event === 'SIGNED_IN' && session?.provider_refresh_token) {
            try {
                await api.system.saveGoogleToken(session.provider_refresh_token);
                showMessage('success', 'Google Account connected successfully!');
                window.history.replaceState(null, '', window.location.pathname + '#config');
                setTimeout(() => fetchData(), 500);
            } catch (error: any) {
                showMessage('error', `Failed to save Google connection: ${error.message}`);
            }
        } 
        // Case 2: User was already signed in, just reconnected provider
        else if (event === 'TOKEN_REFRESHED') {
            // Try to save token if it exists in the session
            if (session?.provider?.refresh_token) {
                try {
                    await api.system.saveGoogleToken(session.provider.refresh_token);
                    showMessage('success', 'Google Account reconnected!');
                    fetchData();
                } catch (error: any) {
                    showMessage('error', `Reconnection failed: ${error.message}`);
                }
            }
        }
        // Case 3: Check if we're on config page after OAuth redirect
        else if (window.location.hash === '#config' && session?.user?.email) {
            // Verify if Google connection was successful
            const isConnected = await validateGoogleConnection();
            if (!isConnected && sessionEmail) {
                // Session exists, so check if OAuth just happened
                const settings = await api.system.getGoogleSettings();
                if (!settings.connected) {
                    // OAuth happened but token not saved - try to recover
                    console.warn('OAuth completed but token not saved. This may be a system issue.');
                    showMessage('error', 'Google connection may not be fully set up. Please try again.');
                }
            }
        }
        
        // Track session
        setSessionEmail(session?.user?.email || '');
    };
    
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
        (event, session) => handleAuthStateChange(event, session)
    );

    // Check on initial load if connection was successful
    fetchData();

    return () => {
        isSubscribed = false;
        subscription?.unsubscribe();
    };
}, [fetchData, showMessage]);
```

---

## Fix 3: Enhanced Google Token Refresh in Edge Function
**File:** `supabase/functions/set-google-token/index.ts`

### Problem:
Tidak ada error distinction untuk different failure modes.

### Solution:
```typescript
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1"

declare const Deno: any;

interface ErrorResponse {
    error: string;
    code: string;
    details?: string;
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // 1. Parse body with validation
    const body = await req.json();
    const { refreshToken, accessToken, email } = body;
    
    if (!refreshToken) {
        return sendError('MISSING_REFRESH_TOKEN', 'Refresh token not provided in the request body.');
    }
    
    if (!refreshToken.match(/^[a-zA-Z0-9_\-\.]+$/)) {
        return sendError('INVALID_TOKEN_FORMAT', 'Refresh token has invalid format.');
    }
    
    if (!accessToken) {
        return sendError('MISSING_ACCESS_TOKEN', 'Access token missing. Please sign in and try again.');
    }

    // 2. Verify user with timeout
    const userClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: `Bearer ${accessToken}` } } }
    );

    let user;
    try {
        // Add timeout to getUser
        const getPromise = userClient.auth.getUser();
        const timeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error('getUser timeout')), 5000)
        );
        
        const result = await Promise.race([getPromise, timeoutPromise]) as any;
        if (result.error) throw result.error;
        user = result.data?.user;
    } catch (error: any) {
        if (error.message.includes('timeout')) {
            return sendError('SESSION_TIMEOUT', 'Session verification timed out. Please try again.');
        }
        if (error.message.includes('Invalid')) {
            return sendError('INVALID_SESSION', 'Your session has expired. Please sign in again.');
        }
        return sendError('SESSION_ERROR', `Session verification failed: ${error.message}`);
    }
    
    if (!user) {
        return sendError('USER_NOT_FOUND', 'User account not found. Please sign in again.');
    }

    // 3. Create admin client
    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // 4. Prepare settings
    const settingsToSave = [
      { 
        key: 'google_refresh_token', 
        value: refreshToken,
        description: 'OAuth2 Refresh Token for Google API access.'
      },
      { 
        key: 'google_auth_email', 
        value: email || user.email,
        description: 'Email of the Google account connected for exports.'
      },
      {
        key: 'google_token_saved_at',
        value: new Date().toISOString(),
        description: 'Timestamp when Google token was last saved.'
      }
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
    return sendError('INTERNAL_ERROR', 'An unexpected error occurred. Please try again later.');
  }

  function sendError(code: string, message: string): Response {
    return new Response(JSON.stringify({ error: message, code }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: code === 'INVALID_SESSION' ? 401 : 
              code === 'MISSING_REFRESH_TOKEN' || code === 'MISSING_ACCESS_TOKEN' ? 400 : 500,
    });
  }
});
```

---

## Fix 4: Enhanced Google Sheets Export with Error Handling
**File:** `supabase/functions/export-to-sheets/index.ts`

### Problem:
- No distinction between different error types
- No retry logic for transient failures
- No validation of refresh token validity

### Solution:
```typescript
// Add at the top
interface TokenRefreshResult {
    access_token?: string;
    error?: string;
    error_description?: string;
}

// Add helper function for retry logic
async function fetchWithRetry(
    url: string, 
    options: RequestInit, 
    maxRetries = 3,
    backoffMs = 1000
): Promise<Response> {
    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            const response = await fetch(url, {
                ...options,
                signal: AbortSignal.timeout(10000) // 10 second timeout
            });
            
            // Handle rate limiting with retry
            if (response.status === 429) {
                const retryAfter = response.headers.get('retry-after') || String(backoffMs / 1000);
                const waitTime = parseInt(retryAfter) * 1000;
                console.warn(`Rate limited. Retrying after ${waitTime}ms`);
                
                if (attempt < maxRetries - 1) {
                    await new Promise(r => setTimeout(r, waitTime));
                    continue;
                }
                throw new Error(`Rate limited after ${maxRetries} attempts`);
            }
            
            // Other errors - don't retry on 4xx (except 429)
            if (response.status >= 400 && response.status < 500) {
                return response; // Let caller handle
            }
            
            // Retry on 5xx
            if (response.status >= 500 && attempt < maxRetries - 1) {
                await new Promise(r => setTimeout(r, backoffMs * Math.pow(2, attempt)));
                continue;
            }
            
            return response;
        } catch (error: any) {
            if (error.name === 'AbortError') {
                throw new Error('Request timeout. Google API is taking too long to respond.');
            }
            
            // Network error - retry
            if (attempt < maxRetries - 1) {
                console.warn(`Attempt ${attempt + 1} failed, retrying...`, error.message);
                await new Promise(r => setTimeout(r, backoffMs * Math.pow(2, attempt)));
                continue;
            }
            
            throw error;
        }
    }
    
    throw new Error('Max retries exceeded');
}

// Modify the token refresh part:
const tokenResponse = await fetchWithRetry(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
        client_id: Deno.env.get('GOOGLE_CLIENT_ID'),
        client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET'),
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
    }),
});

const tokenData: TokenRefreshResult = await tokenResponse.json();

// Enhanced error handling for token refresh
if (tokenData.error) {
    if (tokenData.error === 'invalid_grant') {
        // Token was revoked - need to reconnect
        const { error: logError } = await supabaseAdmin
            .from('app_settings')
            .upsert({ 
                key: 'google_token_error',
                value: 'Token revoked. Please reconnect your Google account.',
                description: 'Last error from Google API'
            });
        
        throw new Error(`Google authorization was revoked. Please go to System settings and reconnect your account.`);
    } else if (tokenData.error === 'invalid_client') {
        throw new Error(`Google API credentials are invalid. Please contact administrator.`);
    } else {
        throw new Error(`Google token refresh failed: ${tokenData.error_description || tokenData.error}`);
    }
}

if (!tokenData.access_token) {
    throw new Error('No access token received from Google. This may be a temporary service issue.');
}

const accessToken = tokenData.access_token;
```

---

## Fix 5: Enhanced Folder ID Validation
**File:** `components/configuration/System.tsx`

### Solution:
```typescript
// Add validation helper
const isValidGoogleFolderId = (id: string): { valid: boolean; error?: string } => {
    if (!id || id.trim().length === 0) {
        return { valid: false, error: 'Folder ID cannot be empty' };
    }
    
    // Google Drive folder IDs are 33 characters of alphanumeric, dashes, and underscores
    if (!/^[a-zA-Z0-9_-]{20,}$/.test(id.trim())) {
        return { 
            valid: false, 
            error: 'Folder ID must be at least 20 characters and contain only letters, numbers, dashes, and underscores' 
        };
    }
    
    return { valid: true };
};

// Modify handleSaveGoogleSettings:
const handleSaveGoogleSettings = async () => {
    const validation = isValidGoogleFolderId(folderId);
    
    if (!validation.valid) {
        showMessage('error', validation.error!);
        return;
    }
    
    try {
        // Test if folder exists by attempting to search for files in it
        // (This requires an authenticated Google API call which we can't do client-side,
        // so we'll rely on export function to validate)
        
        await api.system.updateGoogleFolderId(folderId.trim());
        showMessage('success', 'Google Drive Folder ID saved. You can now connect your account.');
        onRefresh();
    } catch (e: any) {
        showMessage('error', e.message);
    }
};

// Update the input field with live validation feedback:
{/* In JSX */}
<div className="flex gap-2">
    <input
        value={folderId}
        onChange={(e) => setFolderId(e.target.value)}
        className={`w-full border rounded-lg py-2 px-3 focus:ring-2 outline-none font-mono text-sm ${
            folderId && !isValidGoogleFolderId(folderId).valid 
                ? 'border-red-300 focus:ring-red-500'
                : 'border-gray-300 focus:ring-blue-500'
        }`}
        placeholder="e.g. 1a2b3c4d5e6f7g8h9i0j1a2b3c"
    />
    <button 
        onClick={handleSaveGoogleSettings}
        disabled={!folderId || !isValidGoogleFolderId(folderId).valid}
        className="bg-white border text-gray-600 px-4 rounded-lg hover:bg-gray-50 font-medium text-sm disabled:opacity-50 disabled:cursor-not-allowed"
    >
        Save
    </button>
</div>
{folderId && !isValidGoogleFolderId(folderId).valid && (
    <p className="text-xs text-red-600 mt-1 flex items-center gap-1">
        <AlertTriangle size={12} />
        {isValidGoogleFolderId(folderId).error}
    </p>
)}
```

---

## Fix 6: Add Google Connection Health Check
**File:** `services/api.ts` (new function in system service)

### Solution:
```typescript
system: {
    // ... existing functions ...
    
    // NEW: Health check for Google connection
    checkGoogleConnectionHealth: async (): Promise<{
        connected: boolean;
        email: string;
        folderIdSet: boolean;
        lastTokenSaveTime?: string;
        issues: string[];
    }> => {
        try {
            const { data, error } = await supabase
                .from('app_settings')
                .select('key, value')
                .in('key', [
                    'google_drive_folder_id',
                    'google_refresh_token',
                    'google_auth_email',
                    'google_token_saved_at',
                    'google_token_error'
                ]);

            if (error) throw error;

            const settings = data.reduce((acc, { key, value }) => {
                acc[key] = value;
                return acc;
            }, {} as Record<string, string>);

            const issues: string[] = [];
            
            if (!settings['google_drive_folder_id']) {
                issues.push('Google Drive folder not configured');
            }
            
            if (!settings['google_refresh_token']) {
                issues.push('Google account not connected');
            }
            
            if (settings['google_token_error']) {
                issues.push(`Last error: ${settings['google_token_error']}`);
            }

            return {
                connected: !!settings['google_refresh_token'],
                email: settings['google_auth_email'] || '',
                folderIdSet: !!settings['google_drive_folder_id'],
                lastTokenSaveTime: settings['google_token_saved_at'],
                issues
            };
        } catch (error) {
            return {
                connected: false,
                email: '',
                folderIdSet: false,
                issues: ['Unable to check Google connection health']
            };
        }
    }
}
```

---

## Implementation Priority

1. **HIGH (Do First):**
   - Fix 1: Enhanced Token Retrieval
   - Fix 2: Enhanced OAuth Listener
   - Fix 3: Enhanced Set-Google-Token Function

2. **MEDIUM (Do Second):**
   - Fix 4: Enhanced Export with Retry Logic
   - Fix 5: Folder ID Validation

3. **NICE-TO-HAVE:**
   - Fix 6: Health Check Function

