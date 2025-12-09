# 🧪 CemLab QC - Production Testing Suite

**Date:** December 9, 2025  
**Phase:** Phase 1 Critical Fixes - Validation Testing  
**Status:** Ready for QA

---

## 📋 Test Plan Overview

### Critical Testing Areas
1. **Google OAuth Token Flow** - Verify token capture and persistence
2. **Token Validation** - Ensure format validation works correctly
3. **Edge Function** - Test set-google-token error handling
4. **Input Validation** - Test folder ID validation
5. **Error Messages** - Verify user-friendly error feedback

---

## 🧪 Test Scenario 1: Google OAuth Happy Path

**Objective:** Verify successful Google OAuth token capture and persistence

### Prerequisites
- User is logged in to CemLab
- User has not yet connected Google account
- Browser has Google credentials available

### Test Steps

```typescript
// Step 1: Navigate to System Configuration
→ Click "Configuration" in sidebar
→ Click "System" tab
→ Verify "Google Drive Connection" section visible

// Step 2: Enter Google Drive Folder ID
→ Input valid Google Drive folder ID (33+ character alphanumeric string)
→ Example: "1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p"
→ Click "Save" button
→ Expected: Success message appears
→ Expected: Folder ID saved to database

// Step 3: Initiate OAuth Flow
→ Click "Connect Google Account" button
→ Expected: Redirects to Google OAuth consent screen
→ Google sign-in window opens
→ User grants permissions to "CemLab QC" for:
  - Drive.file scope (access to specific files/folders)
  - Spreadsheets scope (create/edit sheets)

// Step 4: OAuth Redirect & Token Capture
→ After user consents, redirects back to app with code
→ FIX 2 VALIDATION: Verify session contains provider_refresh_token
→ Expected: saveGoogleToken() called automatically
→ Expected: Retry logic engages if session not ready

// Step 5: Token Persistence Check
→ FIX 1 VALIDATION: Check app_settings table for:
  ✓ google_refresh_token (50+ character string)
  ✓ google_auth_email (user's Google email)
  ✓ google_token_saved_at (ISO timestamp)

// Step 6: UI Update
→ Expected: "Connected" status shows in System tab
→ Expected: Google account email displayed
→ Expected: "Disconnect" button becomes available
```

### Expected Outcomes
- ✅ No errors in browser console
- ✅ No errors in edge function logs
- ✅ Token stored in app_settings with correct format
- ✅ User receives success confirmation
- ✅ UI reflects connected status

### Error Scenarios to Test
1. **Missing Session Token** - Close/reopen browser during OAuth
   - Expected: Retry logic activates (3 retries, 500ms delay)
   - Expected: Error message: "Session not found. Please try signing in again."

2. **Invalid Access Token** - Manually expire access token
   - Expected: Edge function detects invalid session
   - Expected: Error message: "Your session has expired. Please sign in again."

3. **Timeout During Verification** - Slow network (throttle to 2G)
   - Expected: getUser() timeout triggers at 5 seconds
   - Expected: Error message: "Session verification timed out. Please try again."

---

## 🧪 Test Scenario 2: Token Format Validation (FIX 3)

**Objective:** Verify edge function validates token format

### Test Steps

```typescript
// Step 1: Intercept Token Before Edge Function
→ Open Browser DevTools → Network tab
→ Navigate to Configuration → System
→ Click "Connect Google Account"
→ After OAuth, monitor network request to set-google-token

// Step 2: Inspect Token Format
→ Check request payload contains:
  {
    "refreshToken": "[valid OAuth2 refresh token]",
    "accessToken": "[valid access token]",
    "email": "[user@gmail.com]"
  }

// Step 3: Validate Token Regex Pattern
→ Token should match: /^[a-zA-Z0-9_\-\.]+$/
→ Valid example: "1//0g-redacted-token-here-123ABC"
→ Invalid example: "token<with>special!chars" → Should fail

// Step 4: Check Edge Function Response
→ Success response:
  {
    "success": true,
    "message": "Google token saved successfully.",
    "user_email": "user@gmail.com"
  }

// Step 5: Database Verification
→ Query app_settings table
→ Verify google_refresh_token:
  - Length > 50 characters
  - Contains only alphanumeric, dash, underscore, dot
  - Not null or empty
```

