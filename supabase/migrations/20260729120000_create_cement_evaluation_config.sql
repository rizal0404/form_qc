-- ============================================================================
-- CEMENT QUALITY EVALUATION CONFIGURATION
-- Additive schema only. This migration does not alter QC/QA source data and
-- does not seed quality targets before process-owner approval.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS public.cement_evaluation_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cement_sample_id UUID NOT NULL
        REFERENCES public.sample_definitions(id) ON DELETE CASCADE,
    qa_unit TEXT NOT NULL CHECK (btrim(qa_unit) <> ''),
    xrd_sample_id UUID NOT NULL
        REFERENCES public.sample_definitions(id) ON DELETE RESTRICT,
    timezone_override TEXT,
    xrd_lag_method TEXT NOT NULL DEFAULT 'CANDIDATE_WINDOW'
        CHECK (xrd_lag_method IN (
            'NONE',
            'CANDIDATE_WINDOW',
            'WEIGHTED_WINDOW',
            'MASS_BALANCE'
        )),
    xrd_lag_config JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(xrd_lag_config) = 'object'),
    is_active BOOLEAN NOT NULL DEFAULT true,
    effective_from DATE NOT NULL,
    effective_to DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
    CONSTRAINT cement_evaluation_profiles_effective_dates_check
        CHECK (effective_to IS NULL OR effective_to >= effective_from),
    CONSTRAINT cement_evaluation_profiles_no_active_overlap
        EXCLUDE USING gist (
            cement_sample_id WITH =,
            daterange(effective_from, effective_to, '[]') WITH &&
        )
        WHERE (is_active)
);

CREATE TABLE IF NOT EXISTS public.cement_evaluation_parameter_map (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL
        REFERENCES public.cement_evaluation_profiles(id) ON DELETE CASCADE,
    source_type TEXT NOT NULL
        CHECK (source_type IN ('CEMENT_QC', 'CEMENT_QA', 'FEEDER', 'XRD')),
    source_role TEXT NOT NULL
        CHECK (source_role IN (
            'CEMENT',
            'CLINKER',
            'GYPSUM',
            'LIMESTONE',
            'TRASS',
            'CKD',
            'FLY_ASH',
            'UNKNOWN'
        )),
    source_sample_id UUID
        REFERENCES public.sample_definitions(id) ON DELETE RESTRICT,
    source_field TEXT NOT NULL
        CHECK (source_field IN ('values', 'production_values', 'lab_results')),
    source_parameter TEXT NOT NULL CHECK (btrim(source_parameter) <> ''),
    canonical_code TEXT NOT NULL CHECK (btrim(canonical_code) <> ''),
    display_name TEXT NOT NULL CHECK (btrim(display_name) <> ''),
    unit TEXT,
    conversion_factor NUMERIC NOT NULL DEFAULT 1
        CHECK (conversion_factor > 0),
    aggregation_method TEXT NOT NULL DEFAULT 'MEAN'
        CHECK (aggregation_method IN ('MEAN', 'LAST', 'SUM', 'MIN', 'MAX')),
    valid_min NUMERIC,
    valid_max NUMERIC,
    include_zero BOOLEAN NOT NULL DEFAULT true,
    is_active BOOLEAN NOT NULL DEFAULT true,
    effective_from DATE NOT NULL,
    effective_to DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
    CONSTRAINT cement_evaluation_parameter_map_source_sample_check
        CHECK (
            (
                source_type = 'CEMENT_QA'
                AND source_sample_id IS NULL
                AND source_field = 'lab_results'
            )
            OR
            (
                source_type <> 'CEMENT_QA'
                AND source_sample_id IS NOT NULL
                AND source_field IN ('values', 'production_values')
            )
        ),
    CONSTRAINT cement_evaluation_parameter_map_valid_range_check
        CHECK (valid_min IS NULL OR valid_max IS NULL OR valid_min <= valid_max),
    CONSTRAINT cement_evaluation_parameter_map_effective_dates_check
        CHECK (effective_to IS NULL OR effective_to >= effective_from),
    CONSTRAINT cement_evaluation_parameter_map_no_active_overlap
        EXCLUDE USING gist (
            profile_id WITH =,
            source_type WITH =,
            source_role WITH =,
            source_field WITH =,
            source_parameter WITH =,
            daterange(effective_from, effective_to, '[]') WITH &&
        )
        WHERE (is_active)
);

