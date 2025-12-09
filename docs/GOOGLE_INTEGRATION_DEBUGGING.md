# Google Sheets Integration - Flow Diagram & Debugging Guide

## 📊 Complete OAuth Flow Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                    GOOGLE SHEETS INTEGRATION FLOW                │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────┐
│  User clicks    │
│  "Connect       │
│   Google"       │
└────────┬────────┘
         │
         ▼
┌────────────────────────────────────────┐     ⚠️ FAILURE POINT 1:
│  System.tsx:                           │     Missing folder ID
│  handleConnectGoogle()                 │
│  Checks: isFolderIdSaved?              │◄────────────┐
│         (folderId.length > 5)          │             │
└────────┬───────────────────────────────┘             │
         │ ✅ Folder ID saved                         │
         ▼                                            │
┌────────────────────────────────────────────┐       │
│  supabase.auth.signInWithOAuth({           │       │
│    provider: 'google'                      │       │
│    scopes: [                               │       │
│      'https://www.googleapis.com/auth/     │       │
│        drive.file',                        │       │
│      'https://www.googleapis.com/auth/     │       │
│        spreadsheets'                       │       │
│    ]                                       │       │
│    queryParams: {                          │       │
│      access_type: 'offline',               │       │
│      prompt: 'consent'  ◄────────────────────────┐ │
│    }                                       │     │ │
│    redirectTo: '#config'                   │     │ │
│  })                                        │     │ │
└────────┬─────────────────────────────────┘     │ │
         │                                       │ │
         ▼                                       │ │
┌──────────────────────────────────────────┐    │ │
│  Google OAuth Authorization Server        │    │ │
│  - User logs in with Google               │    │ │
│  - User grants permissions                │    │ │
│  - Generates:                             │    │ │
│    • access_token (1 hour)                │    │ │
│    • refresh_token (long-lived) ◄─────────────┘ │
│    • id_token                             │      │
└────────┬───────────────────────────────┘      │
         │                                      │
         ▼                                      │
┌──────────────────────────────────────────┐   │
│  Browser receives OAuth callback          │   │
│  Supabase auth.getSession() triggers      │   │
│  (or onAuthStateChange fires)             │   │
│                                            │   │
│  ⚠️ FAILURE POINT 2:                      │   │
│  session.provider_refresh_token may be    │   │
│  UNDEFINED or NULL                        │◄──┴─ No 'prompt=consent'?
│                                            │     Session already exists?
└────────┬───────────────────────────────┘
         │
         ▼ ✅ provider_refresh_token exists
┌────────────────────────────────────────────────┐
│  Configuration.tsx:                            │
│  Auth state change listener catches:           │
│  event === 'SIGNED_IN' &&                      │
│  session?.provider_refresh_token exists?       │
│                                                │
│  ⚠️ FAILURE POINT 3:                          │
│  Listener may not execute (race condition)     │
│  or token not captured                         │
└────────┬───────────────────────────────────┘
         │
         ▼
┌────────────────────────────────────────────────┐
│  api.system.saveGoogleToken(refreshToken)      │
│                                                │
│  1. Get current session                        │
│  2. Extract accessToken from session           │
│     ⚠️ FAILURE POINT 4:                        │
│     accessToken might be expired               │
│  3. Extract email from session                 │
│  4. Invoke edge function                       │
└────────┬───────────────────────────────────┘
         │
         ▼
┌────────────────────────────────────────────────────┐
│  Supabase Function: set-google-token (Edge Func)   │
│                                                    │
│  Receives: { refreshToken, accessToken, email }   │
│                                                    │
│  1. Parse & validate tokens                       │
│     ⚠️ FAILURE POINT 5:                           │
│     refreshToken format invalid?                  │
│  2. Create client with accessToken                │
│  3. Call userClient.auth.getUser()                │
│     ⚠️ FAILURE POINT 6:                           │
│     accessToken expired/invalid?                  │
│  4. Save to app_settings table:                   │
│     - google_refresh_token ◄────────────────────────┐
│     - google_auth_email                         │   │ Critical!
│  5. Return success                              │   │
└────────┬──────────────────────────────────────┘   │
         │                                           │
         ▼ ✅ Token saved to Supabase                │
