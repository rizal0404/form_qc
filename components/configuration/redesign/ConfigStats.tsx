import React from 'react';
import { Factory, TestTube2, AlertTriangle, Clock } from 'lucide-react';

interface StatsCardProps {
    title: string;
    value: string | number;
    subtext: string;
    icon: React.ElementType;
    iconColorClass: string;
    iconBgClass: string;
    statusBadge?: {
        text: string;
        bgClass: string;
        textClass: string;
    };
    progress?: number; // 0-100
    progressColorClass?: string;
}

const StatsCard: React.FC<StatsCardProps> = ({
    title, value, subtext, icon: Icon, iconColorClass, iconBgClass, statusBadge, progress, progressColorClass
}) => (
    <div className="bg-surface-light dark:bg-surface-dark p-5 rounded-lg border border-border-light dark:border-border-dark shadow-sm hover:shadow-md transition-shadow">
        <div className="flex justify-between items-start mb-4">
            <div className={`p-2 rounded-md ${iconBgClass} ${iconColorClass}`}>
                <Icon size={24} />
            </div>
            {statusBadge && (
                <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${statusBadge.bgClass} ${statusBadge.textClass}`}>
                    {statusBadge.text}
                </span>
            )}
        </div>
        <div className="flex flex-col">
            <span className="text-slate-500 text-sm font-medium">{title}</span>
            <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold text-slate-900 dark:text-white">{value}</span>
                <span className="text-xs text-slate-400">{subtext}</span>
            </div>
            {progress !== undefined && (
                <div className="w-full bg-slate-100 dark:bg-slate-700 rounded-full h-1.5 mt-2">
                    <div className={`h-1.5 rounded-full ${progressColorClass}`} style={{ width: `${progress}%` }}></div>
                </div>
            )}
        </div>
    </div>
);

export const ConfigStats: React.FC<{ plantsCount: number, activeDefinitions: number }> = ({ plantsCount, activeDefinitions }) => {
    return (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 shrink-0">
            <StatsCard
                title="Total Plants"
                value={plantsCount}
                subtext="sites online"
                icon={Factory}
                iconColorClass="text-blue-600 dark:text-blue-400"
                iconBgClass="bg-blue-50 dark:bg-blue-900/20"
                statusBadge={{ text: "Stable", bgClass: "bg-green-100 dark:bg-green-900/30", textClass: "text-green-800 dark:text-green-400" }}
            />

            <StatsCard
                title="Active Definitions"
                value={activeDefinitions}
                subtext="sampling points"
                icon={TestTube2}
                iconColorClass="text-primary"
                iconBgClass="bg-primary/10"
                statusBadge={{ text: "+5 New", bgClass: "bg-primary/10", textClass: "text-primary" }}
            />

            <StatsCard
                title="Pending Validations"
                value="12"
                subtext="awaiting review"
                icon={AlertTriangle}
                iconColorClass="text-orange-600 dark:text-orange-400"
                iconBgClass="bg-orange-50 dark:bg-orange-900/20"
                statusBadge={{ text: "Action Req.", bgClass: "bg-orange-100 dark:bg-orange-900/30", textClass: "text-orange-800 dark:text-orange-400" }}
            />

            <StatsCard
                title="Current Shift"
                value="Day - B"
                subtext="Ends in 2h 15m"
                icon={Clock}
                iconColorClass="text-purple-600 dark:text-purple-400"
                iconBgClass="bg-purple-50 dark:bg-purple-900/20"
                progress={75}
                progressColorClass="bg-purple-500"
            />
        </div>
    );
};
