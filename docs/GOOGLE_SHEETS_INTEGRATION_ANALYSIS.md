# Analisis Kritis: Kemungkinan Kegagalan Integrasi Google Sheets

## 🔍 Ringkasan Eksekutif
Terdapat **5 kritical issues** dan **8 potential issues** dalam alur Google Sheets OAuth dan token management yang dapat menyebabkan kegagalan integrasi.

---

## 🚨 CRITICAL ISSUES (Kemungkinan Tinggi)

### 1. **Missing Provider Refresh Token Handling** ⚠️ CRITICAL
**Location:** `components/configuration/System.tsx` (line 75-87) & `pages/Configuration.tsx` (line 100-105)

**Masalah:**
```typescript
// Di System.tsx:
const handleConnectGoogle = () => {
    supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
            scopes: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/spreadsheets',
            queryParams: {
                access_type: 'offline',
                prompt: 'consent',
            },
            redirectTo: window.location.href.split('#')[0] + '#config'
        },
    });
};

// Di Configuration.tsx listener:
if (event === 'SIGNED_IN' && session?.provider_refresh_token) {
    // ... save token
}
```

**Apa yang Salah:**
- Supabase hanya mengembalikan `provider_refresh_token` jika user melakukan **full OAuth flow** (tidak re-sign-in)
- Jika user sudah signed in sebelumnya dengan Supabase, `provider_refresh_token` mungkin **tidak tersedia** di session
- Google OAuth tidak selalu mengembalikan refresh token kecuali `access_type=offline` dan `prompt=consent` benar-benar dihormati

**Scenario Kegagalan:**
1. User sudah login ke app via Supabase (email/password)
2. User klik "Connect Google Account"
3. Google OAuth completes, tapi `session.provider_refresh_token` = `undefined`
4. `api.system.saveGoogleToken()` tidak dipanggil
5. Hanya akses token disimpan (jangka pendek), refresh token tidak ada
6. Dalam 1 jam, access token expired, export otomatis gagal

**Impact:** Exports akan berhenti setelah 1 jam tanpa warning

---

### 2. **No Session Validation in OAuth Flow**
**Location:** `services/api.ts` (line 244-250) - `saveGoogleToken()` function

**Masalah:**
```typescript
saveGoogleToken: async (refreshToken: string) => {
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    const email = sessionData.session?.user?.email;
    
    if (!accessToken || !email) {
        throw new Error('No active session. Please sign in before connecting Google.');
    }
    
    // ... invoke edge function
},
```

**Apa yang Salah:**
- `getSession()` adalah **async operation** tapi tidak ada error handling untuk network failures
- Jika `getSession()` gagal karena network, akses token bisa `null`
- Error message generic dan tidak informatif (user tidak tahu apakah session hangus atau network error)

**Scenario Kegagalan:**
1. User menunggu Google OAuth redirect (sambil network terhenti sebentar)
2. `getSession()` throws error atau returns null session
3. Function throws generic error
4. User tidak tahu harus melakukan apa

---

### 3. **Set-Google-Token Function: Access Token Verification Failure** 🔴
**Location:** `supabase/functions/set-google-token/index.ts` (line 23-31)

**Masalah:**
```typescript
const { data: { user }, error: userError } = await userClient.auth.getUser();
if (userError) throw userError;
if (!user) throw new Error("User not found.");
```

**Apa yang Salah:**
- Access token yang dikirim dari client bisa **expired atau invalid** saat edge function dipanggil
- Jika token expired, `auth.getUser()` akan fail dengan `userError`, tapi error message tidak jelas
- Tidak ada retry mechanism untuk token refresh

**Scenario Kegagalan:**
1. OAuth flow berjalan lama (network lambat)
2. Access token sudah near-expiry saat dipanggil edge function
3. `auth.getUser()` gagal
4. Error: `"User not found"` atau `"Invalid token"`
5. Refresh token tidak pernah disimpan

---

### 4. **Token Already Expired Before Being Used**
**Location:** `supabase/functions/export-to-sheets/index.ts` (line 8-32)

**Masalah:**
```typescript
// Dalam export function:
const refreshToken = config.google_refresh_token;
const folderId = config.google_drive_folder_id;

if (!refreshToken || !folderId) {
    return new Response(JSON.stringify({ message: 'Google Sheets integration is not configured.' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
}

// Refresh Google Access Token
const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
        client_id: Deno.env.get('GOOGLE_CLIENT_ID'),
        client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET'),
        refresh_token: refreshToken,  // <-- Apakah ini valid?
        grant_type: 'refresh_token',
    }),
});

const tokenData = await tokenResponse.json();
if (!tokenData.access_token) {
    throw new Error('Failed to refresh Google access token.');
}
```

**Apa yang Salah:**
- Refresh token bisa sudah revoked (user menghapus permission di Google Account settings)
- Tidak ada distinction antara "revoked" vs "network error"
- Jika refresh token invalid, Google returns `invalid_grant` error tapi app throws generic message

