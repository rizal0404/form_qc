\set ON_ERROR_STOP on

DO $$
BEGIN
    IF current_database() <> 'smart_assistant_sa102_disposable' THEN
        RAISE EXCEPTION 'SA-201 row-cap fixture is allowed only in the disposable SA-102 database';
    END IF;
END;
$$;

-- Synthetic, non-operational rows exercise the bounded 10,000-row reader cap.
INSERT INTO public.analysis_records (
    id, sample_definition_id, scheduled_time, status, values, validation_status
)
SELECT ('70000000-0000-4000-8000-' || lpad(series.value::text, 12, '0'))::uuid,
       '00000000-0000-0000-0000-000000000401'::uuid,
       '2026-01-01T00:00:00.000Z'::timestamptz + series.value * interval '1 millisecond',
       'completed', '{"SiO2":20}'::jsonb, 'validated'
  FROM generate_series(1, 10000) AS series(value);
