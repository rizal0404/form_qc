import React, { useState, useEffect } from 'react';
import { X, Download, Calendar, RefreshCcw, AlertCircle } from 'lucide-react';
import { api } from '../../services/apiProvider';
import { usePermissions } from '../../services/permissions';
import { useAuthStore } from '../../stores/authStore';
import { Plant, ProductionUnit as Unit, SampleDefinition } from '../../types';
import { AbnormalityFilter, NoteAbnormality, StartStopData } from '../../types/abnormality';
import ExcelJS from 'exceljs';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    defaultStartDate?: string;
    defaultEndDate?: string;
    defaultPlant?: string;
    defaultUnit?: string;
    defaultSample?: string;
}

export const AbnormalityDownloadModal: React.FC<Props> = ({
    isOpen,
    onClose,
    defaultStartDate,
    defaultEndDate,
    defaultPlant = '',
    defaultUnit = '',
    defaultSample = ''
}) => {
    const userProfile = useAuthStore(state => state.userProfile);
    const permissions = usePermissions(userProfile);

    // Filter states
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [selectedPlant, setSelectedPlant] = useState('');
    const [selectedUnit, setSelectedUnit] = useState('');
    const [selectedSample, setSelectedSample] = useState('');
    const [selectedKategori, setSelectedKategori] = useState('');

    // Master data
    const [plants, setPlants] = useState<Plant[]>([]);
    const [units, setUnits] = useState<Unit[]>([]);
    const [samples, setSamples] = useState<SampleDefinition[]>([]);
    const [customCategories, setCustomCategories] = useState<string[]>([]);

    // Loading & status
    const [loadingMaster, setLoadingMaster] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Initial load and sync defaults
    useEffect(() => {
        if (isOpen) {
            setStartDate(defaultStartDate || new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
            setEndDate(defaultEndDate || new Date().toISOString().split('T')[0]);
            setSelectedPlant(defaultPlant);
            setSelectedUnit(defaultUnit);
            setSelectedSample(defaultSample);
            setSelectedKategori('');
            setError(null);
            loadMasterData();
        }
    }, [isOpen, defaultStartDate, defaultEndDate, defaultPlant, defaultUnit, defaultSample]);

    const loadMasterData = async () => {
        setLoadingMaster(true);
        try {
            // Load Plants
            const plantsData = await api.plants.getAll();
            const accessiblePlants = plantsData.filter(p => permissions.canAccessScope('plants', p.id));
            setPlants(accessiblePlants);

            // Load all unique categories from abnormality records
            const records = await api.abnormality.getAbnormalityRecords();
            const uniqueCats = Array.from(new Set(records.map(r => r.kategori).filter(Boolean))).sort();
            setCustomCategories(uniqueCats);
        } catch (err) {
            console.error('Error loading download master data:', err);
            setError('Gagal memuat data filter');
        } finally {
            setLoadingMaster(false);
        }
    };

    // Cascading dropdowns inside modal
    useEffect(() => {
        if (!selectedPlant) {
            setUnits([]);
            setSelectedUnit('');
            return;
        }
        api.units.getByPlant(selectedPlant).then(data => {
            const accessibleUnits = data.filter(u => permissions.canAccessScope('units', u.id));
            setUnits(accessibleUnits);
        });
        // Clear children unless they match the default value loaded on open
        if (selectedPlant !== defaultPlant) {
            setSelectedUnit('');
        }
    }, [selectedPlant, defaultPlant]);

    useEffect(() => {
        if (!selectedUnit) {
            setSamples([]);
            setSelectedSample('');
            return;
        }
        api.samples.getByUnit(selectedUnit).then(setSamples);
        if (selectedUnit !== defaultUnit) {
            setSelectedSample('');
        }
    }, [selectedUnit, defaultUnit]);

    // Handle Export logic
    const handleDownload = async () => {
        if (!startDate || !endDate) {
            setError('Silakan pilih rentang tanggal.');
            return;
        }

        setExporting(true);
        setError(null);

        try {
            const dateFromFormatted = `${startDate}T00:00:00+08:00`;
            const dateToFormatted = `${endDate}T23:59:59+08:00`;

            const filter: AbnormalityFilter = {
                dateFrom: dateFromFormatted,
                dateTo: dateToFormatted
            };

            const workbook = new ExcelJS.Workbook();
            workbook.creator = 'CemLab QC';
            workbook.lastModifiedBy = 'CemLab QC';
            workbook.created = new Date();
            workbook.modified = new Date();

            // Set up common spreadsheet styling
            const headerFill: ExcelJS.Fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FF475569' } // Slate-600
            };
            const zebraFill: ExcelJS.Fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FFF8FAFC' } // Slate-50 (Zebra striping)
            };
            const borderStyle: Partial<ExcelJS.Borders> = {
                top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
            };
            const headerBorder: Partial<ExcelJS.Borders> = {
                top: { style: 'thin', color: { argb: 'FF1E293B' } },
                bottom: { style: 'medium', color: { argb: 'FF1E293B' } },
                left: { style: 'thin', color: { argb: 'FF1E293B' } },
                right: { style: 'thin', color: { argb: 'FF1E293B' } }
            };

            const helperAutoFitColumns = (worksheet: ExcelJS.Worksheet) => {
                worksheet.views = [{ showGridLines: true }];
                worksheet.columns.forEach((column) => {
                    let maxLength = 0;
                    column.eachCell?.({ includeEmpty: true }, (cell) => {
                        const columnLength = cell.value ? String(cell.value).length : 0;
                        if (columnLength > maxLength) {
                            maxLength = columnLength;
                        }
                    });
                    column.width = Math.max(12, maxLength + 4);
                });
            };

            // Determine what sheets to generate based on category filter
            const isAll = !selectedKategori;
            const isStartStop = selectedKategori === 'START_STOP';
            const isControlOutlier = selectedKategori === 'CONTROL_OUTLIER';
            const isCustomNotes = !isAll && !isStartStop && !isControlOutlier;

            // 1. Generate SHEET: Catatan Abnormalitas (Notes)
            if (isAll || isCustomNotes) {
                // Fetch Notes Abnormality
                const notes = await api.abnormality.getNotesAbnormalities(filter);
                
                // Filter client side based on inputs
                let filteredNotes = [...notes];
                if (selectedPlant) filteredNotes = filteredNotes.filter(n => n.plantId === selectedPlant);
                if (selectedUnit) filteredNotes = filteredNotes.filter(n => n.unitId === selectedUnit);
                if (selectedSample) filteredNotes = filteredNotes.filter(n => n.sampleId === selectedSample);
                if (selectedKategori) filteredNotes = filteredNotes.filter(n => n.kategori === selectedKategori);

                const ws = workbook.addWorksheet('Catatan Abnormalitas');

                // Title Block
                ws.mergeCells('A1:G1');
                const titleCell = ws.getCell('A1');
                titleCell.value = 'LAPORAN DATA ABNORMALITAS (NOTES)';
                titleCell.font = { bold: true, size: 14, name: 'Calibri', color: { argb: 'FF1E293B' } };
                titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
                ws.getRow(1).height = 30;

                // Info Metadata
                ws.getCell('A2').value = `Periode: ${startDate} s/d ${endDate}`;
                ws.getCell('A2').font = { italic: true, size: 10, name: 'Calibri' };
                ws.getCell('A3').value = `Filter - Plant: ${plants.find(p => p.id === selectedPlant)?.name || 'Semua'}, Unit: ${units.find(u => u.id === selectedUnit)?.name || 'Semua'}, Sampel: ${samples.find(s => s.id === selectedSample)?.name || 'Semua'}, Kategori: ${selectedKategori || 'Semua'}`;
                ws.getCell('A3').font = { italic: true, size: 10, name: 'Calibri' };

                // Table headers
                const headers = ['No', 'Waktu', 'Plant', 'Unit', 'Sub-Unit / Sampel', 'Kategori', 'Deskripsi / Catatan'];
                ws.addRow([]); // Row 4 empty spacer
                const headerRow = ws.addRow(headers); // Row 5 headers
                headerRow.height = 25;
                headerRow.eachCell((cell) => {
                    cell.fill = headerFill;
                    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Calibri' };
                    cell.alignment = { vertical: 'middle', horizontal: 'center' };
                    cell.border = headerBorder;
                });

                if (filteredNotes.length === 0) {
                    const row = ws.addRow(['-', '-', '-', '-', '-', '-', 'Tidak ada catatan abnormalitas pada periode ini.']);
                    row.height = 20;
                    row.eachCell((cell) => {
                        cell.border = borderStyle;
                        cell.font = { name: 'Calibri', size: 10, italic: true };
                        cell.alignment = { vertical: 'middle', horizontal: 'center' };
                    });
                } else {
                    // Add data rows
                    filteredNotes.forEach((n, idx) => {
                        const localTime = new Date(n.scheduledTime).toLocaleString('id-ID');
                        const rowData = [
                            idx + 1,
                            localTime,
                            plants.find(p => p.id === n.plantId)?.name || 'Unknown',
                            n.unitName || '-',
                            `${n.subUnitName || ''} - ${n.sampleName || ''}`,
                            n.kategori || '-',
                            n.abnormalDesc || n.notes || '-'
                        ];
                        const row = ws.addRow(rowData);
                        row.height = 20;

                        // Formatting cells
                        row.eachCell((cell, colIndex) => {
                            cell.border = borderStyle;
                            cell.font = { name: 'Calibri', size: 10 };
                            
                            // Alignments
                            if (colIndex === 1 || colIndex === 2) {
                                cell.alignment = { vertical: 'middle', horizontal: 'center' };
                            } else {
                                cell.alignment = { vertical: 'middle', horizontal: 'left' };
                            }

                            // Zebra striping
                            if (idx % 2 === 1) {
                                cell.fill = zebraFill;
                            }
                        });
                    });
                }

                helperAutoFitColumns(ws);
            }

            // 2. Generate SHEET: Start-Stop Produksi
            if (isAll || isStartStop) {
                // Fetch Start Stop
                let ssDataList: StartStopData[] = [];
                if (selectedUnit) {
                    const ss = await api.abnormality.getStartStopData('unit', selectedUnit, filter.dateFrom, filter.dateTo);
                    ssDataList.push(ss);
                } else {
                    const targetUnits = selectedPlant
                        ? units
                        : await api.units.getAll().then(data => data.filter(u => permissions.canAccessScope('units', u.id)));

                    const ssPromises = targetUnits.map(u =>
                        api.abnormality.getStartStopData('unit', u.id, filter.dateFrom, filter.dateTo)
                            .catch(() => null)
                    );
                    const ssResults = await Promise.all(ssPromises);
                    ssDataList = ssResults.filter((r): r is StartStopData => r !== null && r.stopCount > 0);
                }

                // Extract all stop events
                const allStopEvents = ssDataList.flatMap(unitData =>
                    unitData.stops.map(stop => ({
                        unitName: unitData.entityName,
                        startTime: stop.startTime,
                        endTime: stop.endTime,
                        durationHours: stop.durationHours,
                        durationText: stop.durationText
                    }))
                );

                const ws = workbook.addWorksheet('Start-Stop Produksi');

                ws.mergeCells('A1:F1');
                const titleCell = ws.getCell('A1');
                titleCell.value = 'LAPORAN DATA START-STOP PRODUKSI';
                titleCell.font = { bold: true, size: 14, name: 'Calibri', color: { argb: 'FF1E293B' } };
                titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
                ws.getRow(1).height = 30;

                ws.getCell('A2').value = `Periode: ${startDate} s/d ${endDate}`;
                ws.getCell('A2').font = { italic: true, size: 10, name: 'Calibri' };

                const headers = ['No', 'Unit', 'Waktu Mulai Stop', 'Waktu Selesai Stop', 'Durasi (Jam)', 'Format Teks'];
                ws.addRow([]); // Empty row
                const headerRow = ws.addRow(headers);
                headerRow.height = 25;
                headerRow.eachCell((cell) => {
                    cell.fill = headerFill;
                    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Calibri' };
                    cell.alignment = { vertical: 'middle', horizontal: 'center' };
                    cell.border = headerBorder;
                });

                if (allStopEvents.length === 0) {
                    const row = ws.addRow(['-', '-', '-', '-', '-', 'Tidak ada data start-stop pada periode ini.']);
                    row.height = 20;
                    row.eachCell((cell) => {
                        cell.border = borderStyle;
                        cell.font = { name: 'Calibri', size: 10, italic: true };
                        cell.alignment = { vertical: 'middle', horizontal: 'center' };
                    });
                } else {
                    allStopEvents.forEach((evt, idx) => {
                        const localStart = evt.startTime ? new Date(evt.startTime).toLocaleString('id-ID') : '-';
                        const localEnd = evt.endTime ? new Date(evt.endTime).toLocaleString('id-ID') : 'Running...';
                        const rowData = [
                            idx + 1,
                            evt.unitName,
                            localStart,
                            localEnd,
                            evt.durationHours,
                            evt.durationText
                        ];
                        const row = ws.addRow(rowData);
                        row.height = 20;

                        row.eachCell((cell, colIndex) => {
                            cell.border = borderStyle;
                            cell.font = { name: 'Calibri', size: 10 };

                            if (colIndex === 1 || colIndex === 3 || colIndex === 4 || colIndex === 6) {
                                cell.alignment = { vertical: 'middle', horizontal: 'center' };
                            } else if (colIndex === 5) {
                                cell.alignment = { vertical: 'middle', horizontal: 'right' };
                                cell.numFmt = '0.0';
                            } else {
                                cell.alignment = { vertical: 'middle', horizontal: 'left' };
                            }

                            if (idx % 2 === 1) {
                                cell.fill = zebraFill;
                            }
                        });
                    });
                }

                helperAutoFitColumns(ws);
            }

            // 3. Generate SHEET: Outlier Sampel Kontrol
            if (isAll || isControlOutlier) {
                // Fetch Control Outliers
                const ctrlFilter = {
                    plantId: selectedPlant || undefined,
                    unitId: selectedUnit || undefined,
                    sampleId: selectedSample || undefined,
                    dateFrom: dateFromFormatted,
                    dateTo: dateToFormatted
                };
                const ctrlData = await api.abnormality.getControlSampleValidation(ctrlFilter);

                const ws = workbook.addWorksheet('Outlier Sampel Kontrol');

                ws.mergeCells('A1:H1');
                const titleCell = ws.getCell('A1');
                titleCell.value = 'LAPORAN OUTLIER SAMPEL KONTROL';
                titleCell.font = { bold: true, size: 14, name: 'Calibri', color: { argb: 'FF1E293B' } };
                titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
                ws.getRow(1).height = 30;

                ws.getCell('A2').value = `Periode: ${startDate} s/d ${endDate}`;
                ws.getCell('A2').font = { italic: true, size: 10, name: 'Calibri' };

                const headers = [
                    'No', 'Sampel Kontrol', 'Parameter Uji', 'Total Records',
                    'Jumlah Outlier', 'Persentase Outlier', 'Jumlah Warning', 'Rata-rata Deviasi'
                ];
                ws.addRow([]); // Empty row
                const headerRow = ws.addRow(headers);
                headerRow.height = 25;
                headerRow.eachCell((cell) => {
                    cell.fill = headerFill;
                    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Calibri' };
                    cell.alignment = { vertical: 'middle', horizontal: 'center' };
                    cell.border = headerBorder;
                });

                if (ctrlData.length === 0) {
                    const row = ws.addRow(['-', '-', '-', '-', '-', '-', '-', 'Tidak ada data outlier sampel kontrol pada periode ini.']);
                    row.height = 20;
                    row.eachCell((cell) => {
                        cell.border = borderStyle;
                        cell.font = { name: 'Calibri', size: 10, italic: true };
                        cell.alignment = { vertical: 'middle', horizontal: 'center' };
                    });
                } else {
                    ctrlData.forEach((c, idx) => {
                        const rowData = [
                            idx + 1,
                            c.controlSampleName,
                            c.parameterName,
                            c.totalRecords,
                            c.outlierCount,
                            c.outlierPercent / 100, // convert percentage back to decimal for excel % styling
                            c.warningCount,
                            c.averageDeviation
                        ];
                        const row = ws.addRow(rowData);
                        row.height = 20;

                        row.eachCell((cell, colIndex) => {
                            cell.border = borderStyle;
                            cell.font = { name: 'Calibri', size: 10 };

                            if (colIndex === 1 || colIndex === 3) {
                                cell.alignment = { vertical: 'middle', horizontal: 'center' };
                            } else if (colIndex >= 4 && colIndex <= 8) {
                                cell.alignment = { vertical: 'middle', horizontal: 'right' };
                                
                                if (colIndex === 6) {
                                    cell.numFmt = '0.00%';
                                } else if (colIndex === 8) {
                                    cell.numFmt = '0.000';
                                } else {
                                    cell.numFmt = '#,##0';
                                }
                            } else {
                                cell.alignment = { vertical: 'middle', horizontal: 'left' };
                            }

                            if (idx % 2 === 1) {
                                cell.fill = zebraFill;
                            }
                        });
                    });
                }

                helperAutoFitColumns(ws);
            }

            // Check if we generated any worksheets
            if (workbook.worksheets.length === 0) {
                setError('Tidak ada data abnormalitas yang ditemukan dengan kriteria filter tersebut.');
                setExporting(false);
                return;
            }

            // Write and download workbook
            const buffer = await workbook.xlsx.writeBuffer();
            const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
            
            const fileSuffix = `${startDate}_sd_${endDate}`;
            const fileName = `Laporan_Abnormalitas_${fileSuffix}.xlsx`;

            const url = window.URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = fileName;
            document.body.appendChild(anchor);
            anchor.click();

            // Clean up
            document.body.removeChild(anchor);
            window.URL.revokeObjectURL(url);
            onClose();

        } catch (err) {
            console.error('Export Error:', err);
            setError('Terjadi kesalahan saat memproses data dan membuat file Excel.');
        } finally {
            setExporting(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
                
                {/* Header */}
                <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/50">
                    <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                        <Download size={18} className="text-emerald-500" />
                        Download Data Abnormalitas
                    </h3>
                    <button 
                        onClick={onClose}
                        className="p-1 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
                        disabled={exporting}
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Body / Form */}
                <div className="p-5 space-y-4 overflow-y-auto">
                    {error && (
                        <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/30 rounded-xl text-red-600 dark:text-red-400 text-sm flex gap-2 items-start">
                            <AlertCircle size={16} className="shrink-0 mt-0.5" />
                            <span>{error}</span>
                        </div>
                    )}

                    {loadingMaster ? (
                        <div className="py-8 flex flex-col items-center justify-center text-slate-400 gap-2">
                            <RefreshCcw size={24} className="animate-spin text-slate-300" />
                            <span className="text-sm">Memuat data filter...</span>
                        </div>
                    ) : (
                        <>
                            {/* Date Range */}
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase block mb-1">Tanggal Mulai</label>
                                    <input
                                        type="date"
                                        value={startDate}
                                        onChange={e => setStartDate(e.target.value)}
                                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase block mb-1">Tanggal Akhir</label>
                                    <input
                                        type="date"
                                        value={endDate}
                                        onChange={e => setEndDate(e.target.value)}
                                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 outline-none"
                                    />
                                </div>
                            </div>

                            {/* Plant Select */}
                            <div>
                                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase block mb-1">Plant</label>
                                <select
                                    value={selectedPlant}
                                    onChange={e => setSelectedPlant(e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 outline-none"
                                >
                                    <option value="">-- Semua Plant --</option>
                                    {plants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </select>
                            </div>

                            {/* Unit Select */}
                            <div>
                                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase block mb-1">Unit</label>
                                <select
                                    value={selectedUnit}
                                    onChange={e => setSelectedUnit(e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 outline-none disabled:opacity-50"
                                    disabled={!selectedPlant}
                                >
                                    <option value="">-- Semua Unit --</option>
                                    {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                                </select>
                            </div>

                            {/* Sample Select */}
                            <div>
                                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase block mb-1">Sampel</label>
                                <select
                                    value={selectedSample}
                                    onChange={e => setSelectedSample(e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 outline-none disabled:opacity-50"
                                    disabled={!selectedUnit}
                                >
                                    <option value="">-- Semua Sampel --</option>
                                    {samples.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                </select>
                            </div>

                            {/* Category Select */}
                            <div>
                                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase block mb-1">Kategori Abnormalitas</label>
                                <select
                                    value={selectedKategori}
                                    onChange={e => setSelectedKategori(e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 outline-none"
                                >
                                    <option value="">-- Semua Kategori --</option>
                                    <optgroup label="Tipe Sistem">
                                        <option value="START_STOP">Start-Stop Produksi</option>
                                        <option value="CONTROL_OUTLIER">Outlier Sampel Kontrol</option>
                                    </optgroup>
                                    <optgroup label="Kategori Master Data">
                                        {customCategories.map(cat => (
                                            <option key={cat} value={cat}>{cat}</option>
                                        ))}
                                    </optgroup>
                                </select>
                            </div>
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50 dark:bg-slate-800/50">
                    <button 
                        onClick={onClose} 
                        className="px-4 py-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-bold rounded-lg transition-colors text-sm"
                        disabled={exporting}
                    >
                        Batal
                    </button>
                    <button 
                        onClick={handleDownload}
                        disabled={exporting || loadingMaster}
                        className="flex items-center gap-2 px-5 py-2 rounded-lg font-bold bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:dark:bg-slate-700 text-white transition-all shadow-md shadow-emerald-600/10 text-sm"
                    >
                        {exporting ? (
                            <>
                                <RefreshCcw size={16} className="animate-spin" />
                                Memproses...
                            </>
                        ) : (
                            <>
                                <Download size={16} />
                                Unduh (.xlsx)
                            </>
                        )}
                    </button>
                </div>

            </div>
        </div>
    );
};
