-- Add plant_ids column to lims_hourly_recipients
ALTER TABLE lims_hourly_recipients 
ADD COLUMN IF NOT EXISTS plant_ids UUID[] DEFAULT NULL;

-- Comment on column
COMMENT ON COLUMN lims_hourly_recipients.plant_ids IS 'Array of plant IDs this recipient is subscribed to. NULL or empty means ALL plants.';
