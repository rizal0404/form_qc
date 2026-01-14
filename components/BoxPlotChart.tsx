
import React, { useState, useRef } from 'react';

export interface BoxPlotDataPoint {
    label: string; // Date
    min: number;
    q1: number;
    median: number;
    q3: number;
    max: number;
    avg: number;
    timestamp: number;
}

interface Props {
    title: string;
    data: BoxPlotDataPoint[];
    minValid?: number;
    maxValid?: number;
    unit: string;
    color?: string; // Base color for the box/lines
}

export const BoxPlotChart: React.FC<Props> = ({
    title, data, minValid, maxValid, unit, color = '#64748b'
}) => {
    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
    const svgRef = useRef<SVGSVGElement>(null);

    if (data.length === 0) {
        return (
            <div className="bg-white dark:bg-slate-900 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-slate-800 h-64 flex items-center justify-center text-gray-400 dark:text-slate-600 text-sm transition-colors">
                No data for {title} (Boxplot)
            </div>
        );
    }

    // Dimensions
    const width = 600;
    const height = 220;
    const padding = { top: 20, right: 20, bottom: 40, left: 50 };
    const graphWidth = width - padding.left - padding.right;
    const graphHeight = height - padding.top - padding.bottom;

    // Compute Y Domain
    const allValues = data.flatMap(d => [d.min, d.max, d.avg].filter(v => !isNaN(v)));
    if (minValid !== undefined) allValues.push(minValid);
    if (maxValid !== undefined) allValues.push(maxValid);

    let yMin = Math.min(...allValues);
    let yMax = Math.max(...allValues);

    // Add some padding
    const range = yMax - yMin || 1;
    yMin = yMin - (range * 0.1);
    yMax = yMax + (range * 0.1);
    const yRange = yMax - yMin || 1;

    // Scales
    const getX = (index: number) => padding.left + (index / (data.length - 1 || 1)) * graphWidth;
    // Box Width depends on number of items. Max width 20px.
    const itemWidth = Math.min(20, (graphWidth / (data.length || 1)) * 0.6);

    const getY = (val: number) => padding.top + graphHeight - ((val - yMin) / yRange) * graphHeight;

    // Y-Axis Labels
    const yLabels = [0, 0.25, 0.5, 0.75, 1].map(pct => {
        const value = yMin + (pct * yRange);
        return { pct, value, y: padding.top + graphHeight - (pct * graphHeight) };
    });

    // Handle mouse move for hover detection
    const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
        if (!svgRef.current || data.length === 0) return;

        const rect = svgRef.current.getBoundingClientRect();
        const mouseX = ((e.clientX - rect.left) / rect.width) * width;

        // Find closest data point
        let closestIndex = 0;
        let closestDistance = Infinity;

        data.forEach((_, i) => {
            const pointX = getX(i);
            const distance = Math.abs(mouseX - pointX);
            if (distance < closestDistance) {
                closestDistance = distance;
                closestIndex = i;
            }
        });

        // Only show if within reasonable distance
        const threshold = Math.max(itemWidth, 20); // Dynamic threshold
        if (closestDistance < threshold) {
            setHoveredIndex(closestIndex);
        } else {
            setHoveredIndex(null);
        }
    };

    const handleMouseLeave = () => {
        setHoveredIndex(null);
    };

    const hoveredPoint = hoveredIndex !== null ? data[hoveredIndex] : null;

    // X Labels
    const renderXLabels = () => {
        if (data.length > 10) {
            // Detailed mode logic essentially
            const step = Math.max(1, Math.floor(data.length / 4));
            const indices = [];
            for (let i = 0; i < data.length; i += step) indices.push(i);
            if (indices[indices.length - 1] !== data.length - 1) indices.push(data.length - 1);

            return indices.map(idx => (
                <text key={idx} x={getX(idx)} y={height - 10} fontSize="9" fill="currentColor"
                    className="text-slate-400 dark:text-slate-500"
                    textAnchor={idx === 0 ? "start" : idx === data.length - 1 ? "end" : "middle"} fontWeight="500">
                    {data[idx].label}
                </text>
            ));
        }

        return data.map((d, i) => (
            <text key={i} x={getX(i)} y={height - 10} fontSize="9" fill="currentColor" className="text-slate-400 dark:text-slate-500" textAnchor="middle" fontWeight="500">
                {d.label}
            </text>
        ));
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
                {/* Latest Value Summary from last point */}
                {data.length > 0 && (
                    <div className={`px-3 py-1 rounded-lg text-right transition-colors ${(minValid === undefined || data[data.length - 1].avg >= minValid) &&
                        (maxValid === undefined || data[data.length - 1].avg <= maxValid)
                        ? 'bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-100 dark:border-emerald-800/30'
                        : 'bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-800/30'
                        }`}>
                        <div className="text-[10px] font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider">Latest Avg</div>
                        <div className={`font-mono font-bold text-lg leading-none ${(minValid === undefined || data[data.length - 1].avg >= minValid) &&
                            (maxValid === undefined || data[data.length - 1].avg <= maxValid)
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                            }`}>
                            {data[data.length - 1].avg.toFixed(2)} <span className="text-xs text-gray-400 dark:text-slate-500 ml-0.5">{unit}</span>
                        </div>
                    </div>
                )}
            </div>

            <div className="relative w-full aspect-[3/1] overflow-visible">
                <svg
                    ref={svgRef}
                    viewBox={`0 0 ${width} ${height}`}
                    className="w-full h-full overflow-visible cursor-crosshair"
                    onMouseMove={handleMouseMove}
                    onMouseLeave={handleMouseLeave}
                >
                    {/* Grid */}
                    {yLabels.map(({ pct, y }) => (
                        <line key={pct} x1={padding.left} y1={y} x2={width - padding.right} y2={y} stroke="currentColor" className="text-slate-100 dark:text-slate-800/50" strokeWidth="1" />
                    ))}

                    {/* Y Axis Text */}
                    {yLabels.map(({ pct, value, y }) => (
                        <text key={pct} x={padding.left - 8} y={y + 3} fontSize="9" fill="currentColor" className="text-slate-400 dark:text-slate-500" textAnchor="end" fontWeight="500">
                            {value.toFixed(1)}
                        </text>
                    ))}

                    {/* Reference Lines (Min/Max) */}
                    {maxValid !== undefined && (
                        <line x1={padding.left} y1={getY(maxValid)} x2={width - padding.right} y2={getY(maxValid)} stroke="#ef4444" strokeWidth="1" strokeDasharray="4 4" opacity="0.4" />
                    )}
                    {minValid !== undefined && (
                        <line x1={padding.left} y1={getY(minValid)} x2={width - padding.right} y2={getY(minValid)} stroke="#ef4444" strokeWidth="1" strokeDasharray="4 4" opacity="0.4" />
                    )}

                    {/* Box Plots */}
                    {data.map((d, i) => {
                        const x = getX(i);
                        const yQ1 = getY(d.q1);
                        const yQ3 = getY(d.q3);
                        const yMed = getY(d.median);
                        const yMin = getY(d.min);
                        const yMax = getY(d.max);
                        const yAvg = getY(d.avg);

                        // Colors based on validation?
                        // If Avg is out of bounds, maybe user wants warning color?
                        // For now, stick to standard color or passed color.

                        const boxColor = color;
                        const isHovered = hoveredIndex === i;

                        return (
                            <g key={i} opacity={isHovered ? 1 : 0.8}>
                                {/* Whiskers */}
                                <line x1={x} y1={yMin} x2={x} y2={yQ1} stroke={boxColor} strokeWidth="1" />
                                <line x1={x} y1={yQ3} x2={x} y2={yMax} stroke={boxColor} strokeWidth="1" />

                                {/* Whisker Caps */}
                                <line x1={x - itemWidth / 2} y1={yMin} x2={x + itemWidth / 2} y2={yMin} stroke={boxColor} strokeWidth="1" />
                                <line x1={x - itemWidth / 2} y1={yMax} x2={x + itemWidth / 2} y2={yMax} stroke={boxColor} strokeWidth="1" />

                                {/* Box */}
                                <rect
                                    x={x - itemWidth / 2}
                                    y={yQ3}
                                    width={itemWidth}
                                    height={Math.max(1, yQ1 - yQ3)}
                                    fill={boxColor}
                                    fillOpacity={0.2}
                                    stroke={boxColor}
                                    strokeWidth="1"
                                />

                                {/* Median Line */}
                                <line x1={x - itemWidth / 2} y1={yMed} x2={x + itemWidth / 2} y2={yMed} stroke={boxColor} strokeWidth="2" />

                                {/* Avg Dot */}
                                <circle cx={x} cy={yAvg} r={isHovered ? 3 : 2} fill="#ef4444" stroke="white" strokeWidth="1" />

                            </g>
                        )
                    })}

                    {/* Average Line Connection */}
                    <path
                        d={data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${getX(i)} ${getY(d.avg)}`).join(' ')}
                        fill="none"
                        stroke="#ef4444"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                        opacity="0.5"
                    />


                    {/* Tooltip */}
                    {hoveredIndex !== null && hoveredPoint && (
                        <g pointerEvents="none">
                            {/* Vertical Guide */}
                            <line x1={getX(hoveredIndex)} y1={padding.top} x2={getX(hoveredIndex)} y2={height - padding.bottom} stroke="currentColor" className="text-slate-400 dark:text-slate-600" strokeDasharray="3 3" opacity="0.5" />

                            <rect
                                x={getX(hoveredIndex) + (getX(hoveredIndex) > width / 2 ? -130 : 10)}
                                y={padding.top}
                                width="120"
                                height="95"
                                rx="6"
                                fill="#1e293b"
                                fillOpacity="0.95"
                            />
                            <text x={getX(hoveredIndex) + (getX(hoveredIndex) > width / 2 ? -70 : 70)} y={padding.top + 15} fontSize="10" fill="white" fontWeight="bold" textAnchor="middle">{hoveredPoint.label}</text>

                            <g fontSize="9" fill="#cbd5e1">
                                <text x={getX(hoveredIndex) + (getX(hoveredIndex) > width / 2 ? -120 : 20)} y={padding.top + 30}>Max: {hoveredPoint.max.toFixed(2)}</text>
                                <text x={getX(hoveredIndex) + (getX(hoveredIndex) > width / 2 ? -120 : 20)} y={padding.top + 42}>Q3: {hoveredPoint.q3.toFixed(2)}</text>
                                <text x={getX(hoveredIndex) + (getX(hoveredIndex) > width / 2 ? -120 : 20)} y={padding.top + 54} fontWeight="bold" fill="white">Med: {hoveredPoint.median.toFixed(2)}</text>
                                <text x={getX(hoveredIndex) + (getX(hoveredIndex) > width / 2 ? -120 : 20)} y={padding.top + 66}>Q1: {hoveredPoint.q1.toFixed(2)}</text>
                                <text x={getX(hoveredIndex) + (getX(hoveredIndex) > width / 2 ? -120 : 20)} y={padding.top + 78}>Min: {hoveredPoint.min.toFixed(2)}</text>

                                <text x={getX(hoveredIndex) + (getX(hoveredIndex) > width / 2 ? -60 : 80)} y={padding.top + 30} fill="#fca5a5" fontWeight="bold">Avg: {hoveredPoint.avg.toFixed(2)}</text>
                            </g>
                        </g>
                    )}

                    <g>
                        {renderXLabels()}
                    </g>

                </svg>
            </div>
        </div>
    );
}
