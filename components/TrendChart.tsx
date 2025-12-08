import React from 'react';

interface DataPoint {
  label: string; // Time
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
}

export const TrendChart: React.FC<Props> = ({ title, data, minValid, maxValid, unit, color = '#475569' }) => {
  if (data.length === 0) {
    return (
      <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200 h-64 flex items-center justify-center text-gray-400 text-sm">
        No data for {title}
      </div>
    );
  }

  // Dimensions
  const width = 600;
  const height = 200;
  const padding = { top: 20, right: 20, bottom: 30, left: 40 };
  const graphWidth = width - padding.left - padding.right;
  const graphHeight = height - padding.top - padding.bottom;

  // Scales
  // Calculate Min/Max for Y-axis with some padding, including the valid range limits
  const values = data.map(d => d.value);
  const allValues = [...values];
  if (minValid !== undefined) allValues.push(minValid);
  if (maxValid !== undefined) allValues.push(maxValid);
  
  const minVal = Math.min(...allValues);
  const maxVal = Math.max(...allValues);
  const range = maxVal - minVal || 1; // avoid divide by zero
  
  // Add 10% padding to Y axis
  const yMin = minVal - (range * 0.1);
  const yMax = maxVal + (range * 0.1);
  const yRange = yMax - yMin;

  const getX = (index: number) => padding.left + (index / (data.length - 1 || 1)) * graphWidth;
  const getY = (val: number) => padding.top + graphHeight - ((val - yMin) / yRange) * graphHeight;

  // Path Generation
  const pathD = data.map((d, i) => 
    `${i === 0 ? 'M' : 'L'} ${getX(i)} ${getY(d.value)}`
  ).join(' ');

  return (
    <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
      <div className="flex justify-between items-center mb-4">
        <h4 className="font-semibold text-gray-700">{title}</h4>
        <div className="text-xs font-mono text-gray-500">
          Last: <span className="font-bold text-cement-800">{data[data.length - 1].value.toFixed(2)} {unit}</span>
        </div>
      </div>
      
      <div className="relative w-full aspect-[3/1] overflow-hidden">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full">
          {/* Background Grid */}
          <line x1={padding.left} y1={padding.top} x2={padding.left} y2={height - padding.bottom} stroke="#e2e8f0" strokeWidth="1" />
          <line x1={padding.left} y1={height - padding.bottom} x2={width} y2={height - padding.bottom} stroke="#e2e8f0" strokeWidth="1" />

          {/* Reference Lines (Min/Max) */}
          {maxValid !== undefined && (
            <g>
              <line 
                x1={padding.left} y1={getY(maxValid)} 
                x2={width - padding.right} y2={getY(maxValid)} 
                stroke="#ef4444" strokeWidth="1" strokeDasharray="4 4" opacity="0.5" 
              />
              <text x={width - padding.right + 5} y={getY(maxValid)} fill="#ef4444" fontSize="10" alignmentBaseline="middle">Max</text>
            </g>
          )}
          {minValid !== undefined && (
            <g>
              <line 
                x1={padding.left} y1={getY(minValid)} 
                x2={width - padding.right} y2={getY(minValid)} 
                stroke="#ef4444" strokeWidth="1" strokeDasharray="4 4" opacity="0.5" 
              />
               <text x={width - padding.right + 5} y={getY(minValid)} fill="#ef4444" fontSize="10" alignmentBaseline="middle">Min</text>
            </g>
          )}

          {/* Data Line */}
          <path d={pathD} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

          {/* Data Points */}
          {data.map((d, i) => (
            <circle 
              key={i} 
              cx={getX(i)} 
              cy={getY(d.value)} 
              r="3" 
              fill="white" 
              stroke={color} 
              strokeWidth="2" 
              className="hover:r-4 transition-all"
            >
              <title>{d.label}: {d.value}</title>
            </circle>
          ))}
          
          {/* X Axis Labels (Show start and end time) */}
           <text x={padding.left} y={height - 5} fontSize="10" fill="#94a3b8" textAnchor="start">
              {data[0]?.label}
           </text>
           <text x={width - padding.right} y={height - 5} fontSize="10" fill="#94a3b8" textAnchor="end">
              {data[data.length - 1]?.label}
           </text>

        </svg>
      </div>
    </div>
  );
};
