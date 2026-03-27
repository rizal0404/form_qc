import React, { useMemo } from 'react';
import { Chart } from './ui/Chart';
import type { EChartsOption } from 'echarts';

interface DataPoint {
  label: string;
  value: number | null;
  timestamp: number;
  isGapMarker?: boolean;
  gapDuration?: string;
}

interface Props {
  title: string;
  data: DataPoint[];
  minValid?: number;
  maxValid?: number;
  unit: string;
  color?: string;
  yMode?: 'auto' | 'manual';
  yMin?: number;
  yMax?: number;
  xMode?: 'auto' | 'detail';
  targetMin?: number | null;
  targetMax?: number | null;
}

export const TrendChart: React.FC<Props> = ({
  title, data, minValid, maxValid, unit, color = '#64748b',
  yMode = 'auto', yMin = 0, yMax = 100, targetMin, targetMax
}) => {
  // Find last valid value for "Latest" display
  const lastValidPoint = [...data].reverse().find(d => d.value !== null && !d.isGapMarker);
  const lastValue = lastValidPoint?.value ?? null;
  const isLastValid = lastValue !== null
    && (minValid === undefined || minValid === null || lastValue >= minValid)
    && (maxValid === undefined || maxValid === null || lastValue <= maxValid);

  const chartOption = useMemo<EChartsOption>(() => {
    // Separate valid data points from gap markers
    const validData = data.filter(d => !d.isGapMarker);
    const labels = validData.map(d => d.label);
    const values = validData.map(d => d.value);

    // Mark line config for limit lines
    const markLines: any[] = [];
    if (maxValid !== undefined && maxValid !== null) {
      markLines.push({ yAxis: maxValid, label: { show: false }, lineStyle: { color: '#ef4444', width: 1, type: 'dashed', opacity: 0.6 } });
    }
    if (minValid !== undefined && minValid !== null) {
      markLines.push({ yAxis: minValid, label: { show: false }, lineStyle: { color: '#ef4444', width: 1, type: 'dashed', opacity: 0.6 } });
    }

    // Quality Target lines
    if (targetMax !== undefined && targetMax !== null) {
      markLines.push({ yAxis: targetMax, label: { formatter: `Target Max: ${targetMax}`, position: 'insideStartTop', fontSize: 10 }, lineStyle: { color: '#4ade80', width: 1.5, type: 'dashed', opacity: 0.8 } });
    }
    if (targetMin !== undefined && targetMin !== null) {
      markLines.push({ yAxis: targetMin, label: { formatter: `Target Min: ${targetMin}`, position: 'insideStartBottom', fontSize: 10 }, lineStyle: { color: '#4ade80', width: 1.5, type: 'dashed', opacity: 0.8 } });
    }

    // Mark areas for gap zones
    const markAreas: any[] = [];
    let gapStart: number | null = null;
    let gapDurations: Record<string, string> = {}; // Store duration for the label

    data.forEach((d, i) => {
      if (d.isGapMarker) {
        if (gapStart === null) gapStart = i;
        if (d.gapDuration) {
          // Temporarily store gap duration, using the index as a key
          gapDurations[i.toString()] = d.gapDuration;
        }
      } else if (gapStart !== null) {
        const startLabel = data[Math.max(0, gapStart - 1)]?.label;
        const endLabel = d.label;
        const durationStr = gapDurations[gapStart.toString()]; // Get the stored duration

        if (startLabel && endLabel) {
          const labelFormatter = durationStr ? `No Data\n(${durationStr})` : 'No Data';
          markAreas.push([
            {
              xAxis: startLabel,
              itemStyle: { color: '#f59e0b', opacity: 0.15 },
              // Assign label directly to the start point so it can be formatted individually
              label: { show: true, formatter: labelFormatter, color: '#b45309', fontSize: 10, position: 'insideTop' }
            },
            { xAxis: endLabel }
          ]);
        }
        gapStart = null;
      }
    });

    // Y-axis scale
    let yAxisMin: number | undefined;
    let yAxisMax: number | undefined;
    if (yMode === 'manual') {
      yAxisMin = yMin;
      yAxisMax = yMax;
    }

    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(15, 23, 42, 0.92)',
        textStyle: { color: '#f8fafc', fontSize: 12 },
        borderWidth: 0,
        formatter: (params: any) => {
          const p = Array.isArray(params) ? params[0] : params;
          if (!p || p.value === null || p.value === undefined) return '';
          return `<div style="font-weight:600">${p.axisValue}</div><div>${p.value?.toFixed(2)} ${unit}</div>`;
        }
      },
      toolbox: {
        show: true,
        feature: {
          dataZoom: {
            title: { zoom: 'Area Zoom', back: 'Undo Zoom' }
          },
          restore: { title: 'Reset Zoom' }
        },
        iconStyle: { borderColor: '#94a3b8' },
        right: 0,
        top: -5
      },
      dataZoom: [
        {
          type: 'inside',
          xAxisIndex: 0,
          filterMode: 'filter'
        },
        {
          type: 'inside',
          yAxisIndex: 0,
          filterMode: 'empty'
        }
      ],
      grid: { top: 32, right: 32, bottom: 32, left: 48, containLabel: false },
      xAxis: {
        type: 'category',
        data: labels,
        axisLabel: { color: '#94a3b8', fontSize: 9, interval: 'auto' },
        axisLine: { lineStyle: { color: '#e2e8f0' } },
        splitLine: { show: false }
      },
      yAxis: {
        type: 'value',
        min: yAxisMin,
        max: yAxisMax,
        scale: yMode === 'auto',
        axisLabel: { color: '#94a3b8', fontSize: 9 },
        splitLine: { lineStyle: { color: 'rgba(0,0,0,0.05)' } }
      },
      series: [{
        type: 'line',
        data: values,
        smooth: 0.3,
        symbol: values.length <= 60 ? 'circle' : 'none',
        symbolSize: 4,
        lineStyle: { color, width: 2 },
        itemStyle: { color },
        areaStyle: { color, opacity: 0.05 },
        connectNulls: false,
        markLine: markLines.length > 0 ? { silent: true, data: markLines, symbol: 'none' } : undefined,
        markArea: markAreas.length > 0 ? {
          silent: true,
          data: markAreas
        } : undefined
      }]
    };
  }, [data, color, minValid, maxValid, yMode, yMin, yMax, unit, targetMin, targetMax]);

  if (data.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-slate-800 h-64 flex items-center justify-center text-gray-400 dark:text-slate-600 text-sm transition-colors">
        No data for {title}
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 p-5 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 hover:shadow-md transition-all">
      <div className="flex justify-between items-start mb-4">
        <div>
          <h4 className="font-bold text-gray-800 dark:text-slate-200 text-sm transition-colors">{title}</h4>
          {minValid !== undefined && maxValid !== undefined && (
            <div className="text-[10px] text-gray-400 dark:text-slate-500 mt-0.5 transition-colors">Target: {minValid} - {maxValid} {unit}</div>
          )}
        </div>
        <div className={`px-3 py-1 rounded-lg text-right transition-colors ${isLastValid ? 'bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-100 dark:border-emerald-800/30' : 'bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-800/30'}`}>
          <div className="text-[10px] font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider">Latest</div>
          <div className={`font-mono font-bold text-lg leading-none ${isLastValid ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
            {lastValue !== null ? lastValue.toFixed(2) : '-'} <span className="text-xs text-gray-400 dark:text-slate-500 ml-0.5">{unit}</span>
          </div>
        </div>
      </div>
      <Chart option={chartOption} height={220} />
    </div>
  );
};
