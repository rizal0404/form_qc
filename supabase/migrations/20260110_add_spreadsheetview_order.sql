-- Migration: Add spreadsheetview_order column to parameters table
-- This allows customizing column order specifically for SpreadsheetView
-- without affecting other views that use order_index

ALTER TABLE parameters
ADD COLUMN spreadsheetview_order INTEGER;

-- Initialize with existing order_index values for consistency
UPDATE parameters SET spreadsheetview_order = order_index;

-- Add comment for documentation
COMMENT ON COLUMN parameters.spreadsheetview_order IS 'Custom column order for SpreadsheetView. Falls back to order_index if NULL.';
