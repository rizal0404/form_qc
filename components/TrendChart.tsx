
import React, { useState, useRef } from 'react';

interface DataPoint {
  label: string; // Time or DateTime
  value: number | null; // Allow null for gap markers
  timestamp: number;
  isGapMarker?: boolean; // Marks this as a gap placeholder
  gapDuration?: string;  // Human readable gap duration (e.g., "4h 30m")
}

interface GapZone {
  startX: number;
  endX: number;
  duration: string;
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
}


export const TrendChart: React.FC<Props> = ({
  title, data, minValid, maxValid, unit, color = '#64748b',
  yMode = 'auto', yMin = 0, yMax = 100, xMode = 'auto'
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  if (data.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-slate-800 h-64 flex items-center justify-center text-gray-400 dark:text-slate-600 text-sm transition-colors">
        No data for {title}
      </div>
    );
  }

  // Dimensions
  const width = 600;
  const height = 220;
  const padding = { top: 20, right: 20, bottom: 40, left: 50 };
  const graphWidth = width - padding.left - padding.right;
  const graphHeight = height - padding.top - padding.bottom;

  // Scales
  const values = data.map(d => d.value).filter(v => v !== null && v !== undefined);
  const allValues = [...values];
  if (minValid !== undefined) allValues.push(minValid);
  if (maxValid !== undefined) allValues.push(maxValid);

  let yMinFinal: number;
  let yMaxFinal: number;

  if (yMode === 'manual') {
    yMinFinal = yMin;
    yMaxFinal = yMax;
  } else {
    const minVal = Math.min(...allValues);
    const maxVal = Math.max(...allValues);
    const range = maxVal - minVal || 1;
    yMinFinal = minVal - (range * 0.15);
    yMaxFinal = maxVal + (range * 0.15);
  }

  const yRange = yMaxFinal - yMinFinal || 1;

  const getX = (index: number) => padding.left + (index / (data.length - 1 || 1)) * graphWidth;
  const getY = (val: number) => padding.top + graphHeight - ((val - yMinFinal) / yRange) * graphHeight;

  // Filter valid data points (non-gap markers with actual values)
  const validDataPoints = data.filter(d => d.value !== null && !d.isGapMarker);

  // Detect gap zones for shaded rendering
  const gapZones: GapZone[] = [];
  let gapStart: { index: number; duration: string } | null = null;

  data.forEach((d, i) => {
    if (d.isGapMarker) {
      if (gapStart === null) {
        gapStart = { index: i, duration: d.gapDuration || 'No Data' };
      }
    } else {
      if (gapStart !== null) {
        gapZones.push({
          startX: getX(gapStart.index > 0 ? gapStart.index - 1 : 0),
          endX: getX(i),
          duration: gapStart.duration
        });
        gapStart = null;
      }
    }
  });
  // Handle gap at end
  if (gapStart !== null) {
    gapZones.push({
      startX: getX(gapStart.index > 0 ? gapStart.index - 1 : 0),
      endX: getX(data.length - 1),
      duration: gapStart.duration
    });
  }

  // Path Generation - split at gaps
  const pathSegments: string[] = [];
  let currentSegment = '';
  let isFirstPoint = true;

  data.forEach((d, i) => {
    if (d.value === null || d.isGapMarker) {
      // End current segment if exists
      if (currentSegment) {
        pathSegments.push(currentSegment);
        currentSegment = '';
        isFirstPoint = true;
      }
    } else {
      const x = getX(i);
      const y = getY(d.value);
      if (isFirstPoint) {
        currentSegment = `M ${x} ${y}`;
        isFirstPoint = false;
      } else {
        currentSegment += ` L ${x} ${y}`;
      }
    }
  });

  // Push last segment
  if (currentSegment) {
    pathSegments.push(currentSegment);
  }

  // Area fill for each segment
  const areaSegments: string[] = pathSegments.map((segment, idx) => {
    // Find the first and last x coordinates from the segment
    const matches = segment.match(/[ML]\s+([\d.]+)\s+[\d.]+/g);
    if (!matches || matches.length < 2) return '';

    const firstMatch = matches[0].match(/[\d.]+/g);
    const lastMatch = matches[matches.length - 1].match(/[\d.]+/g);
    if (!firstMatch || !lastMatch) return '';

    const firstX = parseFloat(firstMatch[0]);
    const lastX = parseFloat(lastMatch[0]);

    return `${segment} L ${lastX} ${height - padding.bottom} L ${firstX} ${height - padding.bottom} Z`;
  });

  // Find last valid value for "Latest" display
  const lastValidPoint = [...data].reverse().find(d => d.value !== null && !d.isGapMarker);
  const lastValue = lastValidPoint?.value ?? null;
  const isLastValid = lastValue !== null && (minValid === undefined || lastValue >= minValid) && (maxValid === undefined || lastValue <= maxValid);

  // Y-Axis Labels (5 labels)
  const yLabels = [0, 0.25, 0.5, 0.75, 1].map(pct => {
    const value = yMinFinal + (pct * yRange);
    return { pct, value, y: padding.top + graphHeight - (pct * graphHeight) };
  });


  // X Axis Labels logic
  const renderXLabels = () => {
    if (xMode === 'detail' && data.length > 2) {
      const step = Math.max(1, Math.floor(data.length / 4));
      const indices = [];
      for (let i = 0; i < data.length; i += step) {
        indices.push(i);
      }
      if (indices[indices.length - 1] !== data.length - 1) {
        indices.push(data.length - 1);
      }

      return indices.map(idx => (
        <text
          key={idx}
          x={getX(idx)}
          y={height - 10}
          fontSize="9"
          fill="currentColor"
          className={idx === 0 || idx === data.length - 1 ? "text-slate-400 dark:text-slate-500" : "text-slate-300 dark:text-slate-600"}
          textAnchor={idx === 0 ? "start" : idx === data.length - 1 ? "end" : "middle"}
          fontWeight="500"
        >
          {data[idx]?.label}
        </text>
      ));
    }

    return (
      <>
        <text x={padding.left} y={height - 10} fontSize="9" fill="currentColor" className="text-slate-400 dark:text-slate-500" textAnchor="start" fontWeight="500">
          {data[0]?.label}
        </text>
        {data.length > 1 && (
          <text x={padding.left + (graphWidth / 2)} y={height - 10} fontSize="9" fill="currentColor" className="text-slate-300 dark:text-slate-600" textAnchor="middle" fontWeight="500">
            {data[Math.floor(data.length / 2)]?.label}
          </text>
        )}
        {data.length > 1 && (
          <text x={width - padding.right} y={height - 10} fontSize="9" fill="currentColor" className="text-slate-400 dark:text-slate-500" textAnchor="end" fontWeight="500">
            {data[data.length - 1]?.label}
          </text>
        )}
      </>
    );
  };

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

    // Only show if within reasonable distance (20px in SVG coords)
    if (closestDistance < 30) {
      setHoveredIndex(closestIndex);
    } else {
      setHoveredIndex(null);
    }
  };

  const handleMouseLeave = () => {
    setHoveredIndex(null);
  };

  const hoveredPoint = hoveredIndex !== null ? data[hoveredIndex] : null;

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
            {lastValue !== null && lastValue !== undefined ? lastValue.toFixed(2) : '-'} <span className="text-xs text-gray-400 dark:text-slate-500 ml-0.5">{unit}</span>
          </div>
        </div>
      </div>

      <div className="relative w-full aspect-[3/1] overflow-visible">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full overflow-visible cursor-crosshair"
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
        >
          {/* Background Grid Lines */}
          {yLabels.map(({ pct, y }) => (
            <line key={pct} x1={padding.left} y1={y} x2={width - padding.right} y2={y} stroke="currentColor" className="text-slate-100 dark:text-slate-800/50" strokeWidth="1" />
          ))}

          {/* Y-Axis Labels */}
          {yLabels.map(({ pct, value, y }) => (
            <text
              key={pct}
              x={padding.left - 8}
              y={y + 3}
              fontSize="9"
              fill="currentColor"
              className="text-slate-400 dark:text-slate-500"
              textAnchor="end"
              fontWeight="500"
            >
              {value.toFixed(1)}
            </text>
          ))}

          {/* Reference Lines (Min/Max) */}
          {maxValid !== undefined && (
            <g>
              <line
                x1={padding.left} y1={getY(maxValid)}
                x2={width - padding.right} y2={getY(maxValid)}
                stroke="#ef4444" strokeWidth="1" strokeDasharray="4 4" opacity="0.4"
              />
            </g>
          )}
          {minValid !== undefined && (
            <g>
              <line
                x1={padding.left} y1={getY(minValid)}
                x2={width - padding.right} y2={getY(minValid)}
                stroke="#ef4444" strokeWidth="1" strokeDasharray="4 4" opacity="0.4"
              />
            </g>
          )}

          {/* Gap Zone Shaded Areas */}
          {gapZones.map((zone, idx) => (
            <g key={`gap-${idx}`}>
              {/* Shaded rectangle */}
              <rect
                x={zone.startX}
                y={padding.top}
                width={zone.endX - zone.startX}
                height={graphHeight}
                fill="url(#gapPattern)"
                opacity="0.4"
              />
              {/* Gap annotation */}
              <text
                x={(zone.startX + zone.endX) / 2}
                y={padding.top + graphHeight / 2 - 8}
                fontSize="10"
                fill="#94a3b8"
                textAnchor="middle"
                fontWeight="600"
                className="dark:fill-slate-500"
              >
                No Data
              </text>
              <text
                x={(zone.startX + zone.endX) / 2}
                y={padding.top + graphHeight / 2 + 8}
                fontSize="9"
                fill="#cbd5e1"
                textAnchor="middle"
                fontWeight="500"
                className="dark:fill-slate-600"
              >
                ({zone.duration})
              </text>
            </g>
          ))}

          {/* Striped pattern definition for gaps */}
          <defs>
            <pattern id="gapPattern" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="8" stroke="#e2e8f0" strokeWidth="4" className="dark:stroke-slate-700" />
            </pattern>
          </defs>

          {/* Area Fill - for each segment */}
          {areaSegments.filter(a => a).map((areaD, idx) => (
            <path key={`area-${idx}`} d={areaD} fill={color} fillOpacity="0.05" className="dark:opacity-20" />
          ))}

          {/* Data Lines - for each segment */}
          {pathSegments.map((pathD, idx) => (
            <path key={`path-${idx}`} d={pathD} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          ))}

          {/* Data Points - only for non-gap data */}
          {data.length < 100 && data.map((d, i) => {
            if (d.value === null || d.isGapMarker) return null;
            return (
              <circle
                key={i}
                cx={getX(i)}
                cy={getY(d.value)}
                r={hoveredIndex === i ? 5 : 2.5}
                fill={hoveredIndex === i ? color : "white"}
                stroke={color}
                strokeWidth={hoveredIndex === i ? 2 : 1.5}
                className="transition-all duration-150"
              />
            );
          })}

          {/* Always show last valid point */}
          {lastValidPoint && (() => {
            const lastValidIndex = data.findIndex(d => d === lastValidPoint);
            return (
              <circle
                cx={getX(lastValidIndex)}
                cy={getY(lastValidPoint.value!)}
                r="4"
                fill="white"
                stroke={isLastValid ? '#10b981' : '#f59e0b'}
                strokeWidth="2.5"
              />
            );
          })()}


          {/* Hover Vertical Line - only for non-gap points */}
          {hoveredIndex !== null && hoveredPoint && hoveredPoint.value !== null && !hoveredPoint.isGapMarker && (
            <line
              x1={getX(hoveredIndex)}
              y1={padding.top}
              x2={getX(hoveredIndex)}
              y2={height - padding.bottom}
              stroke="#94a3b8"
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity="0.5"
            />
          )}

          {/* Tooltip - only for non-gap points */}
          {hoveredIndex !== null && hoveredPoint && hoveredPoint.value !== null && !hoveredPoint.isGapMarker && (
            <g>
              <rect
                x={getX(hoveredIndex) - 40}
                y={getY(hoveredPoint.value) - 35}
                width="80"
                height="28"
                rx="6"
                fill="#1e293b"
                fillOpacity="0.95"
              />
              <text
                x={getX(hoveredIndex)}
                y={getY(hoveredPoint.value) - 22}
                fontSize="10"
                fill="white"
                textAnchor="middle"
                fontWeight="600"
              >
                {hoveredPoint.value?.toFixed(2)} {unit}
              </text>
              <text
                x={getX(hoveredIndex)}
                y={getY(hoveredPoint.value) - 11}
                fontSize="8"
                fill="#94a3b8"
                textAnchor="middle"
              >
                {hoveredPoint.label}
              </text>
            </g>
          )}

          {/* X Axis Labels */}
          <g>
            {renderXLabels()}
          </g>

        </svg>
      </div>
    </div>
  );
};