### Expected Validation Results
- ✅ Valid tokens accepted and stored
- ✅ Invalid token format rejected with error code: INVALID_TOKEN_FORMAT
- ✅ HTTP 400 returned for format errors

---

## 🧪 Test Scenario 3: Session Timeout & Error Handling (FIX 3)

**Objective:** Verify edge function timeout and error detection

### Test Steps

```typescript
// Step 1: Simulate Slow Network
→ Browser DevTools → Network tab → Slow 3G throttling
→ Trigger Google connection flow
→ Edge function should timeout after 5 seconds

// Step 2: Monitor getUser() Call
→ Function sends authenticated request to Supabase
→ With 5-second timeout protection via Promise.race()
→ If exceeds 5 seconds:
  Expected error code: SESSION_TIMEOUT
  Expected message: "Session verification timed out. Please try again."
  Expected HTTP status: 500

// Step 3: Invalid Session Detection
→ Manually revoke user's access token
→ Attempt OAuth flow again
→ getUser() should return error
→ Expected error code: INVALID_SESSION
→ Expected HTTP status: 401
→ Expected message: "Your session has expired. Please sign in again."

// Step 4: User Not Found
→ Access token valid but user deleted
→ Expected error code: USER_NOT_FOUND
→ Expected HTTP status: 500
→ Expected message: "User account not found. Please sign in again."
```

### Expected Error Responses
```json
// Timeout Error
{
  "error": "Session verification timed out. Please try again.",
  "code": "SESSION_TIMEOUT"
}

// Invalid Session Error
{
  "error": "Your session has expired. Please sign in again.",
  "code": "INVALID_SESSION"
}

// User Not Found Error
{
  "error": "User account not found. Please sign in again.",
  "code": "USER_NOT_FOUND"
}
```

---

## 🧪 Test Scenario 4: Folder ID Input Validation (FIX 5)

**Objective:** Verify folder ID validation with regex pattern

### Test Steps

```typescript
// Step 1: Invalid Folder ID - Too Short
→ Navigate to System Configuration
→ Input: "abc123"
→ Click "Save"
→ Expected: Error message appears
→ Expected: "Folder ID must be at least 20 characters..."
→ Expected: Button not disabled until valid input

// Step 2: Invalid Folder ID - Special Characters
→ Input: "1a2b3c4d5e6f7g!@#$%^&*()"
→ Click "Save"
→ Expected: Error message: Character whitelist violated
→ Only [a-zA-Z0-9_-] allowed

// Step 3: Valid Folder ID - Standard Format
→ Input: "1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p"
→ Click "Save"
→ Expected: Success message
→ Expected: Folder ID saved to database

// Step 4: Valid Folder ID - With Dashes & Underscores
→ Input: "1a2b3c4d-5e6f_7g8h-9i0j_1k2l-3m4n"
→ Click "Save"
→ Expected: Success message

// Step 5: Live Validation Feedback
→ Real-time error display as user types
→ No validation errors → "Save" button enabled
→ Validation errors → "Save" button disabled
```

### Validation Rules
```typescript
Pattern: /^[a-zA-Z0-9_-]{20,}$/

Valid Examples:
✅ "1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p"
✅ "folder-id-with-dashes-12345"
✅ "folder_id_with_underscores_12345"
✅ "MixedCase_And-Dashes-12345"

Invalid Examples:
❌ "short" (less than 20 chars)
❌ "folder id with spaces" (spaces not allowed)
❌ "folder@id!with#special" (special chars not allowed)
❌ "folder id.with.dots" (dots not allowed)
```

---

## 🧪 Test Scenario 5: Retry Logic & Session Recovery (FIX 1)

**Objective:** Verify session retry logic handles transient failures

### Test Steps

```typescript
// Step 1: Simulate Network Latency
→ Browser DevTools → Network throttling
→ Set to "Slow 3G"
→ Trigger Google OAuth flow

// Step 2: Monitor Retry Attempts
→ Browser console should show retry attempts
→ Max retries: 3
→ Delay between retries: 500ms
→ Total max wait: ~1.5 seconds

// Step 3: Token Validation After Retry
→ After successful getSession() (or retry #3):
  ✓ Verify accessToken exists
  ✓ Verify email exists
  ✓ Verify refreshToken length >= 50 chars

// Step 4: Specific Error Messages
→ If accessToken missing:
  Message: "Access token not found. Please refresh the page and try again."
→ If email missing:
  Message: "User email not found in session."
→ If refreshToken too short:
  Message: "Invalid refresh token received from Google. Please try reconnecting."
```

