-- Run only on the isolated Form QC staging restore.
-- Capture the receipt privately. The IDs let an operator reverse the exact change.
BEGIN;
SET LOCAL lock_timeout = '5s';

WITH updated AS (
    UPDATE auth.users
    SET banned_until = '2099-12-31 23:59:59+00'::timestamptz
    WHERE banned_until = 'infinity'::timestamptz
    RETURNING id
)
SELECT jsonb_build_object(
    'updated_accounts', count(*),
    'prior_ban', 'infinity',
    'new_ban', '2099-12-31T23:59:59Z',
    'rollback_user_ids', coalesce(jsonb_agg(id ORDER BY id), '[]'::jsonb)
)
FROM updated;

COMMIT;
