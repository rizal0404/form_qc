-- Migration: Add is_visible_in_spreadsheet column to parameters table
-- This allows hiding/showing specific parameters in SpreadsheetView

ALTER TABLE parameters
ADD COLUMN is_visible_in_spreadsheet BOOLEAN DEFAULT true;

-- Comment for documentation
COMMENT ON COLUMN parameters.is_visible_in_spreadsheet IS 'Controls whether parameter is visible in SpreadsheetView. Defaults to true (visible).';
