-- Migration: Fix DELETE policy for analysis_abnormalities to include operator role
-- This allows operators to remove abnormalities when saving analysis records

-- Drop the existing restrictive DELETE policy
DROP POLICY IF EXISTS "Users can delete their own analysis abnormalities" ON analysis_abnormalities;

-- Create updated DELETE policy that includes operator role
CREATE POLICY "Users can delete their own analysis abnormalities"
    ON analysis_abnormalities FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM analysis_records ar
            WHERE ar.id = analysis_abnormalities.analysis_record_id
            AND (ar.entered_by = auth.uid() OR EXISTS (
                SELECT 1 FROM user_profiles
                WHERE user_profiles.id = auth.uid()
                AND user_profiles.role IN ('admin', 'manager', 'analyst', 'operator')
            ))
        )
    );

-- Also update the UPDATE policy to include operator role for consistency
DROP POLICY IF EXISTS "Users can update their own analysis abnormalities" ON analysis_abnormalities;

CREATE POLICY "Users can update their own analysis abnormalities"
    ON analysis_abnormalities FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM analysis_records ar
            WHERE ar.id = analysis_abnormalities.analysis_record_id
            AND (ar.entered_by = auth.uid() OR EXISTS (
                SELECT 1 FROM user_profiles
                WHERE user_profiles.id = auth.uid()
                AND user_profiles.role IN ('admin', 'manager', 'analyst', 'operator')
            ))
        )
    );