**Scenario Kegagalan:**
1. User connects Google, token tersimpan
2. User pergi ke Google Account settings, revoke CemLab app
3. Archiver runs, tries to use refresh token
4. Google returns `invalid_grant`
5. Error logged: `"Failed to refresh Google access token"` (user tidak tahu harus disconnect & reconnect)

---

### 5. **Race Condition: Token Not Saved When OAuth Completes**
**Location:** `pages/Configuration.tsx` (line 95-115)

**Masalah:**
```typescript
const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === 'SIGNED_IN' && session?.provider_refresh_token) {
        try {
            await api.system.saveGoogleToken(session.provider_refresh_token);
            // ... success
        } catch (error: any) {
            showMessage('error', 'Failed to save Google connection: ' + error.message);
        }
    }
    // ...
});
```

**Apa yang Salah:**
- Event listener bergantung pada `session?.provider_refresh_token` yang mungkin **tidak selalu tersedia**
- Jika user mengklik "Connect Google" tapi kemudian langsung pergi, listener mungkin belum teresolve
- Tidak ada fallback untuk mengecek refresh token dari auth session setelah page load

**Scenario Kegagalan:**
1. User klik "Connect Google Account"
2. Google OAuth completes, redirect ke `#config`
3. Component unmounts/remounts
4. Listener mungkin tidak catching event atau `provider_refresh_token` undefined
5. User pikir sudah connected (folder ID saved), padahal refresh token not saved

---

## ⚠️ POTENTIAL ISSUES (Kemungkinan Sedang)

### 6. **Missing Environment Variables in Edge Function**
**Location:** `supabase/functions/export-to-sheets/index.ts`

**Masalah:**
```typescript
body: JSON.stringify({
    client_id: Deno.env.get('GOOGLE_CLIENT_ID'),      // Bisa undefined
    client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET'),  // Bisa undefined
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
}),
```

**Impact:**
- Jika `GOOGLE_CLIENT_ID` atau `GOOGLE_CLIENT_SECRET` tidak di-set di Supabase secrets, request ke Google API akan fail
- Error akan: `"Failed to refresh Google access token"` tanpa hints yang secrets tidak tersedia

**Fix Check:**
```bash
supabase secrets list
# Harus ada:
# GOOGLE_CLIENT_ID=xxx
# GOOGLE_CLIENT_SECRET=xxx
# SUPABASE_SERVICE_ROLE_KEY=xxx
```

---

### 7. **Folder ID Validation Too Lenient**
**Location:** `components/configuration/System.tsx` (line 126)

**Masalah:**
```typescript
if (!folderId || folderId.length < 10) {
    showMessage('error', 'Please enter a valid Google Drive Folder ID.');
    return;
}
```

**Apa yang Salah:**
- Validation hanya `length < 10`, tidak validate format Google Drive Folder ID
- User bisa input random string 10+ chars
- Error hanya muncul saat saving, bukan saat export (biar terlambat)

**Scenario Kegagalan:**
1. User input "abcdefghij1234" as folder ID (10+ chars, lolos validasi)
2. System saves it
3. Export function runs, tries to create file in "abcdefghij1234"
4. Google API returns 404 "Folder not found"
5. Export fails silently (atau logged tapi user tidak aware)

---

### 8. **No Retry Logic for Transient Failures**
**Location:** `supabase/functions/export-to-sheets/index.ts` (seluruh file)

**Masalah:**
- Tidak ada retry untuk:
  - Network timeout ke Google API
  - Rate limiting (429 Too Many Requests)
  - Temporary service unavailability (5xx errors)

**Scenario Kegagalan:**
1. Google Sheets API temporarily down
2. Export function fails
3. Archiver job tidak retry
4. Data loss mungkin terjadi (jika archiver deletes records sebelum confirm export success)

---

### 9. **Redirect URL Hardcoding & Hash-Based Routing Issues**
**Location:** `components/configuration/System.tsx` (line 85)

**Masalah:**
```typescript
redirectTo: window.location.href.split('#')[0] + '#config'
```

**Apa yang Salah:**
- Jika app tidak hosting di root path, redirect bisa invalid
- Contoh: jika app di `cemlab.com/app/`, maka redirect akan ke `cemlab.com/app/#config`
- Tapi Google OAuth configured untuk `cemlab.com/app/` saja (tanpa hash)
- OAuth provider validation mungkin fail

**Scenario Kegagalan:**
1. App di production path (not root)
2. User klik "Connect Google"
3. Google OAuth flow complete
4. Redirect fails karena mismatch URL
5. User stuck di Google authorization page

---

### 10. **No Handling for Revoked Google Permissions**
**Location:** `supabase/functions/export-to-sheets/index.ts`

**Masalah:**
- Jika Google returns `invalid_grant` (token revoked), app throws generic error
- User tidak tahu harus disconnect & reconnect Google

**Error Response:**
```json
{
    "error": "invalid_grant",
    "error_description": "Token has been revoked."
}
```

