
import React, { useState, useRef, useMemo } from 'react';

interface HistogramChartProps {
    data: number[];
    targets: { min: number | null; max: number | null };
    label: string;
    unit?: string;
    xConfig?: { min?: number; max?: number; auto?: boolean };
    barColor?: string;
}

export const HistogramChart: React.FC<HistogramChartProps> = ({
    data,
    targets,
    label,
    unit = '',
    xConfig = { auto: true, min: undefined, max: undefined },
    barColor
}) => {
    const [hoveredBin, setHoveredBin] = useState<number | null>(null);
    const svgRef = useRef<SVGSVGElement>(null);

    // Filter valid numbers
    const validData = useMemo(() => data.filter(d => typeof d === 'number' && !isNaN(d)), [data]);

    // Statistics
    const stats = useMemo(() => {
        if (validData.length === 0) return { min: 0, max: 0, avg: 0, std: 0, skew: 0, count: 0 };
        const n = validData.length;
        const min = Math.min(...validData);
        const max = Math.max(...validData);
        const sum = validData.reduce((a, b) => a + b, 0);
        const avg = sum / n;

        // Sample Variance (n-1)
        const variance = n > 1
            ? validData.reduce((a, b) => a + Math.pow(b - avg, 2), 0) / (n - 1)
            : 0;
        const std = Math.sqrt(variance);

        // Sample Skewness
        // Using G1 = [n / ((n-1)(n-2))] * Σ((x-avg)/std)^3
        let skew = 0;
        if (n > 2 && std > 0) {
            const m3 = validData.reduce((a, b) => a + Math.pow(b - avg, 3), 0) / n;
            const m2 = validData.reduce((a, b) => a + Math.pow(b - avg, 2), 0) / n;
            // Fisher-Pearson coefficient of skewness
            const g1 = m3 / Math.pow(m2, 1.5);
            // Adjusted for sample size
            skew = (Math.sqrt(n * (n - 1)) / (n - 2)) * g1;
        }

        return { min, max, avg, std, skew, count: n };
    }, [validData]);

    // Calculate Bins
    const bins = useMemo(() => {
        if (validData.length === 0) return [];

        // Determine range
        let minRange = xConfig.auto ? stats.min : (xConfig.min ?? stats.min);
        let maxRange = xConfig.auto ? stats.max : (xConfig.max ?? stats.max);

        // Add padding if auto
        if (xConfig.auto) {
            const rangeSpan = maxRange - minRange || 1;
            minRange -= rangeSpan * 0.1;
            maxRange += rangeSpan * 0.1;
        }

        // Determine bin count (sturges' rule or fixed)
        const binCount = Math.max(5, Math.min(20, Math.ceil(Math.sqrt(validData.length))));
        const binSize = (maxRange - minRange) / binCount;

        const calculatedBins = Array.from({ length: binCount }, (_, i) => {
            const start = minRange + (i * binSize);
            const end = start + binSize;
            return {
                start,
                end,
                mid: (start + end) / 2,
                count: 0
            };
        });

        // Fill bins
        validData.forEach(val => {
            // Find appropriate bin
            const binIndex = Math.floor((val - minRange) / binSize);
            if (binIndex >= 0 && binIndex < binCount) {
                calculatedBins[binIndex].count++;
            } else if (val === maxRange) {
                // Handle edge case where value equals exactly max range
                calculatedBins[binCount - 1].count++;
            }
        });

        return calculatedBins;
    }, [validData, xConfig, stats]);

    // Chart Dimensions
    const width = 400;
    const height = 220;
    const padding = { top: 20, right: 20, bottom: 40, left: 40 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;

    // Scales
    const maxCount = Math.max(...bins.map(b => b.count), 0) || 5;
    const yMax = maxCount * 1.2; // Add headroom

    const getX = (val: number) => {
        const minRange = bins.length > 0 ? bins[0].start : 0;
        const maxRange = bins.length > 0 ? bins[bins.length - 1].end : 1;
        const range = maxRange - minRange || 1;
        return padding.left + ((val - minRange) / range) * chartWidth;
    };

    const getY = (count: number) => {
        return padding.top + chartHeight - (count / yMax) * chartHeight;
    };

    // Kernel Density Estimation (KDE) with Gaussian Kernel
    const kdePoints = useMemo(() => {
        if (validData.length === 0 || stats.std === 0 || bins.length === 0) return '';

        const n = validData.length;
        // Silverman's Rule of Thumb for bandwidth selection
        const bandwidth = 0.9 * Math.min(stats.std, (stats.max - stats.min) / 1.34) * Math.pow(n, -0.2);
        const h = Math.max(bandwidth, 0.001); // Avoid zero bandwidth

        const minX = bins[0].start;
        const maxX = bins[bins.length - 1].end;
        const range = maxX - minX;
        const step = range / 100;

        // Gaussian Kernel: K(u) = (1/sqrt(2pi)) * exp(-0.5 * u^2)
        const density = (x: number) => {
            let sum = 0;
            for (let i = 0; i < n; i++) {
                const u = (x - validData[i]) / h;
                sum += Math.exp(-0.5 * u * u);
            }
            return sum / (n * h * Math.sqrt(2 * Math.PI));
        };

        // Scale factor to match histogram bars height
        // Histogram bar height = (count / totalCount) / binWidth (for density)
        // But our getY uses raw count.
        // So we scale density to counts: y = density(x) * totalCount * binWidth
        const binWidth = bins[0].end - bins[0].start;
        const scaleFactor = n * binWidth;

        let d = '';
        for (let x = minX; x <= maxX; x += step) {
            const yVal = density(x) * scaleFactor;
            const px = getX(x);
            const py = getY(yVal);
            d += `${d === '' ? 'M' : 'L'} ${px} ${py} `;
        }
        return d;
    }, [validData, bins, stats]);


    if (validData.length === 0) {
        return (
            <div className="flex items-center justify-center bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 h-[220px] text-slate-400 dark:text-slate-600 text-xs transition-colors">
                No data
            </div>
        );
    }



    return (
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 transition-colors">
            <div className="flex justify-between items-start mb-2">
                <div>
                    <h4 className="font-bold text-slate-700 dark:text-slate-200 text-sm transition-colors">{label}</h4>
                    <div className="text-[10px] text-slate-950 dark:text-slate-50 font-medium flex gap-2 transition-colors">
                        <span>n: {stats.count}</span>
                        <span>Avg: {stats.avg.toFixed(2)}</span>
                        <span>Std: {stats.std.toFixed(2)}</span>
                    </div>
                </div>
                {targets.min !== null && targets.max !== null && (
                    <div className="text-[10px] font-mono bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded text-slate-950 dark:text-slate-50 font-bold transition-colors">
                        Limit: {targets.min} - {targets.max}
                    </div>
                )}
            </div>

            <div className="relative">
                <svg
                    ref={svgRef}
                    viewBox={`0 0 ${width} ${height}`}
                    className="w-full h-auto overflow-hidden"
                >
                    {/* Bars */}
                    {bins.map((bin, i) => {
                        const x = getX(bin.start);
                        const w = getX(bin.end) - x - 1; // -1 for gap
                        const y = getY(bin.count);
                        const h = getY(0) - y;

                        return (
                            <rect
                                key={i}
                                x={x}
                                y={y}
                                width={Math.max(w, 0)}
                                height={Math.max(h, 0)}
                                fill={barColor && hoveredBin !== i ? barColor : "currentColor"}
                                style={barColor && hoveredBin === i ? { color: barColor, filter: 'brightness(1.1)' } : undefined}
                                className={`transition-colors cursor-pointer ${!barColor ? (hoveredBin === i
                                    ? "text-blue-400 dark:text-blue-400"
                                    : "text-blue-200 dark:text-blue-500/40") : ""}`}
                                onMouseEnter={() => setHoveredBin(i)}
                                onMouseLeave={() => setHoveredBin(null)}
                            />
                        );
                    })}

                    {/* KDE Curve */}
                    <path
                        d={kdePoints}
                        fill="none"
                        stroke="currentColor"
                        className="text-amber-500 dark:text-amber-400 transition-colors"
                        strokeWidth="2"
                        opacity="0.8"
                    />

                    {/* Limit Lines - Explicitly ONLY Min and Max, and strictly within bounds */}
                    {bins.length > 0 && targets.min !== null && targets.min !== undefined && (
                        (() => {
                            const x = getX(targets.min);
                            return x >= 0 && x <= width;
                        })()
                    ) && (
                            <line
                                x1={getX(targets.min)} y1={padding.top}
                                x2={getX(targets.min)} y2={height - padding.bottom}
                                stroke="#ef4444" strokeWidth="1.5" strokeDasharray="4 4"
                            >
                                <title>Min: {targets.min}</title>
                            </line>
                        )}
                    {bins.length > 0 && targets.max !== null && targets.max !== undefined && (
                        (() => {
                            const x = getX(targets.max);
                            return x >= 0 && x <= width;
                        })()
                    ) && (
                            <line
                                x1={getX(targets.max)} y1={padding.top}
                                x2={getX(targets.max)} y2={height - padding.bottom}
                                stroke="#ef4444" strokeWidth="1.5" strokeDasharray="4 4"
                            >
                                <title>Max: {targets.max}</title>
                            </line>
                        )}

                    {/* Axes */}
                    <line x1={padding.left} y1={height - padding.bottom} x2={width - padding.right} y2={height - padding.bottom} stroke="currentColor" className="text-slate-200 dark:text-slate-800" />
                    <line x1={padding.left} y1={padding.top} x2={padding.left} y2={height - padding.bottom} stroke="currentColor" className="text-slate-200 dark:text-slate-800" />

                    {/* X Labels */}
                    {bins.filter((_, i) => i % Math.ceil(bins.length / 5) === 0).map((bin, i) => (
                        <text
                            key={i}
                            x={getX(bin.mid)}
                            y={height - padding.bottom + 15}
                            fontSize="10"
                            fill="currentColor"
                            className="text-slate-400 dark:text-slate-600 transition-colors"
                            textAnchor="middle"
                        >
                            {bin.mid.toFixed(1)}
                        </text>
                    ))}

                    {/* Y Labels */}
                    {[0, 0.5, 1].map(pct => {
                        const val = maxCount * pct;
                        return (
                            <text
                                key={pct}
                                x={padding.left - 5}
                                y={getY(val) + 3}
                                fontSize="10"
                                fill="currentColor"
                                className="text-slate-400 dark:text-slate-600 transition-colors"
                                textAnchor="end"
                            >
                                {val.toFixed(0)}
                            </text>
                        );
                    })}
                </svg>

                {/* Tooltip */}
                {hoveredBin !== null && bins[hoveredBin] && (
                    <div
                        className="absolute bg-slate-800 text-white text-[10px] p-2 rounded pointer-events-none transform -translate-x-1/2 -translate-y-full"
                        style={{
                            left: `${(getX(bins[hoveredBin].mid) / width) * 100}%`,
                            top: `${(getY(bins[hoveredBin].count) / height) * 100}%`,
                            marginTop: '-8px'
                        }}
                    >
                        <div>Range: {bins[hoveredBin].start.toFixed(2)} - {bins[hoveredBin].end.toFixed(2)}</div>
                        <div>Count: {bins[hoveredBin].count} ({((bins[hoveredBin].count / stats.count) * 100).toFixed(1)}%)</div>
                    </div>
                )}
            </div>
        </div>
    );
};