CREATE TABLE IF NOT EXISTS public.cement_evaluation_targets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cement_sample_id UUID NOT NULL
        REFERENCES public.sample_definitions(id) ON DELETE CASCADE,
    canonical_code TEXT NOT NULL CHECK (btrim(canonical_code) <> ''),
    min_value NUMERIC,
    max_value NUMERIC,
    nominal_value NUMERIC,
    warn_min NUMERIC,
    warn_max NUMERIC,
    unit TEXT NOT NULL CHECK (btrim(unit) <> ''),
    effective_from DATE NOT NULL,
    effective_to DATE,
    specification_ref TEXT NOT NULL CHECK (btrim(specification_ref) <> ''),
    approval_status TEXT NOT NULL DEFAULT 'DRAFT'
        CHECK (approval_status IN ('DRAFT', 'APPROVED', 'RETIRED')),
    approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
    CONSTRAINT cement_evaluation_targets_has_reference_value_check
        CHECK (
            min_value IS NOT NULL
            OR max_value IS NOT NULL
            OR nominal_value IS NOT NULL
        ),
    CONSTRAINT cement_evaluation_targets_range_check
        CHECK (min_value IS NULL OR max_value IS NULL OR min_value <= max_value),
    CONSTRAINT cement_evaluation_targets_warn_range_check
        CHECK (warn_min IS NULL OR warn_max IS NULL OR warn_min <= warn_max),
    CONSTRAINT cement_evaluation_targets_effective_dates_check
        CHECK (effective_to IS NULL OR effective_to >= effective_from),
    CONSTRAINT cement_evaluation_targets_approval_check
        CHECK (
            approval_status <> 'APPROVED'
            OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)
        ),
    CONSTRAINT cement_evaluation_targets_no_approved_overlap
        EXCLUDE USING gist (
            cement_sample_id WITH =,
            canonical_code WITH =,
            daterange(effective_from, effective_to, '[]') WITH &&
        )
        WHERE (approval_status = 'APPROVED')
);

CREATE INDEX IF NOT EXISTS idx_cement_evaluation_profiles_sample
    ON public.cement_evaluation_profiles(cement_sample_id, effective_from);

CREATE INDEX IF NOT EXISTS idx_cement_evaluation_parameter_map_profile
    ON public.cement_evaluation_parameter_map(profile_id, canonical_code);

CREATE INDEX IF NOT EXISTS idx_cement_evaluation_parameter_map_source
    ON public.cement_evaluation_parameter_map(
        source_sample_id,
        source_type,
        source_role,
        source_field,
        source_parameter
    );

CREATE INDEX IF NOT EXISTS idx_cement_evaluation_targets_lookup
    ON public.cement_evaluation_targets(
        cement_sample_id,
        canonical_code,
        effective_from
    )
    WHERE approval_status = 'APPROVED';

CREATE OR REPLACE FUNCTION public.set_cement_evaluation_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at = now();
    NEW.updated_by = COALESCE(auth.uid(), NEW.updated_by);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_cement_evaluation_profiles_updated_at
    ON public.cement_evaluation_profiles;
CREATE TRIGGER set_cement_evaluation_profiles_updated_at
    BEFORE UPDATE ON public.cement_evaluation_profiles
    FOR EACH ROW EXECUTE FUNCTION public.set_cement_evaluation_updated_at();

DROP TRIGGER IF EXISTS set_cement_evaluation_parameter_map_updated_at
    ON public.cement_evaluation_parameter_map;
CREATE TRIGGER set_cement_evaluation_parameter_map_updated_at
    BEFORE UPDATE ON public.cement_evaluation_parameter_map
    FOR EACH ROW EXECUTE FUNCTION public.set_cement_evaluation_updated_at();

DROP TRIGGER IF EXISTS set_cement_evaluation_targets_updated_at
    ON public.cement_evaluation_targets;
