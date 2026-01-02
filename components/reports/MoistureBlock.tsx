import React from 'react';
import { MoistureBlockData } from '../../types';

interface MoistureBlockProps {
    block: MoistureBlockData;
    year: number;
    month: number;
}

/**
 * MoistureBlock Component
 * Renders a single moisture report block with Excel-like multi-level headers
 * 
 * Header Structure:
 * Row 1: Block title (e.g., "RM 411") - spans all columns
 * Row 2: "Tgl" (merged with row 3), "Kadar Air" (spans material columns), "KA Outlet" (merged with row 3)
 * Row 3: Material names (dynamic)
 */
export const MoistureBlock: React.FC<MoistureBlockProps> = ({ block, year, month }) => {
    // Calculate days in the selected month
    const daysInMonth = new Date(year, month, 0).getDate();

    const totalColumns = 1 + block.materials.length + 1 + (block.isCement ? 1 : 0); // Tgl + materials + outlet + [IKest]

    return (
        <div className="moisture-block bg-white border border-slate-300 rounded-lg shadow-sm overflow-hidden">
            <table className="w-full border-collapse text-xs">
                <thead>
                    {/* Row 1: Block Title */}
                    <tr className="bg-slate-200">
                        <th
                            colSpan={totalColumns}
                            className="px-3 py-2 text-center font-bold text-slate-800 border border-slate-300 text-sm"
                        >
                            {block.blockName}
                        </th>
                    </tr>

                    {/* Row 2: Tgl (merged), Kadar Air (spans materials), KA Outlet (merged), IKest (merged) */}
                    <tr className="bg-slate-100">
                        <th
                            rowSpan={2}
                            className="px-2 py-1.5 text-center font-semibold text-slate-700 border border-slate-300 w-10"
                        >
                            Tgl
                        </th>
                        <th
                            colSpan={block.materials.length}
                            className="px-2 py-1.5 text-center font-semibold text-slate-700 border border-slate-300"
                        >
                            Kadar Air
                        </th>
                        <th
                            rowSpan={2}
                            className="px-2 py-1.5 text-center font-semibold text-slate-700 border border-slate-300 w-16 text-[10px] leading-tight"
                        >
                            {block.blockName}<br />KA Outlet
                        </th>
                        {block.isCement && (
                            <th
                                rowSpan={2}
                                className="px-2 py-1.5 text-center font-semibold text-slate-700 border border-slate-300 w-16 text-[10px] leading-tight"
                            >
                                IKest
                            </th>
                        )}
                    </tr>

                    {/* Row 3: Material names */}
                    <tr className="bg-slate-50">
                        {block.materials.map((material) => (
                            <th
                                key={material.id}
                                className="px-1.5 py-1 text-center font-medium text-slate-600 border border-slate-300 min-w-[50px]"
                            >
                                {material.label}
                            </th>
                        ))}
                    </tr>
                </thead>

                <tbody>
                    {/* Render 31 rows for days */}
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => {
                        const dayData = block.days.find(d => d.day === day);
                        const isValidDay = day <= daysInMonth;

                        return (
                            <tr
                                key={day}
                                className={`
                  ${!isValidDay ? 'bg-slate-50 text-slate-300' : 'hover:bg-blue-50'}
                  ${day % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}
                `}
                            >
                                <td className="px-2 py-0.5 text-center font-medium border border-slate-200 text-slate-600">
                                    {day}
                                </td>

                                {block.materials.map((material) => {
                                    const value = dayData?.materialValues[material.id] ?? null;
                                    return (
                                        <td
                                            key={material.id}
                                            className="px-1.5 py-0.5 text-center border border-slate-200 font-mono"
                                        >
                                            {isValidDay && value !== null ? value.toFixed(2) : ''}
                                        </td>
                                    );
                                })}

                                <td className="px-1.5 py-0.5 text-center border border-slate-200 font-mono bg-slate-50">
                                    {isValidDay && dayData?.outletValue !== null ? dayData.outletValue.toFixed(2) : ''}
                                </td>

                                {block.isCement && (
                                    <td className="px-1.5 py-0.5 text-center border border-slate-200 font-mono bg-slate-50">
                                        {isValidDay && dayData?.ikestValue !== null && dayData?.ikestValue !== undefined ? dayData.ikestValue.toFixed(2) : ''}
                                    </td>
                                )}
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
};

export default MoistureBlock;
