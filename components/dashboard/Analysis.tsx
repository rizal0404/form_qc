import React, { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { TrendsView } from './TrendsView';
import { HistogramReportTab } from '../reports/HistogramReportTab';
import { LabComparisonReportTab } from '../reports/LabComparisonReportTab';
import { ExecutiveSummaryReportTab } from '../reports/ExecutiveSummaryReportTab';
import { CoatingBehaviorView } from '../reports/CoatingBehaviorView';
import { useQueryMetadata } from '../../hooks';
import { useAuthStore } from '../../stores/authStore';
import { useAppStore } from '../../stores/appStore';
import { UserProfile } from '../../types';
import { TrendingUp, BarChart2, GitCompare, ClipboardList, AlertTriangle, Layers } from 'lucide-react';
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
    const navigate = useNavigate();
    const [trendRange, setTrendRange] = useState<number>(1);

    // Self-fetch metadata instead of relying on prop drilling from Dashboard
    const { plants, units, subUnits, samples, parameters } = useQueryMetadata();
    const storeProfile = useAuthStore((s) => s.userProfile);
    const userProfile = userProfileProp ?? storeProfile;
    const { selectedPlantId } = useAppStore();

    // Navigate to a tab using the router — updates URL + triggers RBAC guard
    const handleTabChange = (tab: 'trends' | 'histogram' | 'lab-comparison' | 'executive-summary' | 'abnormality' | 'coating-behavior') => {
        navigate({ to: `/dashboard/analysis/${tab}` });
    };

    return (
        <div className="flex flex-col gap-2 h-full">
            {/* Tab Navigator — compact, no title header */}
            <div className="flex items-center">
                <div className="bg-white dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm flex items-center gap-0.5 transition-colors">
                    <button
                        onClick={() => handleTabChange('trends')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeTab === 'trends'
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                    >
                        <TrendingUp size={14} />
                        Trends
                    </button>
                    <button
                        onClick={() => handleTabChange('histogram')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeTab === 'histogram'
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                    >
                        <BarChart2 size={14} />
                        Histogram
                    </button>
                    <button
                        onClick={() => handleTabChange('lab-comparison')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeTab === 'lab-comparison'
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                    >
                        <GitCompare size={14} />
                        Komparasi
                    </button>
                    <button
                        onClick={() => handleTabChange('executive-summary')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeTab === 'executive-summary'
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                    >
                        <ClipboardList size={14} />
                        Executive
                    </button>
                    <button
                        onClick={() => handleTabChange('abnormality')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeTab === 'abnormality'
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                    >
                        <AlertTriangle size={14} />
                        Abnormalitas
                    </button>
                    <button
                        onClick={() => handleTabChange('coating-behavior')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeTab === 'coating-behavior'
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                    >
                        <Layers size={14} />
                        Coating
                    </button>
                </div>
            </div>

            {/* Tab Content — no extra wrapper padding, components manage their own layout */}
            <div className="flex-1 min-h-0 animate-in fade-in slide-in-from-bottom-2 duration-300">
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
        </div>
    );
};