### Retry Logic Expectations
```
Attempt 1: getSession() → No result → Wait 500ms
Attempt 2: getSession() → No result → Wait 500ms
Attempt 3: getSession() → No result → Wait 500ms
Attempt 4: FAIL → Throw error with specific message
```

---

## ✅ Post-Testing Checklist

### Database Verification
- [ ] Google tokens stored in app_settings table
- [ ] google_token_saved_at timestamp is current
- [ ] No duplicate entries
- [ ] Tokens encrypted if applicable

### Error Handling
- [ ] All error messages are user-friendly
- [ ] Error codes match documentation
- [ ] HTTP status codes are correct
- [ ] No generic "Internal Server Error" messages exposed

### Performance
- [ ] OAuth flow completes within 5 seconds
- [ ] Token validation fast (<100ms)
- [ ] No timeout during normal network conditions
- [ ] Retry logic completes within 2 seconds

### Security
- [ ] Refresh token never logged in console
- [ ] Access token removed from URL after OAuth
- [ ] No tokens in browser localStorage (check if using sessionStorage)
- [ ] CORS headers properly configured

### UI/UX
- [ ] Success messages clear and actionable
- [ ] Error messages explain how to fix problem
- [ ] Loading states shown during OAuth
- [ ] No broken/missing buttons or fields

---

## 📊 Test Results Template

```
┌─ Test Execution Report ────────────────────┐
│ Date: ____________________                  │
│ Tester: ____________________                │
│ Environment: Production / Staging / Local   │
│                                             │
│ OAUTH FLOW                                  │
│ ├─ Happy path: ✅ / ❌ / ⏭️                │
│ ├─ Retry logic: ✅ / ❌ / ⏭️              │
│ ├─ Error handling: ✅ / ❌ / ⏭️           │
│                                             │
│ TOKEN VALIDATION                            │
│ ├─ Format validation: ✅ / ❌ / ⏭️        │
│ ├─ Length check: ✅ / ❌ / ⏭️             │
│ ├─ Type check: ✅ / ❌ / ⏭️               │
│                                             │
│ FOLDER ID VALIDATION                        │
│ ├─ Regex pattern: ✅ / ❌ / ⏭️            │
│ ├─ Min length: ✅ / ❌ / ⏭️               │
│ ├─ Character whitelist: ✅ / ❌ / ⏭️      │
│                                             │
│ ERROR MESSAGES                              │
│ ├─ User-friendly: ✅ / ❌ / ⏭️            │
│ ├─ Actionable: ✅ / ❌ / ⏭️               │
│ ├─ Specific: ✅ / ❌ / ⏭️                 │
│                                             │
│ OVERALL STATUS: ✅ PASS / ❌ FAIL / ⚠️ WARNING
│                                             │
│ Issues Found:                               │
│ ________________________                    │
│ ________________________                    │
│                                             │
│ Blockers: None / Minor / Critical          │
└─────────────────────────────────────────────┘
```

---

## 🚀 Next Steps

### If All Tests Pass ✅
1. Deploy to production with confidence
2. Monitor error logs for 24-48 hours
3. Proceed with Phase 2 enhancements
4. Schedule Phase 3 implementation

### If Issues Found ❌
1. Document all failures with reproduction steps
2. Review code vs. test expectations
3. Fix identified issues
4. Re-run failing tests
5. Get sign-off before deploying

---

## 📌 References

- **Phase 1 Fixes:** Applied to services/api.ts, pages/Configuration.tsx, set-google-token/index.ts, System.tsx
- **Key Files Modified:**
  - Fix 1: `services/api.ts` (saveGoogleToken with retry logic)
  - Fix 2: `pages/Configuration.tsx` (OAuth listener with validation)
  - Fix 3: `supabase/functions/set-google-token/index.ts` (edge function with timeout)
  - Fix 5: `components/configuration/System.tsx` (folder ID validation)

- **Error Codes Reference:**
  - MISSING_REFRESH_TOKEN: 400
  - INVALID_TOKEN_FORMAT: 400
  - INVALID_SESSION: 401
  - SESSION_TIMEOUT: 500
  - USER_NOT_FOUND: 500

---

**Test Suite Created:** December 9, 2025  
**Last Updated:** Ready for QA Testing  
**Status:** Ready for Production Validation
