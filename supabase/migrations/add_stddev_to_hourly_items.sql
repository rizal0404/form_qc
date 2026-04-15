-- Add standard deviation columns to hourly_report_items
ALTER TABLE hourly_report_items 
ADD COLUMN IF NOT EXISTS show_stddev BOOLEAN DEFAULT false;

ALTER TABLE hourly_report_items 
ADD COLUMN IF NOT EXISTS stddev_parameters TEXT[];

ALTER TABLE hourly_report_items 
ADD COLUMN IF NOT EXISTS stddev_labels TEXT;
