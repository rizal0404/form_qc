# Secure RLS Policies - Deployment Guide

## Overview

This guide helps you apply the secure RLS policies migration to your Supabase database. This migration **replaces open access policies with authenticated-only access control**.

---

## ⚠️ Important Warnings

> [!WARNING]
> **This migration will restrict database access to authenticated users only!**
> - Unauthenticated users will be **blocked** from reading/writing data
> - You must have admin credentials ready before applying
> - Backup your current policies before proceeding

> [!CAUTION]
> **Breaking Change:** If you have external services or scripts accessing the database without authentication, they will stop working after this migration.

---

## Pre-Migration Checklist

- [ ] **Backup current policies**
  ```sql
  -- Run in Supabase SQL Editor
  SELECT schemaname, tablename, policyname, permissive, cmd, qual
  FROM pg_policies
  WHERE schemaname = 'public'
  ORDER BY tablename, policyname;
  
  -- Save the output
  ```

- [ ] **Identify admin user**
  ```sql
  -- Find your Supabase Auth user ID
  SELECT id, email, created_at 
  FROM auth.users 
  WHERE email = 'your-admin-email@example.com';
  
  -- Copy the 'id' value (UUID)
  ```

- [ ] **Verify all users are in auth.users**
  ```sql
  SELECT COUNT(*) FROM auth.users;
  ```

- [ ] **Have rollback plan ready** (see section below)

---

## Migration Steps

### Step 1: Open Supabase SQL Editor

1. Go to your Supabase project
2. Navigate to **SQL Editor** in the left sidebar
3. Click **New Query**

### Step 2: Apply the Migration

1. **Open the migration file:**
   - File: `supabase/migrations/secure_rls_policies.sql`
   
2. **Copy the entire SQL** content

3. **Paste into Supabase SQL Editor**

4. **Update the admin user section** (around line 440):
   ```sql
   -- Find this section and uncomment:
   INSERT INTO user_profiles (id, email, full_name, role)
   VALUES (
     'your-supabase-auth-user-uuid-here',  -- ← REPLACE THIS
     'admin@cemlab.com',                    -- ← UPDATE THIS
     'System Administrator',                 -- ← UPDATE THIS
     'admin'
   )
   ON CONFLICT (id) DO UPDATE SET role = 'admin';
   ```

5. **Run the migration** - Click "Run" button

6. **Verify success** - You should see:
   ```
   ========================================
   Secure RLS Policies Migration Complete!
   ========================================
   ```

### Step 3: Verify Policies

Run this query to check the new policies:

```sql
SELECT 
  tablename, 
  policyname, 
  cmd,
  CASE 
    WHEN qual LIKE '%auth.uid()%' THEN 'Authenticated'
    WHEN qual = 'true' THEN 'Public'
    ELSE 'Custom'
  END as access_type
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;
```

**Expected Results:**
- ✅ No policies with "Enable all access"
- ✅ Most policies should show "Authenticated" access
- ✅ parameter_templates, sample_categories, product_types show "Public" for SELECT only

---

## Post-Migration Setup

### Add Additional Admin Users

```sql
-- Get user ID from auth
SELECT id, email FROM auth.users WHERE email = 'user@example.com';

-- Insert into user_profiles
INSERT INTO user_profiles (id, email, full_name, role)
VALUES (
  'user-uuid-from-above',
  'user@example.com',
  'Full Name',
  'admin'  -- or 'supervisor' or 'operator'
);
```

### Create User Profiles for Existing Users

If you have existing auth users without profiles:

```sql
-- Create profiles for all auth users (as operators by default)
INSERT INTO user_profiles (id, email, full_name, role)
SELECT 
  id, 
  email, 
  COALESCE(raw_user_meta_data->>'full_name', email) as full_name,
  'operator' as role
FROM auth.users
WHERE id NOT IN (SELECT id FROM user_profiles);
```

---

## Testing Plan

### Test 1: Admin Access

```sql
-- Login as admin user in your app
-- Then try in SQL Editor (will use service role):

-- Should work: Read plants
SELECT * FROM plants LIMIT 5;

-- Should work: Create plant
INSERT INTO plants (name) VALUES ('Test Plant');

-- Should work: Delete test plant
DELETE FROM plants WHERE name = 'Test Plant';
```

### Test 2: Operator Access

