-- Add schedule_start_time column to sample_definitions table
-- This field stores the starting hour for sampling (e.g., "02:00")
-- Samples will be scheduled at even hours starting from this time, looping based on interval

ALTER TABLE sample_definitions
ADD COLUMN IF NOT EXISTS schedule_start_time TEXT DEFAULT '00:00';
