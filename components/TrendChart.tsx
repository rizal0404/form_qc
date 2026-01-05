
import React from 'react';

interface DataPoint {
  label: string; // Time or DateTime
  value: number;
  timestamp: number;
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
  title, data, minValid, maxValid, unit, color = '#475569',
  yMode = 'auto', yMin = 0, yMax = 100, xMode = 'auto'
}) => {
  if (data.length === 0) {
    return (
      <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 h-64 flex items-center justify-center text-gray-400 text-sm">
        No data for {title}
      </div>
    );
  }

  // Dimensions
  const width = 600;
  const height = 220;
  const padding = { top: 20, right: 20, bottom: 40, left: 40 };
  const graphWidth = width - padding.left - padding.right;
  const graphHeight = height - padding.top - padding.bottom;

  // Scales
  const values = data.map(d => d.value);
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
    // Add 15% padding to Y axis for breathing room
    yMinFinal = minVal - (range * 0.15);
    yMaxFinal = maxVal + (range * 0.15);
  }

  const yRange = yMaxFinal - yMinFinal || 1;

  const getX = (index: number) => padding.left + (index / (data.length - 1 || 1)) * graphWidth;
  const getY = (val: number) => padding.top + graphHeight - ((val - yMinFinal) / yRange) * graphHeight;

  // Path Generation
  const pathD = data.map((d, i) =>
    `${i === 0 ? 'M' : 'L'} ${getX(i)} ${getY(d.value)}`
  ).join(' ');

  // Area fill
  const areaD = `${pathD} L ${getX(data.length - 1)} ${height - padding.bottom} L ${padding.left} ${height - padding.bottom} Z`;

  const lastValue = data[data.length - 1].value;
  const isLastValid = (minValid === undefined || lastValue >= minValid) && (maxValid === undefined || lastValue <= maxValid);

  // X Axis Labels logic
  const renderXLabels = () => {
    if (xMode === 'detail' && data.length > 2) {
      // Show ~5 labels if possible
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
          fill={idx === 0 || idx === data.length - 1 ? "#94a3b8" : "#cbd5e1"}
          textAnchor={idx === 0 ? "start" : idx === data.length - 1 ? "end" : "middle"}
          fontWeight="500"
        >
          {data[idx]?.label}
        </text>
      ));
    }

    // Default: 3 labels (Start, Middle, End)
    return (
      <>
        <text x={padding.left} y={height - 10} fontSize="9" fill="#94a3b8" textAnchor="start" fontWeight="500">
          {data[0]?.label}
        </text>
        {data.length > 1 && (
          <text x={padding.left + (graphWidth / 2)} y={height - 10} fontSize="9" fill="#cbd5e1" textAnchor="middle" fontWeight="500">
            {data[Math.floor(data.length / 2)]?.label}
          </text>
        )}
        {data.length > 1 && (
          <text x={width - padding.right} y={height - 10} fontSize="9" fill="#94a3b8" textAnchor="end" fontWeight="500">
            {data[data.length - 1]?.label}
          </text>
        )}
      </>
    );
  };

  return (
    <div className="bg-white p-5 rounded-xl shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
      <div className="flex justify-between items-start mb-4">
        <div>
          <h4 className="font-bold text-gray-800 text-sm">{title}</h4>
          {minValid !== undefined && maxValid !== undefined && (
            <div className="text-[10px] text-gray-400 mt-0.5">Target: {minValid} - {maxValid} {unit}</div>
          )}
        </div>
        <div className={`px-3 py-1 rounded-lg text-right ${isLastValid ? 'bg-emerald-50 border border-emerald-100' : 'bg-amber-50 border border-amber-100'}`}>
          <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Latest</div>
          <div className={`font-mono font-bold text-lg leading-none ${isLastValid ? 'text-emerald-600' : 'text-amber-500'}`}>
            {lastValue.toFixed(2)} <span className="text-xs text-gray-400 ml-0.5">{unit}</span>
          </div>
        </div>
      </div>

      <div className="relative w-full aspect-[3/1] overflow-hidden">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible">
          {/* Background Grid Lines */}
          {[0, 0.25, 0.5, 0.75, 1].map(pct => {
            const y = padding.top + graphHeight - (pct * graphHeight);
            return <line key={pct} x1={padding.left} y1={y} x2={width - padding.right} y2={y} stroke="#f1f5f9" strokeWidth="1" />;
          })}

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

          {/* Area Fill */}
          <path d={areaD} fill={color} fillOpacity="0.05" />

          {/* Data Line */}
          <path d={pathD} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

          {/* Data Points (Only show if less than 100 points to avoid clutter, or always show last) */}
          {data.length < 100 && data.map((d, i) => (
            <circle
              key={i}
              cx={getX(i)}
              cy={getY(d.value)}
              r="2.5"
              fill="white"
              stroke={color}
              strokeWidth="1.5"
            />
          ))}
          {/* Always show last point */}
          <circle
            cx={getX(data.length - 1)}
            cy={getY(lastValue)}
            r="4"
            fill="white"
            stroke={isLastValid ? '#10b981' : '#f59e0b'}
            strokeWidth="2.5"
          />

          {/* X Axis Labels */}
          <g>
            {renderXLabels()}
          </g>

        </svg>
      </div>
    </div>
  );
};
