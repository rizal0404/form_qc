\set ON_ERROR_STOP on
DO $$
DECLARE
    v_user_id uuid := gen_random_uuid();
    v_version bigint;
BEGIN
    INSERT INTO public.users(id, email, password_hash)
    VALUES (v_user_id, 'sa102-bootstrap-disposable@example.invalid', 'fixture-only');
    INSERT INTO public.user_profiles(id, full_name, role, access_rules)
    VALUES (v_user_id, 'Bootstrap Manager', 'manager', '{}')
    RETURNING permission_version INTO v_version;

    IF (SELECT status FROM public.user_profiles WHERE id = v_user_id) <> 'pending' OR v_version <> 1 THEN
        RAISE EXCEPTION 'REST bootstrap must create pending profiles at permission version 1';
    END IF;

    UPDATE public.user_profiles SET access_rules = '{"plants":["plant-1"]}' WHERE id = v_user_id;
    UPDATE public.user_profiles SET full_name = 'Updated Name' WHERE id = v_user_id;
    IF (SELECT permission_version FROM public.user_profiles WHERE id = v_user_id) <> 2 THEN
        RAISE EXCEPTION 'bootstrap trigger must version scope changes but ignore display-name changes';
    END IF;

    UPDATE public.user_profiles SET status = 'active' WHERE id = v_user_id;
    IF (SELECT permission_version FROM public.user_profiles WHERE id = v_user_id) <> 3 THEN
        RAISE EXCEPTION 'bootstrap trigger must version status changes';
    END IF;
END;
$$;
