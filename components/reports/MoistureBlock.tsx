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
        <div className="qc-special-panel qc-special-scroll moisture-block bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg shadow-sm overflow-hidden transition-colors">
            <table className="qc-special-table w-full border-collapse text-xs">
                <thead>
                    {/* Row 1: Block Title */}
                    <tr className="bg-slate-200 dark:bg-slate-800/80 transition-colors">
                        <th
                            colSpan={totalColumns}
                            className="px-3 py-2 text-center font-bold text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 text-sm transition-colors"
                        >
                            {block.blockName}
                        </th>
                    </tr>

                    {/* Row 2: Tgl (merged), Kadar Air (spans materials), KA Outlet (merged), IKest (merged) */}
                    <tr className="bg-slate-100 dark:bg-slate-800/50 transition-colors">
                        <th
                            rowSpan={2}
                            className="px-2 py-1.5 text-center font-semibold text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 w-10 transition-colors"
                        >
                            Tgl
                        </th>
                        <th
                            colSpan={block.materials.length}
                            className="px-2 py-1.5 text-center font-semibold text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 transition-colors"
                        >
                            Kadar Air
                        </th>
                        <th
                            rowSpan={2}
                            className="px-2 py-1.5 text-center font-semibold text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 w-16 text-[10px] leading-tight transition-colors"
                        >
                            {block.blockName}<br />KA Outlet
                        </th>
                        {block.isCement && (
                            <th
                                rowSpan={2}
                                className="px-2 py-1.5 text-center font-semibold text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 w-16 text-[10px] leading-tight transition-colors"
                            >
                                IKest
                            </th>
                        )}
                    </tr>

                    {/* Row 3: Material names */}
                    <tr className="bg-slate-50 dark:bg-slate-900 transition-colors">
                        {block.materials.map((material) => (
                            <th
                                key={material.id}
                                className="px-1.5 py-1 text-center font-medium text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-slate-700 min-w-[50px] transition-colors"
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
                  ${!isValidDay ? 'bg-slate-50 dark:bg-slate-950 text-slate-300 dark:text-slate-700' : 'hover:bg-blue-50 dark:hover:bg-blue-900/10'}
                  ${day % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/50 dark:bg-slate-800/30'}
                  transition-colors
                `}
                            >
                                <td className="px-2 py-0.5 text-center font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-500 transition-colors">
                                    {day}
                                </td>

                                {block.materials.map((material) => {
                                    const value = dayData?.materialValues[material.id] ?? null;
                                    return (
                                        <td
                                            key={material.id}
                                            className="px-1.5 py-0.5 text-center border border-slate-200 dark:border-slate-800 font-mono text-slate-700 dark:text-slate-300"
                                        >
                                            {isValidDay && value !== null ? value.toFixed(2) : ''}
                                        </td>
                                    );
                                })}

                                <td className="px-1.5 py-0.5 text-center border border-slate-200 dark:border-slate-800 font-mono bg-slate-50 dark:bg-slate-800/50 text-slate-900 dark:text-slate-100 transition-colors">
                                    {isValidDay && dayData?.outletValue != null ? dayData.outletValue.toFixed(2) : ''}
                                </td>

                                {block.isCement && (
                                    <td className="px-1.5 py-0.5 text-center border border-slate-200 dark:border-slate-800 font-mono bg-slate-50 dark:bg-slate-800/50 text-slate-900 dark:text-slate-100 transition-colors">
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