CREATE TRIGGER set_cement_evaluation_targets_updated_at
    BEFORE UPDATE ON public.cement_evaluation_targets
    FOR EACH ROW EXECUTE FUNCTION public.set_cement_evaluation_updated_at();

CREATE OR REPLACE FUNCTION public.validate_cement_evaluation_target_unit()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.cement_evaluation_profiles profile
        JOIN public.cement_evaluation_parameter_map parameter_map
          ON parameter_map.profile_id = profile.id
        WHERE profile.cement_sample_id = NEW.cement_sample_id
          AND profile.is_active
          AND parameter_map.is_active
          AND parameter_map.canonical_code = NEW.canonical_code
          AND parameter_map.unit IS NOT NULL
          AND btrim(parameter_map.unit) <> ''
          AND lower(btrim(parameter_map.unit)) <> lower(btrim(NEW.unit))
          AND daterange(
                parameter_map.effective_from,
                parameter_map.effective_to,
                '[]'
              ) && daterange(NEW.effective_from, NEW.effective_to, '[]')
    ) THEN
        RAISE EXCEPTION
            'Target unit % does not match active parameter-map unit for %',
            NEW.unit,
            NEW.canonical_code
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_cement_evaluation_target_unit
    ON public.cement_evaluation_targets;
CREATE TRIGGER validate_cement_evaluation_target_unit
    BEFORE INSERT OR UPDATE ON public.cement_evaluation_targets
    FOR EACH ROW EXECUTE FUNCTION public.validate_cement_evaluation_target_unit();

CREATE OR REPLACE FUNCTION public.is_cement_evaluation_config_manager()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_profiles
        WHERE id = auth.uid()
          AND role IN ('admin', 'manager')
    );
$$;

CREATE OR REPLACE FUNCTION public.can_access_cement_evaluation_sample(
    target_sample_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    current_role TEXT;
    rules JSONB;
    allowed_plants JSONB;
    target_plant_id UUID;
    has_feature_permission BOOLEAN;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN false;
    END IF;

    SELECT role, access_rules
      INTO current_role, rules
      FROM public.user_profiles
     WHERE id = auth.uid();

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF current_role = 'admin' THEN
        RETURN true;
    END IF;

    has_feature_permission := COALESCE(
        (rules #>> '{permissions,analysis,cement_evaluation}')::BOOLEAN,
        false
    );

    IF NOT has_feature_permission THEN
        RETURN false;
    END IF;

    SELECT unit_row.plant_id
      INTO target_plant_id
      FROM public.sample_definitions sample_row
      JOIN public.sub_units sub_unit_row ON sub_unit_row.id = sample_row.sub_unit_id
      JOIN public.units unit_row ON unit_row.id = sub_unit_row.unit_id
     WHERE sample_row.id = target_sample_id;

    allowed_plants := COALESCE(
        rules #> '{permissions,scope,plants}',
        rules -> 'plants',
        rules -> 'allowed_plants'
    );

    -- Preserve existing app semantics: absent scope configuration means no
    -- additional plant restriction. An explicitly empty array means no access.
    IF allowed_plants IS NULL THEN
        RETURN true;
    END IF;

    RETURN allowed_plants ? '*'
        OR (
            target_plant_id IS NOT NULL
            AND allowed_plants ? target_plant_id::text
        );
END;
$$;

ALTER TABLE public.cement_evaluation_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cement_evaluation_parameter_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cement_evaluation_targets ENABLE ROW LEVEL SECURITY;

CREATE POLICY cement_evaluation_profiles_select_scoped
    ON public.cement_evaluation_profiles
    FOR SELECT TO authenticated
    USING (public.can_access_cement_evaluation_sample(cement_sample_id));

CREATE POLICY cement_evaluation_profiles_insert_admin_manager
    ON public.cement_evaluation_profiles
    FOR INSERT TO authenticated
    WITH CHECK (public.is_cement_evaluation_config_manager());

CREATE POLICY cement_evaluation_profiles_update_admin_manager
    ON public.cement_evaluation_profiles
    FOR UPDATE TO authenticated
    USING (public.is_cement_evaluation_config_manager())
    WITH CHECK (public.is_cement_evaluation_config_manager());

CREATE POLICY cement_evaluation_profiles_delete_admin_manager
    ON public.cement_evaluation_profiles
    FOR DELETE TO authenticated
    USING (public.is_cement_evaluation_config_manager());

CREATE POLICY cement_evaluation_parameter_map_select_scoped
    ON public.cement_evaluation_parameter_map
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.cement_evaluation_profiles profile
            WHERE profile.id = profile_id
              AND public.can_access_cement_evaluation_sample(
                    profile.cement_sample_id
                  )
        )
    );

