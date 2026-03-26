import React from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { useTheme } from '../ThemeProvider';
import { cn } from '../../lib/cn';

export interface ChartProps {
    option: EChartsOption;
    height?: string | number;
    loading?: boolean;
    className?: string;
    onEvents?: Record<string, Function>;
}

export function Chart({
    option,
    height = 300,
    loading = false,
    className,
    onEvents
}: ChartProps) {
    const { theme } = useTheme();
    // Ensure the theme resolved string is passed correctly as "light" or "dark" 
    // since useTheme might return 'system' too. In a real app we'd resolve 'system' to light/dark.
    // For ECharts, passing undefined means default (light), passing 'dark' means dark.

    const resolvedTheme = theme === 'system' ?
        (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') :
        theme;

    return (
        <div className={cn("relative w-full", className)} style={{ height }}>
            <ReactECharts
                option={option}
                style={{ height: '100%', width: '100%' }}
                showLoading={loading}
                theme={resolvedTheme === 'dark' ? 'dark' : undefined}
                opts={{ renderer: 'canvas' }}
                onEvents={onEvents}
                notMerge={true}
                lazyUpdate={true}
            />
        </div>
    );
}
