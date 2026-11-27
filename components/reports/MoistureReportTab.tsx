import React, { useState, useEffect, useMemo } from 'react';
import { Calendar, RefreshCw, Droplets, AlertCircle, Download } from 'lucide-react';
import { api } from '../../services/apiProvider';
import { MoistureBlockConfig, MoistureBlockData } from '../../types/moisture';
import { MoistureBlock } from './MoistureBlock';
import ExcelJS from 'exceljs';

/**
 * MoistureReportTab Component
 * Displays moisture (Kadar Air) report with multiple blocks in a grid layout
 * Each block shows daily moisture data for materials associated with that block
 */
export const MoistureReportTab: React.FC<{ hideTitle?: boolean }> = ({ hideTitle = false }) => {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [exporting, setExporting] = useState(false);

    // Date selection
    const currentDate = new Date();
    const [selectedYear, setSelectedYear] = useState(currentDate.getFullYear());
    const [selectedMonth, setSelectedMonth] = useState(currentDate.getMonth() + 1);

    // Data
    const [blockConfigs, setBlockConfigs] = useState<MoistureBlockConfig[]>([]);
    const [blockData, setBlockData] = useState<MoistureBlockData[]>([]);

    // Available years (current year and 2 years back)
    const years = useMemo(() => {
        const current = new Date().getFullYear();
        return [current, current - 1, current - 2];
    }, []);

    // Month names
    const months = [
        { value: 1, label: 'Januari' },
        { value: 2, label: 'Februari' },
        { value: 3, label: 'Maret' },
        { value: 4, label: 'April' },
        { value: 5, label: 'Mei' },
        { value: 6, label: 'Juni' },
        { value: 7, label: 'Juli' },
        { value: 8, label: 'Agustus' },
        { value: 9, label: 'September' },
        { value: 10, label: 'Oktober' },
        { value: 11, label: 'November' },
        { value: 12, label: 'Desember' }
    ];

    // Fetch block configurations on mount
    useEffect(() => {
        fetchBlockConfigs();
    }, []);

    // Fetch data when configs or date changes
    useEffect(() => {
        if (blockConfigs.length > 0) {
            fetchMoistureData();
        }
    }, [blockConfigs, selectedYear, selectedMonth]);

    const fetchBlockConfigs = async () => {
        try {
            setLoading(true);
            const configs = await api.moisture.getBlockConfigs();
            setBlockConfigs(configs);
            setError(null);
        } catch (err) {
            console.error('Error fetching block configs:', err);
            setError('Gagal memuat konfigurasi blok. Pastikan tabel moisture_block_materials sudah dibuat.');
        } finally {
            setLoading(false);
        }
    };

    const fetchMoistureData = async () => {
        if (blockConfigs.length === 0) return;

        try {
            setLoading(true);
            const data = await api.moisture.getMoistureData(blockConfigs, selectedYear, selectedMonth);
            setBlockData(data);
            setError(null);
        } catch (err) {
            console.error('Error fetching moisture data:', err);
            setError('Gagal memuat data moisture.');
        } finally {
            setLoading(false);
        }
    };

    const handleRefresh = () => {
        fetchBlockConfigs();
    };

    const handleExportExcel = async () => {
        if (blockData.length === 0) return;

        try {
            setExporting(true);
            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Moisture Report');

            // Set base font for the entire worksheet
            worksheet.views = [{ showGridLines: true }];

            // Starting column index for the first block (1-based)
            let startCol = 1;
            const SPACING = 2; // Empty columns between blocks

            // Function to get column letter from number (e.g., 1->A, 27->AA)
            const getColLetter = (colIndex: number) => {
                const model = workbook.addWorksheet('temp');
                const letter = model.getColumn(colIndex).letter;
                workbook.removeWorksheet(model.id);
                return letter;
            };

            // Calculate days in month
            const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
            const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);

            // Iterate over each block to place them horizontally
            blockData.forEach((block) => {
                // Determine layout calculation
                const dataMaterials = block.materials;
                // Header rows structure:
                // Row 1: Empty or Title (we start at row 2 for block title)
                // Row 2: Block Name (Merged across all columns for this block)
                // Row 3: 'Tgl' | 'Kadar Air' (Merged across material columns)
                // Columns needed: 1 (Tgl) + Materials.length + 1 (Outlet) + (block.isCement ? 1 : 0)
                const materialCount = dataMaterials.length;
                const hasIkest = block.isCement;
                const totalBlockCols = 1 + materialCount + 1 + (hasIkest ? 1 : 0);

                // --- Row 2: Block Header ---
                const blockHeaderRow = worksheet.getRow(2);
                const blockStartCell = blockHeaderRow.getCell(startCol);
                const blockEndCell = blockHeaderRow.getCell(startCol + totalBlockCols - 1);

                worksheet.mergeCells(2, startCol, 2, startCol + totalBlockCols - 1);
                blockStartCell.value = block.blockName;
                blockStartCell.alignment = { horizontal: 'left', vertical: 'middle' };
                blockStartCell.font = { bold: true, name: 'Calibri', size: 11 };
                blockStartCell.border = {
                    top: { style: 'thin' },
                    left: { style: 'thin' },
                    bottom: { style: 'thin' },
                    right: { style: 'thin' }
                };

                // --- Row 3: 'Kadar Air' Header group ---
                const mainHeaderRow = worksheet.getRow(3);

                // 'Tgl' Column Header (Vertical merge 3-4)
                worksheet.mergeCells(3, startCol, 4, startCol);
                const tglCell = mainHeaderRow.getCell(startCol);
                tglCell.value = 'Tgl';
                tglCell.alignment = { horizontal: 'center', vertical: 'middle' };
                tglCell.font = { bold: true, name: 'Calibri', size: 11 };
                tglCell.border = {
                    top: { style: 'thin' },
                    left: { style: 'thin' },
                    bottom: { style: 'thin' },
                    right: { style: 'thin' }
                };

                // 'Kadar Air' merged header (Materials only)
                const dataStartCol = startCol + 1;
                // Determine end column for 'Kadar Air' group - it usually spans just the materials? 

                const materialsEndCol = dataStartCol + materialCount - 1;

                if (materialCount > 0) {
                    worksheet.mergeCells(3, dataStartCol, 3, materialsEndCol);
                    const kadarAirCell = mainHeaderRow.getCell(dataStartCol);
                    kadarAirCell.value = 'Kadar Air';
                    kadarAirCell.alignment = { horizontal: 'center', vertical: 'middle' };
                    kadarAirCell.font = { italic: true, name: 'Calibri', size: 11 };
                    kadarAirCell.border = {
                        top: { style: 'thin' },
                        left: { style: 'thin' },
                        bottom: { style: 'thin' },
                        right: { style: 'thin' }
                    };
                }

                // KA Outlet Header (Vertical merge 3-4)
                const outletColIndex = dataStartCol + materialCount;
                worksheet.mergeCells(3, outletColIndex, 4, outletColIndex);
                const outletCell = mainHeaderRow.getCell(outletColIndex);
                outletCell.value = `${block.blockName}\nKA Outlet`; // Multiline header
                outletCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
                outletCell.font = { name: 'Calibri', size: 10, bold: true };
                outletCell.border = {
                    top: { style: 'thin' },
                    left: { style: 'thin' },
                    bottom: { style: 'thin' },
                    right: { style: 'thin' }
                };
                worksheet.getColumn(outletColIndex).width = 12;

                // IKest Header (Vertical merge 3-4) if applicable
                if (hasIkest) {
                    const ikestColIndex = outletColIndex + 1;
                    worksheet.mergeCells(3, ikestColIndex, 4, ikestColIndex);
                    const ikestCell = mainHeaderRow.getCell(ikestColIndex);
                    ikestCell.value = 'IKest';
                    ikestCell.alignment = { horizontal: 'center', vertical: 'middle' };
                    ikestCell.font = { name: 'Calibri', size: 10, bold: true };
                    ikestCell.border = {
                        top: { style: 'thin' },
                        left: { style: 'thin' },
                        bottom: { style: 'thin' },
                        right: { style: 'thin' }
                    };
                    worksheet.getColumn(ikestColIndex).width = 10;
                }

                // --- Row 4: Material Sub-headers ---
                const subHeaderRow = worksheet.getRow(4);

                // Material columns
                block.materials.forEach((mat, idx) => {
                    const cell = subHeaderRow.getCell(dataStartCol + idx);
                    cell.value = mat.label;
                    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
                    cell.font = { name: 'Calibri', size: 10 };
                    cell.border = {
                        top: { style: 'thin' },
                        left: { style: 'thin' },
                        bottom: { style: 'thin' },
                        right: { style: 'thin' }
                    };
                    // Set column width
                    worksheet.getColumn(dataStartCol + idx).width = 12;
                });

                // --- Data Rows (5 onwards) ---
                days.forEach((day, index) => {
                    const rowIndex = 5 + index;
                    const row = worksheet.getRow(rowIndex);

                    // Find data for this day
                    const dayData = block.days.find(d => d.day === day);
                    const values = dayData?.materialValues || {};

                    // Tgl Value
                    const tglValCell = row.getCell(startCol);
                    tglValCell.value = day;
                    tglValCell.alignment = { horizontal: 'center', vertical: 'middle' };
                    tglValCell.font = { name: 'Calibri', size: 11 };
                    tglValCell.border = {
                        top: { style: 'thin' },
                        left: { style: 'thin' },
                        bottom: { style: 'thin' },
                        right: { style: 'thin' }
                    };

                    // Material Values
                    block.materials.forEach((mat, idx) => {
                        const cell = row.getCell(dataStartCol + idx);
                        const val = values[mat.id];
                        cell.value = val !== undefined && val !== null ? Number(val) : '';
                        cell.numFmt = '0.00'; // 2 decimal places
                        cell.alignment = { horizontal: 'center', vertical: 'middle' };
                        cell.font = { name: 'Calibri', size: 11 };
                        cell.border = {
                            top: { style: 'thin' },
                            left: { style: 'thin' },
                            bottom: { style: 'thin' },
                            right: { style: 'thin' }
                        };
                    });

                    // Outlet Value
                    const outletValCell = row.getCell(outletColIndex);
                    const outletVal = dayData?.outletValue;
                    outletValCell.value = outletVal !== undefined && outletVal !== null ? Number(outletVal) : '';
                    outletValCell.numFmt = '0.00';
                    outletValCell.alignment = { horizontal: 'center', vertical: 'middle' };
                    outletValCell.font = { name: 'Calibri', size: 11 };
                    outletValCell.border = {
                        top: { style: 'thin' },
                        left: { style: 'thin' },
                        bottom: { style: 'thin' },
                        right: { style: 'thin' }
                    };

                    // IKest Value
                    if (hasIkest) {
                        const cell = row.getCell(outletColIndex + 1);
                        const val = dayData?.ikestValue; // Assuming this property exists in the data structure
                        cell.value = val !== undefined && val !== null ? Number(val) : '';
                        cell.numFmt = '0.00';
                        cell.alignment = { horizontal: 'center', vertical: 'middle' };
                        cell.font = { name: 'Calibri', size: 11 };
                        cell.border = {
                            top: { style: 'thin' },
                            left: { style: 'thin' },
                            bottom: { style: 'thin' },
                            right: { style: 'thin' }
                        };
                    }
                });

                // Update startCol for next block
                startCol += totalBlockCols + SPACING;
            });

            // Generate file
            // Generate file
            const buf = await workbook.xlsx.writeBuffer();
            const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

            // Use native download method to ensure filename is respected
            const filename = `Laporan_Moisture_${months[selectedMonth - 1].label}_${selectedYear}.xlsx`;
            const url = window.URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = filename;
            document.body.appendChild(anchor);
            anchor.click();

            // Cleanup
            document.body.removeChild(anchor);
            window.URL.revokeObjectURL(url);

        } catch (err) {
            console.error('Error exporting Excel:', err);
            // Optionally set error state here if you want to show user feedback for failure
        } finally {
            setExporting(false);
        }
    };

    return (
        <div className="qc-special-report flex-1 flex flex-col min-h-0 w-full h-full">
            {/* Header & Filters */}
            <div className="qc-special-toolbar bg-white/60 dark:bg-slate-900/60 backdrop-blur-sm rounded-2xl border border-white/40 dark:border-slate-800/40 shadow-lg shadow-slate-200/50 dark:shadow-none p-4 mb-6 transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-xl transition-colors">
                            <Droplets size={20} className="text-blue-600 dark:text-blue-400" />
                        </div>
                        <div>
                            {!hideTitle && <h3 className="font-bold text-slate-800 dark:text-slate-100 transition-colors">Laporan Moisture Bahan</h3>}
                            <p className="text-xs text-slate-500 dark:text-slate-400 transition-colors">
                                {blockConfigs.length} blok • {selectedMonth}/{selectedYear}
                            </p>
                        </div>
                    </div>

                    <div className="qc-special-actions flex items-center gap-3">
                        {/* Year selector */}
                        <div>
                            <select
                                aria-label="Tahun" value={selectedYear}
                                onChange={(e) => setSelectedYear(Number(e.target.value))}
                                className="pl-8 pr-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm focus:ring-2 focus:ring-blue-500/20 outline-none appearance-none hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer transition-colors"
                            >
                                {years.map(year => (
                                    <option key={year} value={year} className="dark:bg-slate-800">{year}</option>
                                ))}
                            </select>
                        </div>

                        {/* Month selector */}
                        <select
                            aria-label="Bulan" value={selectedMonth}
                            onChange={(e) => setSelectedMonth(Number(e.target.value))}
                            className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm focus:ring-2 focus:ring-blue-500/20 outline-none appearance-none hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer min-w-[100px] transition-colors"
                        >
                            {months.map(month => (
                                <option key={month.value} value={month.value} className="dark:bg-slate-800">{month.label}</option>
                            ))}
                        </select>

                        {/* Export Excel button */}
                        <button type="button" aria-label="Ekspor XLSX"
                            onClick={handleExportExcel}
                            disabled={loading || exporting || blockData.length === 0}
                            className="qc-report-button qc-report-primary flex items-center gap-2 px-3 py-1.5 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-900/30 text-green-700 dark:text-green-400 hover:bg-green-100 dark:hover:bg-green-900/30 hover:border-green-300 dark:hover:border-green-800 transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                            title="Ekspor ke Excel"
                        >
                            <Download size={14} aria-hidden="true" />
                            <span className="text-xs font-medium">{exporting ? 'Mengekspor…' : 'Ekspor XLSX'}</span>
                        </button>

                        {/* Refresh button */}
                        <button type="button" aria-label="Muat ulang"
                            onClick={handleRefresh}
                            disabled={loading}
                            className="qc-report-button p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 hover:border-blue-100 dark:hover:border-blue-900/30 transition-all shadow-sm disabled:opacity-50"
                            title="Refresh Data"
                        >
                            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                        </button>
                    </div>
                </div>
            </div>

            {/* Content Area */}
            <div className="flex-1 overflow-auto">
                {/* Loading State */}
                {loading && blockData.length === 0 && (
                    <div className="flex items-center justify-center h-64">
                        <div className="flex flex-col items-center gap-3">
                            <RefreshCw size={32} className="text-blue-500 dark:text-blue-400 animate-spin" />
                            <span className="text-sm font-medium text-slate-500 dark:text-slate-400 transition-colors">Memuat data moisture...</span>
                        </div>
                    </div>
                )}

                {/* Error State */}
                {error && (
                    <div className="flex items-center justify-center h-64">
                        <div className="flex flex-col items-center gap-3 max-w-md text-center">
                            <div className="p-3 bg-amber-100 dark:bg-amber-900/20 rounded-full transition-colors">
                                <AlertCircle size={32} className="text-amber-600 dark:text-amber-400" />
                            </div>
                            <p className="text-sm text-slate-600 dark:text-slate-400 transition-colors">{error}</p>
                            <p className="text-xs text-slate-400 dark:text-slate-500 transition-colors">
                                Pastikan migration sudah dijalankan dan data konfigurasi blok sudah diisi.
                            </p>
                        </div>
                    </div>
                )}

                {/* Empty State */}
                {!loading && !error && blockData.length === 0 && (
                    <div className="flex items-center justify-center h-64">
                        <div className="flex flex-col items-center gap-3 text-center">
                            <div className="p-3 bg-slate-100 dark:bg-slate-800 rounded-full transition-colors">
                                <Droplets size={32} className="text-slate-400 dark:text-slate-500" />
                            </div>
                            <p className="text-sm font-medium text-slate-600 dark:text-slate-400 transition-colors">Belum ada konfigurasi blok</p>
                            <p className="text-xs text-slate-400 dark:text-slate-500 max-w-sm transition-colors">
                                Tambahkan konfigurasi blok moisture di tabel <code className="bg-slate-100 dark:bg-slate-800 px-1 rounded transition-colors">moisture_block_materials</code>
                            </p>
                        </div>
                    </div>
                )}

                {/* Blocks Grid */}
                {blockData.length > 0 && (
                    <div
                        className="qc-special-blocks grid gap-6"
                        style={{
                            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))'
                        }}
                    >
                        {blockData.map((block) => (
                            <MoistureBlock
                                key={block.blockId}
                                block={block}
                                year={selectedYear}
                                month={selectedMonth}
                            />
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

export default MoistureReportTab;