CREATE POLICY cement_evaluation_parameter_map_insert_admin_manager
    ON public.cement_evaluation_parameter_map
    FOR INSERT TO authenticated
    WITH CHECK (public.is_cement_evaluation_config_manager());

CREATE POLICY cement_evaluation_parameter_map_update_admin_manager
    ON public.cement_evaluation_parameter_map
    FOR UPDATE TO authenticated
    USING (public.is_cement_evaluation_config_manager())
    WITH CHECK (public.is_cement_evaluation_config_manager());

CREATE POLICY cement_evaluation_parameter_map_delete_admin_manager
    ON public.cement_evaluation_parameter_map
    FOR DELETE TO authenticated
    USING (public.is_cement_evaluation_config_manager());

CREATE POLICY cement_evaluation_targets_select_scoped
    ON public.cement_evaluation_targets
    FOR SELECT TO authenticated
    USING (public.can_access_cement_evaluation_sample(cement_sample_id));

CREATE POLICY cement_evaluation_targets_insert_admin_manager
    ON public.cement_evaluation_targets
    FOR INSERT TO authenticated
    WITH CHECK (public.is_cement_evaluation_config_manager());

CREATE POLICY cement_evaluation_targets_update_admin_manager
    ON public.cement_evaluation_targets
    FOR UPDATE TO authenticated
    USING (public.is_cement_evaluation_config_manager())
    WITH CHECK (public.is_cement_evaluation_config_manager());

CREATE POLICY cement_evaluation_targets_delete_admin_manager
    ON public.cement_evaluation_targets
    FOR DELETE TO authenticated
    USING (public.is_cement_evaluation_config_manager());

GRANT SELECT, INSERT, UPDATE, DELETE
    ON public.cement_evaluation_profiles,
       public.cement_evaluation_parameter_map,
       public.cement_evaluation_targets
    TO authenticated;

CREATE OR REPLACE FUNCTION public.audit_cement_evaluation_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    changed_row JSONB;
    old_row JSONB;
    new_row JSONB;
BEGIN
    old_row := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END;
    new_row := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END;
    changed_row := COALESCE(new_row, old_row);

    INSERT INTO public.security_audit_logs (
        actor_user_id,
        action,
        target_type,
        target_id,
        metadata
    )
    VALUES (
        auth.uid(),
        'cement_evaluation.' || lower(TG_OP),
        TG_TABLE_NAME,
        changed_row ->> 'id',
        jsonb_build_object('old', old_row, 'new', new_row)
    );

    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE TRIGGER audit_cement_evaluation_profiles
    AFTER INSERT OR UPDATE OR DELETE ON public.cement_evaluation_profiles
    FOR EACH ROW EXECUTE FUNCTION public.audit_cement_evaluation_change();

CREATE TRIGGER audit_cement_evaluation_parameter_map
    AFTER INSERT OR UPDATE OR DELETE ON public.cement_evaluation_parameter_map
    FOR EACH ROW EXECUTE FUNCTION public.audit_cement_evaluation_change();

CREATE TRIGGER audit_cement_evaluation_targets
    AFTER INSERT OR UPDATE OR DELETE ON public.cement_evaluation_targets
    FOR EACH ROW EXECUTE FUNCTION public.audit_cement_evaluation_change();

-- ============================================================================
-- NATURAL-KEY SEED: CM 552 PCC / CM 553 PCC
-- ============================================================================

