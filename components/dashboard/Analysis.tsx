import React, { useState } from 'react';
import { TrendsView } from './TrendsView';
import { HistogramReportTab } from '../reports/HistogramReportTab';
import { LabComparisonReportTab } from '../reports/LabComparisonReportTab';
import { ExecutiveSummaryReportTab } from '../reports/ExecutiveSummaryReportTab';
import { CoatingBehaviorView } from '../reports/CoatingBehaviorView';
import { useQueryMetadata } from '../../hooks';
import { useAuthStore } from '../../stores/authStore';
import { UserProfile } from '../../types';
import { AbnormalityView } from './AbnormalityView';

interface AnalysisProps {
    /** Controlled by parent route — determines which tab is shown. */
    activeTab?: 'trends' | 'histogram' | 'lab-comparison' | 'executive-summary' | 'abnormality' | 'coating-behavior';
    /** Optional: pass userProfile from parent to avoid reading from store */
    userProfile?: UserProfile | null;
}

export const Analysis: React.FC<AnalysisProps> = ({
    activeTab = 'trends',
    userProfile: userProfileProp,
}) => {
    const [trendRange, setTrendRange] = useState<number>(1);

    // Self-fetch metadata instead of relying on prop drilling from Dashboard
    const { plants, units, subUnits, samples, parameters } = useQueryMetadata();
    const storeProfile = useAuthStore((s) => s.userProfile);
    const userProfile = userProfileProp ?? storeProfile;

    return (
        <div className="qc-analytics-content">
            {activeTab === 'trends' && (
                <TrendsView
                    plants={plants}
                    units={units}
                    subUnits={subUnits}
                    samples={samples}
                    parameters={parameters}
                    records={[]}
                    trendRange={trendRange}
                    onTrendRangeChange={setTrendRange}
                />
            )}
            {activeTab === 'histogram' && (
                <HistogramReportTab />
            )}
            {activeTab === 'lab-comparison' && (
                <LabComparisonReportTab />
            )}
            {activeTab === 'executive-summary' && (
                <ExecutiveSummaryReportTab userProfile={userProfile || null} />
            )}
            {activeTab === 'abnormality' && (
                <AbnormalityView />
            )}
            {activeTab === 'coating-behavior' && (
                <CoatingBehaviorView />
            )}
        </div>
    );
};