1. Login to your app as an operator user
2. Try to access "Configuration" page → Should be blocked at UI level
3. Try to view Dashboard → Should work
4. Try to enter analysis data → Should work
5. In browser console, try to call admin API:
   ```javascript
   // Should fail with RLS error
   await supabase.from('plants').insert({ name: 'Hack' })
   ```

### Test 3: Unauthenticated Access

```bash
# Using curl without auth token
curl -X GET \
  'https://your-project.supabase.co/rest/v1/plants' \
  -H "apikey: your-anon-key"

# Expected: Empty result or 401 error
```

---

## Common Issues & Solutions

### Issue 1: "infinite recursion" error

**Cause:** Circular dependency in policies

**Solution:** Already fixed in the migration, but if you encounter this:
```sql
-- Check for circular references
SELECT * FROM user_profiles WHERE id = auth.uid();
-- Should NOT call itself recursively
```

### Issue 2: Admin user can't access after migration

**Cause:** Admin user not in `user_profiles` table

**Solution:**
```sql
-- Insert admin profile
INSERT INTO user_profiles (id, email, full_name, role)
SELECT id, email, email, 'admin'
FROM auth.users
WHERE email = 'your-admin@example.com';
```

### Issue 3: Edge Functions stopped working

**Cause:** Edge Functions use service role key and should bypass RLS

**Solution:** Verify `SUPABASE_SERVICE_ROLE_KEY` is set in function secrets:
```bash
supabase secrets list
# Should show SUPABASE_SERVICE_ROLE_KEY
```

### Issue 4: Realtime subscriptions not working

**Cause:** RLS blocks realtime updates for unauthenticated clients

**Solution:** Ensure client is authenticated before subscribing:
```typescript
// In App.tsx, verify session exists
const { data: { session } } = await supabase.auth.getSession();
if (!session) {
  // Don't subscribe to realtime
}
```

---

## Rollback Plan

If you need to revert to permissive policies:

### Quick Rollback (1 minute)

```sql
-- WARNING: This reopens ALL access!

DO $$ 
DECLARE
  tbl text;
BEGIN
  FOR tbl IN 
    SELECT tablename 
    FROM pg_tables 
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Authenticated users can read %I" ON %I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Admins can manage %I" ON %I', tbl, tbl);
    EXECUTE format('CREATE POLICY "Temp allow all" ON %I FOR ALL USING (true) WITH CHECK (true)', tbl);
  END LOOP;
END $$;

-- After fixing issues, re-apply secure policies
```

### Full Rollback (5 minutes)

```sql
-- Drop secure policies
-- Re-run the original permissive policies from README.md
-- See: cemlab-qc/README.md lines 269-314
```

---

## Verification Checklist

After migration, verify:

- [ ] ✅ Admin user can log in
- [ ] ✅ Admin can access Configuration page
- [ ] ✅ Admin can create/edit/delete configuration data
- [ ] ✅ Operator user can log in
- [ ] ✅ Operator can view dashboard
- [ ] ✅ Operator can enter analysis data
- [ ] ✅ Operator CANNOT access Configuration page
- [ ] ✅ Operator CANNOT delete analysis records
- [ ] ✅ Logged-out users CANNOT access any data
- [ ] ✅ Edge Functions still work (check archiving_logs table)

---

## Performance Notes

The new policies use `EXISTS` subqueries to check user roles. For large deployments:

1. **Indexes are created** on `user_profiles(role)` and `user_profiles(email)`
2. **Helper functions** use `SECURITY DEFINER` for efficiency
3. **Expected performance:** < 5ms overhead per query

Monitor query performance:
```sql
-- Enable query timing
\timing

-- Test query speed
SELECT * FROM analysis_records LIMIT 100;
```

---

## Next Steps

After successfully applying this migration:

1. ✅ **Proceed to Fix #2:** Secure Edge Functions authentication
2. ✅ **Proceed to Fix #3:** Replace formula injection vulnerability
3. 📝 **Update documentation** with auth requirements
4. 🧪 **Run full integration tests**

---

## Support

If you encounter issues:

1. Check the "Common Issues" section above
2. Review Supabase RLS documentation: https://supabase.com/docs/guides/auth/row-level-security
3. Check the evaluation_report.md for detailed security analysis
4. Test policies using the verification queries in this guide