Tapi app shows: `"Failed to refresh Google access token."` (not actionable)

---

### 11. **Missing Rate Limit Handling for Google Drive API**
**Location:** `supabase/functions/export-to-sheets/index.ts` (line 47-53)

**Masalah:**
```typescript
const searchRes = await fetch(searchUrl, { headers: authHeader });
const searchData = await searchRes.json();
// No check for 429 (Too Many Requests) atau 403 (Quota exceeded)
```

**Scenario Kegagalan:**
- Jika multiple instances export sekaligus, Google rate limit triggered
- App akan fail dengan confusing error

---

### 12. **No Timeout Configuration for Long-Running Export**
**Location:** `supabase/functions/export-to-sheets/index.ts` (entire function)

**Masalah:**
- Jika large dataset atau slow network, fetch operations mungkin timeout
- Default timeout untuk Supabase functions adalah **10 detik**
- Export large records bisa exceed ini

**Scenario Kegagalan:**
1. 10,000 records akan di-export
2. Process sudah 8 detik, masih belum selesai
3. Function timeout
4. Export half-completed, data inconsistent

---

## 📋 Recommended Checks & Fixes

### **Immediate Actions (Critical):**

1. **Add Refresh Token Validation After OAuth:**
```typescript
// Di Configuration.tsx listener, tambah fallback:
const refreshToken = session?.provider_refresh_token || 
                    session?.provider?.refresh_token; // Some variations
                    
// Atau explicitly get dari Supabase auth provider
const { data: { user } } = await supabase.auth.getUser();
const accessToken = user?.appMetadata?.provider?.access_token;
```

2. **Add Token Expiry Checks:**
```typescript
// Before using refresh token, check apakah valid atau revoked
// Implement heartbeat check untuk validate Google connection
```

3. **Enhance Error Handling in Edge Functions:**
```typescript
if (tokenData.error === 'invalid_grant') {
    return new Response(JSON.stringify({ 
        error: 'Google authorization revoked. Please reconnect your account.',
        code: 'GOOGLE_REVOKED'
    }), { status: 401 });
}
```

4. **Add Folder ID Format Validation:**
```typescript
// Validate Google Drive Folder ID format
const FOLDER_ID_PATTERN = /^[a-zA-Z0-9_-]{20,}$/;
if (!FOLDER_ID_PATTERN.test(folderId)) {
    throw new Error('Invalid Google Drive Folder ID format');
}
```

5. **Add Retry Logic dengan Exponential Backoff:**
```typescript
async function fetchWithRetry(url, options, maxRetries = 3) {
    for (let i = 0; i < maxRetries; i++) {
        try {
            const response = await fetch(url, options);
            if (response.status === 429) {
                const backoff = Math.pow(2, i) * 1000;
                await new Promise(r => setTimeout(r, backoff));
                continue;
            }
            return response;
        } catch (error) {
            if (i === maxRetries - 1) throw error;
        }
    }
}
```

---

## 📊 Summary Table

| Issue | Severity | Likelihood | Impact | Workaround |
|-------|----------|-----------|--------|-----------|
| Missing provider_refresh_token | CRITICAL | HIGH | No refresh token → exports fail in 1h | Check session._refreshToken after OAuth |
| No session validation | CRITICAL | HIGH | Generic error, user confused | Add try-catch + detailed errors |
| Access token verification failure | CRITICAL | HIGH | Refresh token not saved | Implement token validation |
| Expired refresh token usage | CRITICAL | MEDIUM | exports fail silently | Check google_auth_error table |
| Token not saved on OAuth | CRITICAL | MEDIUM | User thinks connected but not | Use fallback mechanisms |
| Missing env vars | HIGH | MEDIUM | Google API fails | Verify secrets before deploy |
| Lenient folder ID validation | MEDIUM | LOW | Invalid folder ID accepted | Tighten validation regex |
| No retry logic | MEDIUM | HIGH | Transient failures = permanent loss | Implement exponential backoff |
| Redirect URL issues | MEDIUM | LOW | OAuth stuck on redirect | Test with actual deployment URL |
| Revoked permissions not handled | MEDIUM | MEDIUM | Unclear error, no action path | Detect invalid_grant specifically |
| Rate limiting unhandled | LOW | MEDIUM | Failure with > 100/exports | Implement queue + backoff |
| Function timeout | LOW | MEDIUM | Large exports fail | Chunk data + pagination |

---

## 🔧 Testing Checklist

- [ ] Test OAuth flow fresh (not pre-signed in)
- [ ] Test OAuth flow when already signed in
- [ ] Test with slow network (simulate 5+ second delay)
- [ ] Test with revoked Google permission
- [ ] Test with invalid folder ID
- [ ] Test with missing GOOGLE_CLIENT_ID secret
- [ ] Test export with 1000+ records
- [ ] Test rapid reconnect/disconnect Google
- [ ] Test redirect URL at production domain
- [ ] Test with offline network during OAuth