┌───────────────────────────────────┐               │
│ Configuration.tsx listener         │               │
│ Updates UI: "Connected as [email]" │               │
│ Calls fetchData()                  │               │
│ Refreshes googleSettings state     │               │
└───────────────────────────────────┘               │
                                                    │
════════════════════════════════════════════════════════

Later: Export Flow
════════════════════════════════════════════════════════

┌────────────────────────────────────────┐
│  Archiver (scheduled or manual trigger) │
│  Calls api.system.runManualArchiver()   │
└────────┬─────────────────────────────┘
         │
         ▼
┌────────────────────────────────────────────────┐
│  Supabase Function: export-to-sheets            │
│                                                │
│  1. Fetch settings from app_settings:          │
│     - google_refresh_token                     │
│     - google_drive_folder_id                   │
│     ⚠️ FAILURE POINT 7:                        │
│     Token not found or folder ID missing       │
│  2. Refresh Google access token using:         │
│     POST to oauth2.googleapis.com/token        │
│     {                                          │
│       client_id: GOOGLE_CLIENT_ID              │
│       client_secret: GOOGLE_CLIENT_SECRET      │
│       refresh_token: [saved token]             │
│       grant_type: 'refresh_token'              │
│     }                                          │
│     ⚠️ FAILURE POINT 8:                        │
│     invalid_grant (token revoked)              │
│     invalid_client (bad credentials)           │
│     network timeout                            │
└────────┬─────────────────────────────────────┘
         │
         ▼ ✅ Got access_token from Google
┌──────────────────────────────────────────┐
│  Search for existing spreadsheet in      │
│  google_drive_folder_id with name        │
│  "December-2024"                         │
│  (current month-year)                    │
│                                           │
│  ⚠️ FAILURE POINT 9:                      │
│  Folder ID invalid/not found              │
│  Rate limit on Google Drive API           │
└────────┬──────────────────────────────┘
         │
    ┌────┴─────────────────┐
    │                      │
    ▼ No sheet found       ▼ Sheet found
    │                      │
    ├─ Create new          └─ Append to
    │  spreadsheet            existing sheet
    │                    
    ├─ Move to folder
    │  using folderId
    │
    └─ Mark isNewSheet=true
         │
         ▼
┌──────────────────────────────────────┐
│  Fetch data from Supabase:            │
│  - analysis_records (last 24h)        │
│  - sample_definitions                 │
│  - parameters                         │
└────────┬──────────────────────────────┘
         │
         ▼
┌──────────────────────────────────────┐
│  Format data for Google Sheets:       │
│  - Headers: [Timestamp, Sample,       │
│              Operator, Shift, Param1, │
│              Param2, ...]             │
│  - Rows: [data...]                    │
│                                       │
│  ⚠️ FAILURE POINT 10:                 │
│  Large dataset > 10MB timeout         │
└────────┬──────────────────────────────┘
         │
         ▼
┌──────────────────────────────────────────┐
│  Append to Google Sheets via API:        │
│  POST /sheets/spreadsheet_id/values/     │
│       Sheet1!A1:append                    │
│  valueInputOption: 'USER_ENTERED'        │
│                                          │
│  ⚠️ FAILURE POINT 11:                    │
│  Rate limit (429)                        │
│  Bad request (4xx)                       │
│  Service unavailable (5xx)               │
└────────┬──────────────────────────────┘
         │
         ▼ ✅ Data appended successfully
