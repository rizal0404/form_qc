-- Add setpoint columns to hourly_report_items
ALTER TABLE hourly_report_items 
ADD COLUMN IF NOT EXISTS show_setpoint BOOLEAN DEFAULT false;

ALTER TABLE hourly_report_items 
ADD COLUMN IF NOT EXISTS setpoint_parameters TEXT[];

ALTER TABLE hourly_report_items 
ADD COLUMN IF NOT EXISTS setpoint_labels TEXT;
