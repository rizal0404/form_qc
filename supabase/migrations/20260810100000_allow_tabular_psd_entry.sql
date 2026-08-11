-- Allow PSD provenance from flat CSV/XLSX exports whose header starts on row 1
-- and measurement rows start on row 2. Legacy A:BQ workbook rows 4-34 remain
-- valid. This migration does not mutate PSD measurements or import batches.

BEGIN;

ALTER TABLE public.psd_cements_analysis
    DROP CONSTRAINT IF EXISTS psd_cements_analysis_source_excel_row_check;

ALTER TABLE public.psd_cements_analysis
    ADD CONSTRAINT psd_cements_analysis_source_excel_row_check
    CHECK (source_excel_row BETWEEN 2 AND 32767);

COMMENT ON COLUMN public.psd_cements_analysis.source_excel_row IS
    'One-based row number in the submitted source. Legacy workbooks use 4-34; flat CSV/XLSX sources may start at row 2.';

COMMIT;

-- Rollback (only before committing any tabular source row outside 4-34):
-- BEGIN;
-- ALTER TABLE public.psd_cements_analysis
--   DROP CONSTRAINT IF EXISTS psd_cements_analysis_source_excel_row_check;
-- ALTER TABLE public.psd_cements_analysis
--   ADD CONSTRAINT psd_cements_analysis_source_excel_row_check
--   CHECK (source_excel_row BETWEEN 4 AND 34);
-- COMMIT;
