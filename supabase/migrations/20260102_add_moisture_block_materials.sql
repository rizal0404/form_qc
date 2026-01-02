-- Migration: Add moisture_block_materials routing table
-- Purpose: Links "block" samples (e.g., RM 411) to material samples (e.g., LS 411, CY 411)
-- This enables dynamic material configuration for the Moisture Report feature

CREATE TABLE IF NOT EXISTS moisture_block_materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  block_sample_id UUID NOT NULL REFERENCES sample_definitions(id) ON DELETE CASCADE,
  material_sample_id UUID NOT NULL REFERENCES sample_definitions(id) ON DELETE CASCADE,
  display_label VARCHAR(50) NOT NULL, -- Short label for header, e.g., "LS", "Clay", "Silika"
  display_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  
  UNIQUE(block_sample_id, material_sample_id)
);

-- Index for fast lookup by block
CREATE INDEX IF NOT EXISTS idx_moisture_block_materials_block 
  ON moisture_block_materials(block_sample_id);

-- Index for ordering
CREATE INDEX IF NOT EXISTS idx_moisture_block_materials_order 
  ON moisture_block_materials(block_sample_id, display_order);

-- Enable RLS
ALTER TABLE moisture_block_materials ENABLE ROW LEVEL SECURITY;

-- Policy: All authenticated users can read
CREATE POLICY "Authenticated users can read moisture_block_materials"
  ON moisture_block_materials FOR SELECT
  TO authenticated USING (true);

-- Policy: Only admins can manage (insert, update, delete)
CREATE POLICY "Admins can manage moisture_block_materials"
  ON moisture_block_materials FOR ALL
  TO authenticated USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.role = 'admin'
    )
  );

COMMENT ON TABLE moisture_block_materials IS 'Routing table linking moisture report blocks to their material samples';
COMMENT ON COLUMN moisture_block_materials.block_sample_id IS 'The parent block sample (e.g., RM 411)';
COMMENT ON COLUMN moisture_block_materials.material_sample_id IS 'The material sample that provides moisture data (e.g., LS 411)';
COMMENT ON COLUMN moisture_block_materials.display_label IS 'Short label to display in report header (e.g., LS, Clay)';
COMMENT ON COLUMN moisture_block_materials.display_order IS 'Order of materials within the block';