┌──────────────────────────────────┐
│  Return success response          │
│  "Appended X rows to [Month]"     │
└──────────────────────────────────┘
```

---

## 🔴 Failure Point Details

### FP1: Missing Folder ID
**Condition:** `folderId.length < 5`
**Result:** Button disabled, user cannot proceed
**User Impact:** Cannot click "Connect Google"

### FP2: Missing Refresh Token After OAuth
**Condition:** `session?.provider_refresh_token === undefined`
**Why it happens:**
- User already signed in to app before OAuth
- `prompt=consent` not actually forcing consent screen
- Browser caching old session
**Result:** Token not saved, exports fail after 1 hour

### FP3: Race Condition in Listener
**Condition:** Component unmounts before listener executes
**Why it happens:**
- User redirected quickly
- Event listener still setting up
- Multiple simultaneous OAuth attempts
**Result:** Listener never runs, token never saved

### FP4: Expired Access Token
**Condition:** Time between OAuth callback and edge function call > 5 min
**Why it happens:**
- Slow network
- User takes time before clicking button
- Session stale
**Result:** `auth.getUser()` fails, token not saved

### FP5: Invalid Refresh Token Format
**Condition:** refreshToken doesn't look like a valid OAuth token
**Why it happens:**
- Malformed data transmission
- Browser corruption
**Result:** Edge function rejects it

### FP6: Access Token Verification Fails
**Condition:** `userClient.auth.getUser()` returns error
**Why it happens:**
- Access token expired
- Access token never existed
- Token revoked
**Result:** Can't verify user, token not saved

### FP7: Settings Not Found in DB
**Condition:** `google_refresh_token` or `google_drive_folder_id` not in app_settings
**Why it happens:**
- User never completed setup
- Previous save operation failed
**Result:** Export function returns "not configured" message

### FP8: Google Token Refresh Fails
**Condition:** POST to `oauth2.googleapis.com/token` fails
**Why it happens:**
- `invalid_grant`: Token revoked by user
- `invalid_client`: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET wrong
- Network timeout
- Rate limit
**Result:** Cannot get access token, export fails

### FP9: Folder ID Invalid
**Condition:** Folder doesn't exist in Google Drive
**Why it happens:**
- User typo in folder ID
- Folder was deleted
- User doesn't have access
**Result:** Cannot create/find spreadsheet, export fails

### FP10: Data Too Large
**Condition:** Total payload > 10MB or processing > 10 seconds
**Why it happens:**
- Exporting months of data
- Many parameters
- Large values
**Result:** Function timeout, export incomplete

### FP11: Google Sheets API Rate Limit
**Condition:** Too many API calls in short time
**Why it happens:**
- Multiple instances exporting simultaneously
- Google API quota exceeded
**Result:** 429 error, export fails

---

## 🐛 Debugging Checklist

### When User Says "Export Not Working"

1. **Check Setup Completion:**
   ```
   ✅ Configuration.tsx: Is folderID saved? (Check field value)
   ✅ Is "Connected as [email]" showing?
   ✅ Check Browser Console for errors
   ```

2. **Check Edge Function Logs:**
   ```bash
   supabase functions logs export-to-sheets --tail
   # Look for:
   # - "Google Sheets integration is not configured"
   # - "Failed to refresh Google access token"
   # - Specific Google API error codes
   ```

3. **Check Database Settings:**
   ```bash
   # In Supabase SQL Editor:
   SELECT key, value FROM app_settings 
   WHERE key LIKE 'google_%' 
   ORDER BY key;
   
   # Should show:
   # google_refresh_token: [token]
   # google_drive_folder_id: [folder_id]
   # google_auth_email: [email]
   # google_token_saved_at: [timestamp]
   ```

4. **Check OAuth Callback:**
   ```javascript
   // In browser console after OAuth:
   const { data: { session } } = await supabase.auth.getSession();
   console.log('Provider refresh token:', session?.provider_refresh_token);
   console.log('Session:', session);
   ```

5. **Check Google API Credentials:**
   ```bash
   supabase secrets list
   # Should show:
   # GOOGLE_CLIENT_ID=xxx
   # GOOGLE_CLIENT_SECRET=xxx
   # SUPABASE_SERVICE_ROLE_KEY=xxx
   ```

6. **Test Folder ID Validity:**
   - Open Google Drive
   - Paste folder ID in URL: `https://drive.google.com/drive/folders/[FOLDER_ID]`
   - Should open the folder (or 404 if invalid)

