# Google Sheets Integration - Quick Reference Card

## 🎯 Quick Diagnosis

### Symptom: "Google account connected but exports don't happen"
```
Likely Causes:
1. Refresh token not saved → check app_settings table
2. Refresh token revoked → check Google Account settings
3. Folder ID invalid → check format (33 alphanumeric chars)
4. Google credentials missing → check supabase secrets

Debug Steps:
1. Check browser console after clicking "Connect Google"
   console.log(session?.provider_refresh_token)
   
2. Check Supabase DB:
   SELECT * FROM app_settings WHERE key LIKE 'google_%'
   
3. Check function logs:
   supabase functions logs export-to-sheets --tail
   
4. Verify secrets:
   supabase secrets list
```

### Symptom: "Export works for 1 hour then fails"
```
Likely Cause:
  ├─ Access token expired (normal, 1-hour lifespan)
  ├─ Refresh token not saved (should have been at setup)
  ├─ Refresh token invalid (was revoked by user)
  └─ → System can't get new access token

Solution:
  1. User: Go to System settings
  2. Click "Disconnect Google Account"
  3. Click "Connect Google Account" again
  4. Complete OAuth flow
  5. Should show "Connected as [email]"
  6. Try export again
```

### Symptom: "OAuth redirect stuck, can't complete"
```
Likely Cause:
  ├─ Redirect URL mismatch
  ├─ Wrong Google OAuth config
  ├─ Browser pop-up blocked
  └─ Network issue during OAuth

Debug:
  1. Check browser console for errors
  2. Check if pop-up was blocked (browser notification)
  3. Check redirect URL in System.tsx:
     window.location.href.split('#')[0] + '#config'
  4. Verify redirect URL matches Google OAuth config

Solution:
  1. Disable pop-up blocker for cemlab domain
  2. Or adjust redirect URL to match OAuth config
  3. Clear browser cache and cookies
  4. Try again
```

### Symptom: "See generic error 'Failed to refresh token'"
```
Likely Causes:
  🔴 CRITICAL:
    ├─ google_refresh_token invalid/revoked
    ├─ GOOGLE_CLIENT_ID not in secrets
    ├─ GOOGLE_CLIENT_SECRET not in secrets
    └─ Network error to Google API
    
  🟠 HIGH:
    ├─ Token format corrupted in database
    ├─ Google API quota exceeded
    └─ Rate limited by Google

Debug:
  1. Check Supabase function logs:
     supabase functions logs export-to-sheets --tail
  2. Look for specific error code from Google
  3. If "invalid_grant" → token revoked
  4. If "invalid_client" → bad credentials
  5. If "timeout" → network issue

Solution:
  - Reconnect Google account
  - Verify secrets in Supabase
  - Check network connectivity
  - Retry after few minutes
```

---

## 🔧 Quick Fixes

### User Needs to Reconnect Google
```typescript
// In System.tsx, user clicks:
handleDisconnectGoogle() // Remove old token
→ api.system.disconnectGoogleAccount()
→ Deletes: google_refresh_token, google_auth_email

Then:
handleConnectGoogle() // Connect again
→ supabase.auth.signInWithOAuth()
→ Complete OAuth flow
→ New token saved

Expected Result:
✅ "Connected as [new-email@gmail.com]"
```

### Verify Folder ID Format
```
Valid Google Drive Folder ID:
  └─ Format: alphanumeric + dash + underscore
  └─ Length: ~33 characters
  └─ Example: "1a2b3c4d5e6f7g8h9i0j1a2b3c4d5e6"

How to Find It:
  1. Open Google Drive
  2. Navigate to your folder
  3. Look at URL: https://drive.google.com/drive/folders/[FOLDER_ID]
  4. Copy the part after /folders/
  5. Paste into CemLab System settings

How to Verify:
  1. Paste folder ID into System.tsx input
  2. Should show checkmark if format valid
  3. Should say "Folder ID saved" after clicking Save
```

### Check Database Settings
```sql
-- In Supabase SQL Editor:

SELECT * FROM app_settings 
WHERE key LIKE 'google_%' 
ORDER BY key;

-- Should return:
-- Key: google_auth_email → Value: user@gmail.com
-- Key: google_drive_folder_id → Value: 1a2b3c4d...
-- Key: google_refresh_token → Value: 1//0xxxxxx...
-- Key: google_token_saved_at → Value: 2024-12-09...

-- If google_refresh_token is NULL or empty:
-- ❌ Token was never saved!

-- To manually test token validity:
-- (Can't do directly, must use export function)
```

