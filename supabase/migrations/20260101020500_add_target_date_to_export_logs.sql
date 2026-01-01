ALTER TABLE export_logs ADD COLUMN target_date DATE;
CREATE INDEX idx_export_logs_target_date ON export_logs(target_date);
