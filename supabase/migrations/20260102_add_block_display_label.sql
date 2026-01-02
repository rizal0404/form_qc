-- Add block_display_label to moisture_block_materials
-- This allows users to customize the block name shown in the report (e.g., "Line 1" instead of "RM 411")

ALTER TABLE moisture_block_materials 
ADD COLUMN IF NOT EXISTS block_display_label VARCHAR(100);

-- Comment on column
COMMENT ON COLUMN moisture_block_materials.block_display_label IS 'Custom label for the block header. If null, uses the block sample name.';
