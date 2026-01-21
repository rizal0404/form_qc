import React, { useState } from 'react';
import { TrendsView } from './TrendsView';
import { HistogramReportTab } from '../reports/HistogramReportTab';
import { LabComparisonReportTab } from '../reports/LabComparisonReportTab';
import { ExecutiveSummaryReportTab } from '../reports/ExecutiveSummaryReportTab';
import { ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord, UserProfile } from '../../types';
import { TrendingUp, BarChart2, GitCompare, ClipboardList, AlertTriangle } from 'lucide-react';
import { AbnormalityView } from './AbnormalityView';

interface AnalysisProps {
    userProfile?: UserProfile | null;
    units: ProductionUnit[];
    subUnits: SubUnit[];
    samples: SampleDefinition[];
    parameters: AnalysisParameter[];
    records: AnalysisRecord[];
    activeTab?: 'trends' | 'histogram' | 'lab-comparison' | 'executive-summary' | 'abnormality'; // Controlled by parent
}

export const Analysis: React.FC<AnalysisProps> = ({
    userProfile,
    units,
    subUnits,
    samples,
    parameters,
    records,
    activeTab = 'trends'
}) => {
    const [trendRange, setTrendRange] = useState<number>(1);

    // If we want internal navigation within Analysis without changing URL, we can use local state.
    // But the request implies the Sidebar (URL) drives this.
    // So we just use the prop. But what if user clicks the button?
    // We should probably update the URL hash.

    const handleTabChange = (tab: 'trends' | 'histogram' | 'lab-comparison' | 'executive-summary' | 'abnormality') => {
        window.location.hash = `#analysis/${tab}`;
    };

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Analysis</h2>
                    <p className="text-slate-500 dark:text-slate-400 text-sm">Visualize trends and distribution of quality data.</p>
                </div>

                <div className="bg-white dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm flex items-center transition-colors">
                    <button
                        onClick={() => handleTabChange('trends')}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${activeTab === 'trends'
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                    >
                        <TrendingUp size={16} />
                        Trends
                    </button>
                    <button
                        onClick={() => handleTabChange('histogram')}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${activeTab === 'histogram'
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                    >
                        <BarChart2 size={16} />
                        Histogram
                    </button>
                    <button
                        onClick={() => handleTabChange('lab-comparison')}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${activeTab === 'lab-comparison'
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                    >
                        <GitCompare size={16} />
                        Komparasi
                    </button>
                    <button
                        onClick={() => handleTabChange('executive-summary')}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${activeTab === 'executive-summary'
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                    >
                        <ClipboardList size={16} />
                        Executive
                    </button>
                    <button
                        onClick={() => handleTabChange('abnormality')}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${activeTab === 'abnormality'
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                    >
                        <AlertTriangle size={16} />
                        Abnormalitas
                    </button>
                </div>
            </div>

            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                {activeTab === 'trends' && (
                    <TrendsView
                        units={units}
                        subUnits={subUnits}
                        samples={samples}
                        parameters={parameters}
                        records={records}
                        trendRange={trendRange}
                        onTrendRangeChange={setTrendRange}
                    />
                )}
                {activeTab === 'histogram' && (
                    <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200/60 dark:border-slate-700/60 shadow-sm p-6 transition-colors">
                        <HistogramReportTab />
                    </div>
                )}
                {activeTab === 'lab-comparison' && (
                    <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200/60 dark:border-slate-700/60 shadow-sm p-6 transition-colors">
                        <LabComparisonReportTab />
                    </div>
                )}
                {activeTab === 'executive-summary' && (
                    <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200/60 dark:border-slate-700/60 shadow-sm p-6 overflow-hidden transition-colors">
                        <ExecutiveSummaryReportTab userProfile={userProfile || null} />
                    </div>
                )}
                {activeTab === 'abnormality' && (
                    <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200/60 dark:border-slate-700/60 shadow-sm transition-colors">
                        <AbnormalityView />
                    </div>
                )}
            </div>
        </div>
    );
};
