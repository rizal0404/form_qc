-- Migration: Add RLS policy for operator/analyst to insert abnormality records
-- This allows operators and analysts to add new abnormality descriptions from AnalysisModal
-- without requiring Configuration menu "Full" access

-- Allow operators and analysts to INSERT new abnormality records
CREATE POLICY "Operators and analysts can insert abnormality records"
    ON abnormality_records FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM user_profiles
            WHERE user_profiles.id = auth.uid()
            AND user_profiles.role IN ('operator', 'analyst')
        )
    );
