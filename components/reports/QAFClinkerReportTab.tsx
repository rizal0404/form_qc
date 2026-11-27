import React, { useState, useEffect, useMemo } from 'react';
import { Calendar, RefreshCw, Package, AlertCircle, Download } from 'lucide-react';
import { api } from '../../services/apiProvider';
import { ClinkerSampleConfig, QAFClinkerBlockData, QAF_CLINKER_COLUMNS } from '../../types/qafClinker';
import { QAFClinkerBlock } from './QAFClinkerBlock';
import ExcelJS from 'exceljs';

/**
 * QAFClinkerReportTab Component
 * Displays QAF (Quality Assurance Factor) report for Clinker samples
 * Shows daily metrics: SIG, Export, QISI, C3S<58, FCaO>1.5, C3S<60, FCaO>2
 */
export const QAFClinkerReportTab: React.FC<{ hideTitle?: boolean }> = ({ hideTitle = false }) => {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [exporting, setExporting] = useState(false);

    // Date selection
    const currentDate = new Date();
    const [selectedYear, setSelectedYear] = useState(currentDate.getFullYear());
    const [selectedMonth, setSelectedMonth] = useState(currentDate.getMonth() + 1);

    // Data
    const [clinkerSamples, setClinkerSamples] = useState<ClinkerSampleConfig[]>([]);
    const [blockData, setBlockData] = useState<QAFClinkerBlockData[]>([]);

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

    // Fetch clinker samples on mount
    useEffect(() => {
        fetchClinkerSamples();
    }, []);

    // Fetch data when samples or date changes
    useEffect(() => {
        if (clinkerSamples.length > 0) {
            fetchQAFData();
        }
    }, [clinkerSamples, selectedYear, selectedMonth]);

    const fetchClinkerSamples = async () => {
        try {
            setLoading(true);
            const samples = await api.qafClinker.getClinkerSamples();
            setClinkerSamples(samples);
            setError(null);
        } catch (err) {
            console.error('Error fetching clinker samples:', err);
            setError('Gagal memuat daftar sampel clinker.');
        } finally {
            setLoading(false);
        }
    };

    const fetchQAFData = async () => {
        if (clinkerSamples.length === 0) return;

        try {
            setLoading(true);
            const data = await api.qafClinker.getQAFClinkerData(clinkerSamples, selectedYear, selectedMonth);
            setBlockData(data);
            setError(null);
        } catch (err) {
            console.error('Error fetching QAF data:', err);
            setError('Gagal memuat data QAF Clinker.');
        } finally {
            setLoading(false);
        }
    };

    const handleRefresh = () => {
        fetchClinkerSamples();
    };

    const handleExportExcel = async () => {
        if (blockData.length === 0) return;

        try {
            setExporting(true);
            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('QAF Clinker Report');

            // Calculate days in month
            const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
            const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);

            // Starting column index
            let startCol = 1;
            const SPACING = 2;

            // Iterate over each block
            blockData.forEach((block) => {
                const totalCols = 1 + QAF_CLINKER_COLUMNS.length; // Tgl + 7 QAF columns

                // Row 2: Block Header
                worksheet.mergeCells(2, startCol, 2, startCol + totalCols - 1);
                const blockHeaderCell = worksheet.getRow(2).getCell(startCol);
                blockHeaderCell.value = block.sampleName;
                blockHeaderCell.alignment = { horizontal: 'left', vertical: 'middle' };
                blockHeaderCell.font = { bold: true, name: 'Calibri', size: 11 };
                blockHeaderCell.border = {
                    top: { style: 'thin' },
                    left: { style: 'thin' },
                    bottom: { style: 'thin' },
                    right: { style: 'thin' }
                };

                // Row 3: Tgl header (merged with row 4) + QAF group header
                worksheet.mergeCells(3, startCol, 4, startCol);
                const tglCell = worksheet.getRow(3).getCell(startCol);
                tglCell.value = 'Tgl';
                tglCell.alignment = { horizontal: 'center', vertical: 'middle' };
                tglCell.font = { bold: true, name: 'Calibri', size: 11 };
                tglCell.border = {
                    top: { style: 'thin' },
                    left: { style: 'thin' },
                    bottom: { style: 'thin' },
                    right: { style: 'thin' }
                };
                worksheet.getColumn(startCol).width = 6;

                // QAF group header
                worksheet.mergeCells(3, startCol + 1, 3, startCol + QAF_CLINKER_COLUMNS.length);
                const qafGroupCell = worksheet.getRow(3).getCell(startCol + 1);
                qafGroupCell.value = 'QAF';
                qafGroupCell.alignment = { horizontal: 'center', vertical: 'middle' };
                qafGroupCell.font = { bold: true, italic: true, name: 'Calibri', size: 11 };
                qafGroupCell.border = {
                    top: { style: 'thin' },
                    left: { style: 'thin' },
                    bottom: { style: 'thin' },
                    right: { style: 'thin' }
                };

                // Row 4: Column sub-headers
                QAF_CLINKER_COLUMNS.forEach((col, idx) => {
                    const cell = worksheet.getRow(4).getCell(startCol + 1 + idx);
                    cell.value = col.shortLabel;
                    cell.alignment = { horizontal: 'center', vertical: 'middle' };
                    cell.font = { name: 'Calibri', size: 10 };
                    cell.border = {
                        top: { style: 'thin' },
                        left: { style: 'thin' },
                        bottom: { style: 'thin' },
                        right: { style: 'thin' }
                    };
                    worksheet.getColumn(startCol + 1 + idx).width = 10;
                });

                // Data rows (starting from row 5)
                days.forEach((day, index) => {
                    const rowIndex = 5 + index;
                    const row = worksheet.getRow(rowIndex);
                    const dayData = block.days.find(d => d.day === day);

                    // Tgl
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

                    // QAF values (all percentages)
                    QAF_CLINKER_COLUMNS.forEach((col, idx) => {
                        const cell = row.getCell(startCol + 1 + idx);
                        const val = dayData?.[col.key];
                        cell.value = val !== null && val !== undefined ? val : '';
                        cell.numFmt = '0.00'; // All values are percentages
                        cell.alignment = { horizontal: 'center', vertical: 'middle' };
                        cell.font = { name: 'Calibri', size: 11 };
                        cell.border = {
                            top: { style: 'thin' },
                            left: { style: 'thin' },
                            bottom: { style: 'thin' },
                            right: { style: 'thin' }
                        };
                    });
                });

                // Statistics rows
                const avgRowIndex = 5 + daysInMonth;
                const stdRowIndex = avgRowIndex + 1;

                // Average row
                const avgRow = worksheet.getRow(avgRowIndex);
                avgRow.getCell(startCol).value = 'Average';
                avgRow.getCell(startCol).font = { bold: true, name: 'Calibri', size: 11 };
                avgRow.getCell(startCol).alignment = { horizontal: 'left', vertical: 'middle' };
                avgRow.getCell(startCol).border = {
                    top: { style: 'thin' },
                    left: { style: 'thin' },
                    bottom: { style: 'thin' },
                    right: { style: 'thin' }
                };

                QAF_CLINKER_COLUMNS.forEach((col, idx) => {
                    const cell = avgRow.getCell(startCol + 1 + idx);
                    const val = block.statistics.average[col.key];
                    cell.value = val !== null ? val : '';
                    cell.numFmt = '0.00'; // All values are percentages
                    cell.alignment = { horizontal: 'center', vertical: 'middle' };
                    cell.font = { name: 'Calibri', size: 11 };
                    cell.border = {
                        top: { style: 'thin' },
                        left: { style: 'thin' },
                        bottom: { style: 'thin' },
                        right: { style: 'thin' }
                    };
                });

                // Std dev row
                const stdRow = worksheet.getRow(stdRowIndex);
                stdRow.getCell(startCol).value = 'Std dev.';
                stdRow.getCell(startCol).font = { bold: true, name: 'Calibri', size: 11 };
                stdRow.getCell(startCol).alignment = { horizontal: 'left', vertical: 'middle' };
                stdRow.getCell(startCol).border = {
                    top: { style: 'thin' },
                    left: { style: 'thin' },
                    bottom: { style: 'thin' },
                    right: { style: 'thin' }
                };

                QAF_CLINKER_COLUMNS.forEach((col, idx) => {
                    const cell = stdRow.getCell(startCol + 1 + idx);
                    const val = block.statistics.stdDev[col.key];
                    cell.value = val !== null ? val : '';
                    cell.numFmt = '0.00'; // All values are percentages
                    cell.alignment = { horizontal: 'center', vertical: 'middle' };
                    cell.font = { name: 'Calibri', size: 11 };
                    cell.border = {
                        top: { style: 'thin' },
                        left: { style: 'thin' },
                        bottom: { style: 'thin' },
                        right: { style: 'thin' }
                    };
                });

                // Update startCol for next block
                startCol += totalCols + SPACING;
            });

            // Generate file
            const buf = await workbook.xlsx.writeBuffer();
            const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

            const filename = `Laporan_QAF_Clinker_${months[selectedMonth - 1].label}_${selectedYear}.xlsx`;
            const url = window.URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = filename;
            document.body.appendChild(anchor);
            anchor.click();
            document.body.removeChild(anchor);
            window.URL.revokeObjectURL(url);

        } catch (err) {
            console.error('Error exporting Excel:', err);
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
                        <div className="p-2 bg-amber-100 dark:bg-amber-900/30 rounded-xl transition-colors">
                            <Package size={20} className="text-amber-600 dark:text-amber-400" />
                        </div>
                        <div>
                            {!hideTitle && <h3 className="font-bold text-slate-800 dark:text-slate-100 transition-colors">Laporan QAF Clinker</h3>}
                            <p className="text-xs text-slate-500 dark:text-slate-400 transition-colors">
                                {clinkerSamples.length} sampel • {selectedMonth}/{selectedYear}
                            </p>
                        </div>
                    </div>

                    <div className="qc-special-actions flex items-center gap-3">
                        {/* Year selector */}
                        <div>
                            <select
                                aria-label="Tahun" value={selectedYear}
                                onChange={(e) => setSelectedYear(Number(e.target.value))}
                                className="pl-8 pr-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm focus:ring-2 focus:ring-amber-500/20 outline-none appearance-none hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer transition-colors"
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
                            className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm focus:ring-2 focus:ring-amber-500/20 outline-none appearance-none hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer min-w-[100px] transition-colors"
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
                            className="qc-report-button p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/20 hover:border-amber-100 dark:hover:border-amber-900/30 transition-all shadow-sm disabled:opacity-50"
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
                            <RefreshCw size={32} className="text-amber-500 dark:text-amber-400 animate-spin" />
                            <span className="text-sm font-medium text-slate-500 dark:text-slate-400 transition-colors">Memuat data QAF Clinker...</span>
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
                                Pastikan terdapat sampel dengan nama "CL" dari unit/sub-unit Kiln.
                            </p>
                        </div>
                    </div>
                )}

                {/* Empty State */}
                {!loading && !error && blockData.length === 0 && (
                    <div className="flex items-center justify-center h-64">
                        <div className="flex flex-col items-center gap-3 text-center">
                            <div className="p-3 bg-slate-100 rounded-full">
                                <Package size={32} className="text-slate-400" />
                            </div>
                            <p className="text-sm font-medium text-slate-600">Tidak ada sampel clinker ditemukan</p>
                            <p className="text-xs text-slate-400 max-w-sm">
                                Sampel clinker harus memiliki nama mengandung "CL" dan berada di unit/sub-unit Kiln.
                            </p>
                        </div>
                    </div>
                )}

                {/* Blocks Grid */}
                {blockData.length > 0 && (
                    <div
                        className="qc-special-blocks grid gap-6"
                        style={{
                            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))'
                        }}
                    >
                        {blockData.map((block) => (
                            <QAFClinkerBlock
                                key={block.sampleId}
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

export default QAFClinkerReportTab;