INSERT INTO public.cement_evaluation_profiles (
    cement_sample_id,
    qa_unit,
    xrd_sample_id,
    xrd_lag_method,
    xrd_lag_config,
    is_active,
    effective_from
)
SELECT
    cement_sample.id,
    cement_sample.name,
    xrd_sample.id,
    'CANDIDATE_WINDOW',
    jsonb_build_object(
        'candidate_day_offsets', jsonb_build_array(0, -1, -2),
        'weights', NULL,
        'confidence', 'LOW'
    ),
    true,
    DATE '2026-01-01'
FROM public.sample_definitions cement_sample
CROSS JOIN public.sample_definitions xrd_sample
WHERE cement_sample.name IN ('CM 552 PCC', 'CM 553 PCC')
  AND xrd_sample.name = 'CL 5 XRD (D)'
  AND NOT EXISTS (
      SELECT 1
      FROM public.cement_evaluation_profiles existing
      WHERE existing.cement_sample_id = cement_sample.id
        AND existing.is_active
        AND daterange(
              existing.effective_from,
              existing.effective_to,
              '[]'
            ) @> DATE '2026-01-01'
  );

WITH mapping_seed (
    source_type,
    source_role,
    source_parameter,
    canonical_code,
    display_name,
    unit,
    aggregation_method
) AS (
    VALUES
        ('CEMENT_QA', 'CEMENT', 'KT3D',       'KT3D',         'KT 3 Hari',       NULL, 'LAST'),
        ('CEMENT_QA', 'CEMENT', 'KT7D',       'KT7D',         'KT 7 Hari',       NULL, 'LAST'),
        ('CEMENT_QA', 'CEMENT', 'KT28D',      'KT28D',        'KT 28 Hari',      NULL, 'LAST'),
        ('CEMENT_QA', 'CEMENT', 'SetAwal',    'SET_AWAL',     'Setting Awal',    NULL, 'LAST'),
        ('CEMENT_QA', 'CEMENT', 'SetAkhir',   'SET_AKHIR',    'Setting Akhir',   NULL, 'LAST'),
        ('CEMENT_QA', 'CEMENT', 'NC',         'NC',           'Normal Consistency', '%', 'LAST'),
        ('CEMENT_QA', 'CEMENT', 'NC ( % )',   'NC',           'Normal Consistency', '%', 'LAST'),
        ('CEMENT_QA', 'CEMENT', 'SO3',        'SO3',          'SO3',             '%', 'LAST'),
        ('CEMENT_QA', 'CEMENT', 'Blaine',     'BLAINE',       'Blaine',          NULL, 'LAST'),
        ('CEMENT_QA', 'CEMENT', 'Res45',      'RES45',        'Residue 45',      '%', 'LAST'),
        ('CEMENT_QA', 'CEMENT', 'FCaO',       'FCAO_CEMENT',  'FCaO Cement',     '%', 'LAST'),
        ('CEMENT_QA', 'CEMENT', 'BTL',        'BTL',          'BTL',             '%', 'LAST'),
        ('CEMENT_QA', 'CEMENT', 'LOI',        'LOI',          'LOI',             '%', 'LAST'),
        ('CEMENT_QA', 'CEMENT', 'IKest',      'IKEST',        'IK Estimasi',     NULL, 'LAST'),
        ('CEMENT_QC', 'CEMENT', 'SO3',        'SO3',          'SO3',             '%', 'MEAN'),
        ('CEMENT_QC', 'CEMENT', 'Blaine',     'BLAINE',       'Blaine',          NULL, 'MEAN'),
        ('CEMENT_QC', 'CEMENT', 'Res45',      'RES45',        'Residue 45',      '%', 'MEAN'),
        ('CEMENT_QC', 'CEMENT', 'FCaO',       'FCAO_CEMENT',  'FCaO Cement',     '%', 'MEAN'),
        ('CEMENT_QC', 'CEMENT', 'H2O',        'H2O_CEMENT',   'H2O Cement',      '%', 'MEAN'),
        ('CEMENT_QC', 'CEMENT', 'BTL',        'BTL',          'BTL',             '%', 'MEAN'),
        ('CEMENT_QC', 'CEMENT', 'LOI',        'LOI',          'LOI',             '%', 'MEAN'),
        ('CEMENT_QC', 'CEMENT', 'IKest',      'IKEST',        'IK Estimasi',     NULL, 'MEAN'),
        ('CEMENT_QC', 'CEMENT', 'persCL',     'CL_PCT',       'Clinker',         '%', 'MEAN'),
        ('CEMENT_QC', 'CEMENT', 'persGY',     'GY_PCT',       'Gypsum',          '%', 'MEAN'),
        ('CEMENT_QC', 'CEMENT', 'persLS',     'LS_PCT',       'Limestone',       '%', 'MEAN'),
        ('CEMENT_QC', 'CEMENT', 'persTR',     'TR_PCT',       'Trass',           '%', 'MEAN'),
        ('CEMENT_QC', 'CEMENT', 'CKD',        'CKD_PCT',      'CKD',             '%', 'MEAN'),
        ('FEEDER',    'CLINKER', 'C3S',       'CLINKER_C3S',  'C3S Clinker',     '%', 'MEAN'),
        ('FEEDER',    'CLINKER', 'C2S',       'CLINKER_C2S',  'C2S Clinker',     '%', 'MEAN'),
        ('FEEDER',    'CLINKER', 'C3A',       'CLINKER_C3A',  'C3A Clinker',     '%', 'MEAN'),
        ('FEEDER',    'CLINKER', 'FCaO',      'CLINKER_FCAO', 'FCaO Clinker',   '%', 'MEAN'),
        ('FEEDER',    'GYPSUM',  'H2O',       'GY_H2O',       'H2O Gypsum',      '%', 'MEAN'),
        ('FEEDER',    'LIMESTONE','H2O',      'LS_H2O',       'H2O Limestone',   '%', 'MEAN'),
        ('FEEDER',    'TRASS',   'H2O',       'TR_H2O',       'H2O Trass',       '%', 'MEAN'),
        ('XRD',       'CLINKER', 'Alite-M1',  'ALITE_M1',     'Alite M1',        '%', 'MEAN'),
        ('XRD',       'CLINKER', 'Alite-M3',  'ALITE_M3',     'Alite M3',        '%', 'MEAN'),
        ('XRD',       'CLINKER', 'C2S-Beta',  'C2S_BETA',     'C2S Beta',        '%', 'MEAN'),
        ('XRD',       'CLINKER', 'C2S-Gamma', 'C2S_GAMMA',    'C2S Gamma',       '%', 'MEAN'),
        ('XRD',       'CLINKER', 'C3A-Cubic', 'C3A_CUBIC',    'C3A Cubic',       '%', 'MEAN'),
        ('XRD',       'CLINKER', 'C3A-Ortho', 'C3A_ORTHO',    'C3A Ortho',       '%', 'MEAN'),
        ('XRD',       'CLINKER', 'FCaO',      'XRD_FCAO',     'FCaO XRD',        '%', 'MEAN')
),
profile_source AS (
    SELECT
        profile.id AS profile_id,
        profile.effective_from,
        profile.effective_to,
        profile.xrd_sample_id,
        cement_sample.id AS cement_sample_id,
        cement_sample.name AS cement_sample_name
    FROM public.cement_evaluation_profiles profile
    JOIN public.sample_definitions cement_sample
      ON cement_sample.id = profile.cement_sample_id
    WHERE profile.is_active
      AND cement_sample.name IN ('CM 552 PCC', 'CM 553 PCC')
),
resolved_mapping AS (
    SELECT
        profile_source.profile_id,
        mapping_seed.*,
        CASE
            WHEN mapping_seed.source_type = 'CEMENT_QA' THEN NULL
            WHEN mapping_seed.source_type = 'CEMENT_QC'
                THEN profile_source.cement_sample_id
            WHEN mapping_seed.source_type = 'XRD'
                THEN profile_source.xrd_sample_id
            ELSE source_sample.id
        END AS source_sample_id,
        CASE
            WHEN mapping_seed.source_type = 'CEMENT_QA'
                THEN 'lab_results'
            WHEN mapping_seed.source_type = 'CEMENT_QC'
             AND mapping_seed.canonical_code IN (
                    'CL_PCT',
                    'GY_PCT',
                    'LS_PCT',
                    'TR_PCT',
                    'CKD_PCT'
                 )
                THEN 'production_values'
            ELSE 'values'
        END AS source_field,
        profile_source.effective_from,
        profile_source.effective_to
    FROM profile_source
    CROSS JOIN mapping_seed
    LEFT JOIN public.sample_definitions source_sample
      ON source_sample.name = CASE
          WHEN mapping_seed.source_type <> 'FEEDER' THEN NULL
          WHEN mapping_seed.source_role = 'CLINKER'
              THEN CASE profile_source.cement_sample_name
                  WHEN 'CM 552 PCC' THEN 'CL 552'
                  WHEN 'CM 553 PCC' THEN 'CL 553'
              END
          WHEN mapping_seed.source_role = 'GYPSUM'
              THEN CASE profile_source.cement_sample_name
                  WHEN 'CM 552 PCC' THEN 'GY 552'
                  WHEN 'CM 553 PCC' THEN 'GY 553'
              END
          WHEN mapping_seed.source_role = 'LIMESTONE'
              THEN CASE profile_source.cement_sample_name
                  WHEN 'CM 552 PCC' THEN 'LS 552'
                  WHEN 'CM 553 PCC' THEN 'LS 553'
              END
          WHEN mapping_seed.source_role = 'TRASS'
              THEN CASE profile_source.cement_sample_name
                  WHEN 'CM 552 PCC' THEN 'TR 552'
                  WHEN 'CM 553 PCC' THEN 'TR 553'
              END
      END
)
INSERT INTO public.cement_evaluation_parameter_map (
    profile_id,
    source_type,
    source_role,
    source_sample_id,
    source_field,
    source_parameter,
    canonical_code,
    display_name,
    unit,
    conversion_factor,
    aggregation_method,
    include_zero,
    is_active,
    effective_from,
    effective_to
)
SELECT
    seed.profile_id,
    seed.source_type,
    seed.source_role,
    seed.source_sample_id,
    seed.source_field,
    seed.source_parameter,
    seed.canonical_code,
    seed.display_name,
    seed.unit,
    1,
    seed.aggregation_method,
    true,
    true,
    seed.effective_from,
    seed.effective_to