### Test OAuth Flow
```javascript
// In browser console after OAuth completes:

// 1. Check session
const { data: { session } } = await supabase.auth.getSession();
console.log('Session exists:', !!session);
console.log('Session email:', session?.user?.email);

// 2. Check for refresh token
console.log('Provider refresh token:', session?.provider_refresh_token);

// 3. If undefined, check alternative locations:
console.log('Full session:', session);
// Look for any token-like strings

// 4. Check app settings
const { data: settings } = await supabase
  .from('app_settings')
  .select('*')
  .filter('key', 'in', '("google_refresh_token","google_auth_email")');
console.log('Saved settings:', settings);
```

### Force Retry Export
```typescript
// In System.tsx, user clicks:
handleRunArchiver() // Manual trigger
→ api.system.runManualArchiver()
→ Calls export-to-sheets function

// Check result:
if (result?.error) {
  showMessage('error', result.error);
  // User sees specific error
}

// To retry:
1. Check error message (what went wrong?)
2. Fix issue (reconnect Google, etc)
3. Click "Run Archiver Now" again
4. Check execution history for status
```

---

## 🚨 Emergency Procedures

### Export Completely Failing
```
Step 1: Check Status
  □ Go to System tab
  □ Look at "Overall Status"
  □ Should say "Configuration Complete. Exports are active."
  □ If not: Complete setup

Step 2: Check Logs
  □ Look at "Execution History" table
  □ Click latest entry
  □ Read error message
  □ Common errors:
    - "Google Sheets integration is not configured"
    - "Failed to refresh Google access token"

Step 3: Diagnose
  □ If "not configured": 
    → Save folder ID again
    → Reconnect Google account
  
  □ If "failed to refresh":
    → Disconnect Google
    → Clear browser cache (Ctrl+Shift+Delete)
    → Reconnect Google
    → Complete OAuth flow

Step 4: Verify
  □ Check "Connected as" shows email
  □ Wait 5 seconds
  □ Refresh page (F5)
  □ Should still show connected
  
Step 5: Test
  □ Click "Run Archiver Now"
  □ Wait for completion
  □ Check "Execution History"
  □ Should show "success" with timestamp
```

### Database Corruption Fix
```sql
-- Only if google_refresh_token became corrupted/NULL

-- Option 1: Delete and reconnect
DELETE FROM app_settings 
WHERE key IN ('google_refresh_token', 'google_auth_email');

-- Then user needs to:
1. Go to System > Google Sheets Integration
2. Click "Disconnect Google Account" (will be no-op)
3. Click "Connect Google Account"
4. Complete OAuth
5. Verify "Connected as [email]"

-- Option 2: Manually update (not recommended)
UPDATE app_settings 
SET value = '[NEW_TOKEN]' 
WHERE key = 'google_refresh_token';
-- (Only if you have new token from elsewhere)
```

### Disable Exports Temporarily
```sql
-- If Google integration broken and causing issues

-- Temporarily store bad tokens:
UPDATE app_settings 
SET value = '' 
WHERE key = 'google_refresh_token';

-- Result: Export will show "not configured"
-- This prevents attempts to use invalid token

-- To restore: Have user reconnect Google account
```

---

## 📊 Key Monitoring Points

### Alert Triggers
```
IF: export fails 3+ times in a row
  → Alert: "Export is failing, check function logs"

IF: same error repeated 5+ times
  → Alert: "Systematic issue detected, investigate"

IF: "invalid_grant" error appears
  → Alert: "Google token revoked, user needs to reconnect"

IF: rate limiting (429) detected
  → Alert: "Google API rate limited, retry later"

IF: timeout errors appear
  → Alert: "Exports too slow, check data volume"
```

### Health Check Command
```bash
# Check export function health:
supabase functions logs export-to-sheets --tail

# Check Google connection status:
# In Supabase SQL Editor:
SELECT 
  CASE 
    WHEN google_refresh_token IS NOT NULL THEN 'Connected'
    WHEN google_drive_folder_id IS NOT NULL THEN 'Partially Set'
    ELSE 'Not Configured'
  END as status,
  google_auth_email,
  google_token_saved_at
FROM app_settings 
WHERE key IN ('google_refresh_token', 'google_drive_folder_id', 'google_auth_email', 'google_token_saved_at');

# Check recent export attempts:
SELECT 
  executed_at,
  status,
  message,
  records_moved,
  records_deleted
FROM archiving_logs
ORDER BY executed_at DESC
LIMIT 5;
```

