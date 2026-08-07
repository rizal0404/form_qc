-- CEM-EVAL-803 / PSD-501: expose versioned PSD measurements as optional,
-- effective-dated supporting evidence in Cement Evaluation.
-- Local migration only. Do not apply remotely without the repository rollout gate.

BEGIN;

ALTER TABLE public.cement_evaluation_parameter_map
    DROP CONSTRAINT IF EXISTS cement_evaluation_parameter_map_source_type_check,
    DROP CONSTRAINT IF EXISTS cement_evaluation_parameter_map_source_field_check,
    DROP CONSTRAINT IF EXISTS cement_evaluation_parameter_map_source_sample_check;

ALTER TABLE public.cement_evaluation_parameter_map
    ADD CONSTRAINT cement_evaluation_parameter_map_source_type_check
        CHECK (source_type IN ('CEMENT_QC', 'CEMENT_QA', 'FEEDER', 'XRD', 'PSD')),
    ADD CONSTRAINT cement_evaluation_parameter_map_source_field_check
        CHECK (source_field IN (
            'values', 'production_values', 'lab_results',
            'psd_metrics', 'result_sizes'
        )),
    ADD CONSTRAINT cement_evaluation_parameter_map_source_sample_check
        CHECK (
            (
                source_type = 'CEMENT_QA'
                AND source_sample_id IS NULL
                AND source_field = 'lab_results'
            )
            OR
            (
                source_type = 'PSD'
                AND source_sample_id IS NOT NULL
                AND source_field IN ('psd_metrics', 'result_sizes')
            )
            OR
            (
                source_type NOT IN ('CEMENT_QA', 'PSD')
                AND source_sample_id IS NOT NULL
                AND source_field IN ('values', 'production_values')
            )
        );

WITH default_psd_mapping (
    canonical_code,
    display_name,
    unit,
    source_parameter
) AS (
    VALUES
        ('PSD_DX10', 'Dx10', 'µm', 'dx10Um'),
        ('PSD_DX50', 'Dx50', 'µm', 'dx50Um'),
        ('PSD_DX90', 'Dx90', 'µm', 'dx90Um'),
        ('PSD_BELOW_3', 'Di bawah 3 µm', '%', 'below3UmPct'),
        ('PSD_RANGE_3_30', 'Rentang 3–30 µm', '%', 'range3To30FormulaPct'),
        ('PSD_ABOVE_45', 'Di atas 45 µm', '%', 'above45UmPct'),
        ('PSD_SPAN', 'Span', NULL, 'span'),
        ('PSD_SSA', 'Specific surface area', NULL, 'specificSurfaceArea'),
        ('PSD_UNIFORMITY', 'Uniformity', NULL, 'uniformity')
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
    valid_min,
    valid_max,
    include_zero,
    is_active,
    effective_from,
    effective_to
)
SELECT
    profile.id,
    'PSD',
    'CEMENT',
    profile.cement_sample_id,
    'psd_metrics',
    default_map.source_parameter,
    default_map.canonical_code,
    default_map.display_name,
    default_map.unit,
    1,
    'MEAN',
    NULL,
    NULL,
    true,
    true,
    GREATEST(profile.effective_from, DATE '2026-06-01'),
    profile.effective_to
FROM public.cement_evaluation_profiles profile
CROSS JOIN default_psd_mapping default_map
WHERE profile.is_active
  AND (profile.effective_to IS NULL OR profile.effective_to >= DATE '2026-06-01')
  AND NOT EXISTS (
      SELECT 1
      FROM public.cement_evaluation_parameter_map existing
      WHERE existing.profile_id = profile.id
        AND existing.source_type = 'PSD'
        AND existing.source_role = 'CEMENT'
        AND existing.source_field = 'psd_metrics'
        AND existing.source_parameter = default_map.source_parameter
        AND existing.canonical_code = default_map.canonical_code
        AND existing.is_active
  );

DROP POLICY IF EXISTS psd_cements_analysis_select_cement_evaluation
    ON public.psd_cements_analysis;
CREATE POLICY psd_cements_analysis_select_cement_evaluation
    ON public.psd_cements_analysis
    FOR SELECT
    TO authenticated
    USING (
        record_status = 'ACTIVE'
        AND public.can_access_cement_evaluation_sample(cement_sample_id)
    );

COMMENT ON POLICY psd_cements_analysis_select_cement_evaluation
    ON public.psd_cements_analysis IS
    'Allows plant-scoped Cement Evaluation readers to consume active PSD supporting evidence without granting PSD upload/manage access.';

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Rollback plan (review data first): retire/delete seeded PSD mappings, drop the
-- added policy, then restore the prior source_type/source_field/sample checks.