FROM resolved_mapping seed
WHERE (seed.source_type = 'CEMENT_QA' OR seed.source_sample_id IS NOT NULL)
  AND NOT EXISTS (
      SELECT 1
      FROM public.cement_evaluation_parameter_map existing
      WHERE existing.profile_id = seed.profile_id
        AND existing.source_type = seed.source_type
        AND existing.source_role = seed.source_role
        AND existing.source_field = seed.source_field
        AND existing.source_parameter = seed.source_parameter
        AND existing.is_active
        AND daterange(
              existing.effective_from,
              existing.effective_to,
              '[]'
            ) && daterange(seed.effective_from, seed.effective_to, '[]')
  );

COMMENT ON TABLE public.cement_evaluation_profiles IS
    'Effective-dated source profile for one cement product/sample.';
COMMENT ON TABLE public.cement_evaluation_parameter_map IS
    'Source-role-aware mapping from QC, QA, feeder, and XRD parameters to canonical codes.';
COMMENT ON TABLE public.cement_evaluation_targets IS
    'Approved/draft effective-dated targets used by the cement evaluation engine.';

-- Rollback (manual, only before dependent API/config data is in use):
--   DROP TABLE public.cement_evaluation_targets;
--   DROP TABLE public.cement_evaluation_parameter_map;
--   DROP TABLE public.cement_evaluation_profiles;
--   DROP FUNCTION public.audit_cement_evaluation_change();
--   DROP FUNCTION public.can_access_cement_evaluation_sample(UUID);
--   DROP FUNCTION public.is_cement_evaluation_config_manager();
--   DROP FUNCTION public.validate_cement_evaluation_target_unit();
--   DROP FUNCTION public.set_cement_evaluation_updated_at();