---

## 🎓 Common Questions

**Q: Why does export work but then stop?**
A: Access token expires after 1 hour. System should refresh using refresh token. If that fails, exports stop. → Reconnect Google account.

**Q: Can I use multiple Google accounts?**
A: Current system only supports 1 account. To switch: Disconnect → Reconnect with different account.

**Q: How often can I export?**
A: As often as needed. System exports once per archiver run. Rate limits only occur if 100+ exports per hour.

**Q: Will connecting Google delete my data?**
A: No. Google integration only READS data from CemLab and WRITES to Google Sheets. Local data unchanged.

**Q: What permissions does Google need?**
A: 
  - `drive.file`: Create/modify files only that CemLab created
  - `spreadsheets`: Create/edit spreadsheet content

**Q: Can I undo an export?**
A: Yes, delete the spreadsheet from Google Drive. Local data unaffected.

**Q: What if I lose folder access?**
A: Export will fail. Either: 1) Get access restored, or 2) Update folder ID to a folder you have access to.

---

## 🔗 Related Documentation

```
Primary Documents:
├── GOOGLE_SHEETS_INTEGRATION_ANALYSIS.md
│   └─ Detailed analysis of all 12 issues
│   
├── GOOGLE_INTEGRATION_FIXES.md
│   └─ Code samples for each fix
│   
├── GOOGLE_INTEGRATION_DEBUGGING.md
│   └─ Flow diagrams and debugging procedures
│   
├── IMPLEMENTATION_PLAN.md
│   └─ Phase-by-phase implementation guide
│   
└── ISSUES_VISUAL_SUMMARY.md
    └─ Visual summaries of each issue

Quick Links:
├── Supabase Dashboard: [your-project].supabase.co
├── Function Logs: supabase functions logs export-to-sheets --tail
├── Google API Credentials: console.cloud.google.com
└── Google Drive: https://drive.google.com
```

---

## ✅ Pre-Production Checklist

Before going live with any new version:

- [ ] Test fresh OAuth flow (no prior login)
- [ ] Test pre-signed-in OAuth flow
- [ ] Verify refresh token saved to database
- [ ] Test export works immediately after setup
- [ ] Test export works 1+ hour after setup
- [ ] Disconnect and reconnect Google account
- [ ] Verify folder ID validation works
- [ ] Test with invalid/revoked token
- [ ] Check that error messages are helpful
- [ ] Verify export history shows status correctly
- [ ] Test on slow network (simulate 2+ second delay)
- [ ] Test with large dataset (10,000+ records)
- [ ] Verify secrets are set in production
- [ ] Confirm redirect URL matches OAuth config
- [ ] Test rate limiting scenario (if possible)
- [ ] Load test with multiple simultaneous exports

If ANY check fails → Do NOT deploy

---

## 📞 Support Matrix

```
Issue Type          Check First         If Still Broken      Escalate If
═══════════════════════════════════════════════════════════════════════════

User can't          1. Folder ID OK?    Reconnect Google     OAuth broken
connect Google      2. OAuth allowed?   Clear cache          in platform

Export failing      1. Still connected? Check Google perms   Token revoked
after 1 hour        2. Token revoked?   Reconnect            Can't recover

Function timing     1. Check logs       Reduce batch size    Increase
out                 2. Data volume      Chunk export         timeout

Folder not found    1. Copy fresh ID    Verify access        Folder
                    2. Paste in UI      Update in DB         permissions

Generic error       1. Function logs    Check Google API     Rate limit
                    2. Error message    credentials          error?
```

---

## 🎯 30-Second Diagnosis

```
User reports: "Google integration not working"

Ask them:
1. Q: "Do you see 'Connected as' email in System tab?"
   A: YES → Probably token revoked. Solution: Disconnect & reconnect
   A: NO  → Probably setup incomplete. Solution: Save folder ID, connect account

2. Q: "Did setup work before?" 
   A: YES → Something changed. Check: revoked permission, invalid token
   A: NO  → Never worked. Check: folder ID format, OAuth config

3. Q: "What's the error message?"
   A: "Not configured" → Setup incomplete
   A: "Failed to refresh" → Token invalid
   A: "Folder not found" → Folder ID wrong
   A: None/silent → Token issue

Fast Fix:
  Disconnect Google → Clear cache → Reconnect → Complete OAuth → Test export
  
If still broken: Check function logs for specific error
```