7. **Check Token Not Revoked:**
   - Go to Google Account settings
   - Settings > Security > Your apps and sites
   - Look for "CemLab" or "Unknown app"
   - If "Remove access" was clicked, token is revoked

### When User Gets OAuth Error

1. **"Authorization failed"**
   - Check redirect URL matches Google OAuth settings
   - Check scopes are correct in System.tsx

2. **"User not found"**
   - User's Supabase account might be deleted
   - Ask user to sign out and sign back in

3. **"Token has been revoked"**
   - User removed app from Google Account
   - Ask user to click "Connect Google Account" again

---

## 🧪 Test Scenarios

### Test 1: Fresh User OAuth Flow
```
1. Create new test user (email: test@example.com)
2. Sign in with test user
3. Go to Configuration > System
4. Enter valid folder ID (get from shared folder)
5. Click "Connect Google Account"
6. Complete Google OAuth (should grant permissions)
7. Should see "Connected as [google email]"
8. Check app_settings in Supabase - should have google_refresh_token
9. Wait 5 seconds, refresh page
10. Should still show "Connected as..."
```

### Test 2: Pre-Signed-In OAuth Flow
```
1. Sign in with test user
2. Go to Configuration > System
3. CLOSE the page (go to Dashboard)
4. Go back to Configuration > System
5. Enter folder ID, click "Connect Google"
6. Complete OAuth
7. Check if refresh token was saved
   (This often fails because user already signed in)
```

### Test 3: Token Refresh
```
1. Set up Google connection (complete Test 1)
2. Go to Google Account settings > Apps & services
3. Click "Manage" on "CemLab" app
4. Click "Remove access"
5. Go back to CemLab, click "Run Archiver"
6. Check edge function logs - should see "invalid_grant"
7. Error should be specific: "token revoked"
```

### Test 4: Invalid Folder ID
```
1. Set up Google connection with valid folder ID
2. Edit app_settings table, change google_drive_folder_id to "invalid123"
3. Run archiver
4. Should fail with "Folder not found" or similar
```

### Test 5: Missing Secrets
```
1. Comment out GOOGLE_CLIENT_ID in secret verification
2. Run archiver
3. Should fail with specific error (e.g., "undefined is not valid")
4. Fix and re-enable
```

---

## 📝 Monitoring & Alerting

### Add to archiving_logs table:

```sql
-- When export-to-sheets fails:
INSERT INTO archiving_logs (status, message) 
VALUES ('error', 'Google export failed: invalid_grant - Token revoked');

-- User can see this in "Execution History"
```

### Add monitoring function:

```typescript
// In api.ts:
system: {
    // ... existing ...
    
    checkGoogleTokenHealth: async () => {
        const { data, error } = await supabase
            .from('app_settings')
            .select('key, value, updated_at')
            .in('key', ['google_refresh_token', 'google_token_saved_at']);
            
        if (error) throw error;
        
        const tokenSaved = data?.find(d => d.key === 'google_refresh_token');
        const savedAt = data?.find(d => d.key === 'google_token_saved_at')?.value;
        
        return {
            connected: !!tokenSaved,
            lastSaved: savedAt,
            hoursSinceLastSave: savedAt ? 
                (Date.now() - new Date(savedAt).getTime()) / (1000 * 60 * 60) : null
        };
    }
}
```

---

## 🔧 Quick Fixes for Common Issues

### "Integration not configured"
```
✅ Save folder ID
✅ Click "Connect Google Account" and complete OAuth
✅ Wait 5 seconds, refresh page
✅ Should see "Connected as [email]"
```

### "Failed to refresh token"
```
✅ Disconnect and reconnect Google Account
✅ Or check if token was revoked in Google settings
✅ Check if GOOGLE_CLIENT_ID/SECRET are set in Supabase
```

### "Folder not found"
```
✅ Copy folder ID from URL bar in Google Drive
✅ Make sure you have access to the folder
✅ Re-enter folder ID, click Save
```

### "Timeout"
```
✅ Try again (might be network issue)
✅ Check if exporting too many records (>50k)
✅ Split exports into smaller chunks
```

