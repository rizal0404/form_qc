import React, { useState, useEffect, useRef } from 'react';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import { Download, Upload, FileSpreadsheet, AlertCircle, CheckCircle2, Loader2, Database, Info, ChevronLeft, Building2, Table, X, Check } from 'lucide-react';
import { api } from '../services/api';
import { SampleDefinition, AnalysisParameter, AnalysisRecord, Shift, Plant, ProductionUnit, SubUnit } from '../types';
import { supabase } from '../services/supabaseClient';
import { getShiftForTime } from '../services/timeUtils';

type PreviewRecord = {
    id: string; // Temp ID (Sheet + Row)
    sheetName: string;
    rowNumber: number;
    sampleName: string;
    sampleId: string;
    date: string;
    time: string;
    shift: string;
    operator: string;
    paramCount: number;
    isValid: boolean;
    errors: string[];
    record: Partial<AnalysisRecord>;
};

export const OfflineData: React.FC = () => {
    const [samples, setSamples] = useState<SampleDefinition[]>([]);
    const [parameters, setParameters] = useState<AnalysisParameter[]>([]);
    const [shifts, setShifts] = useState<Shift[]>([]);

    // Organization Hierarchy
    const [plants, setPlants] = useState<Plant[]>([]);
    const [units, setUnits] = useState<ProductionUnit[]>([]);
    const [subUnits, setSubUnits] = useState<SubUnit[]>([]);

    const [selectedPlantId, setSelectedPlantId] = useState<string>('');

    // Workflow State
    const [stage, setStage] = useState<'metadata' | 'preview' | 'uploading' | 'complete'>('metadata');
    const [previewData, setPreviewData] = useState<PreviewRecord[]>([]);

    const [isGenerating, setIsGenerating] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [uploadStats, setUploadStats] = useState<{ total: number, success: number, failed: number, errors: string[] } | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        loadMetadata();
    }, []);

    const loadMetadata = async () => {
        const [s, p, sh, pl, un, su] = await Promise.all([
            api.samples.getAll(),
            api.parameters.getAll(),
            api.org.getShifts(),
            api.plants.getAll(),
            api.units.getAll(),
            api.subUnits.getAll()
        ]);
        setSamples(s);
        setParameters(p);
        setShifts(sh || []);
        setPlants(pl || []);
        setUnits(un || []);
        setSubUnits(su || []);
    };

    // Helper to check if a sample belongs to the selected plant
    const isSampleInPlant = (sample: SampleDefinition, plantId: string) => {
        if (!plantId) return true; // "All Plants"
        const subUnit = subUnits.find(su => su.id === sample.sub_unit_id);
        if (!subUnit) return false;
        const unit = units.find(u => u.id === subUnit.unit_id);
        if (!unit) return false;
        return unit.plant_id === plantId;
    };

    const generateTemplate = async () => {
        if (!selectedPlantId) {
            alert("Silakan pilih Plant terlebih dahulu.");
            return;
        }

        setIsGenerating(true);
        try {
            const workbook = new ExcelJS.Workbook();
            workbook.creator = 'CemLab QC System';
            workbook.lastModifiedBy = 'CemLab QC System';
            workbook.created = new Date();
            workbook.modified = new Date();

            const selectedPlantName = plants.find(p => p.id === selectedPlantId)?.name || 'All';
            const targetSamples = samples.filter(s => isSampleInPlant(s, selectedPlantId));

            if (targetSamples.length === 0) {
                alert("Tidak ada sampel ditemukan untuk Plant ini.");
                setIsGenerating(false);
                return;
            }

            // Create a sheet for each sample type
            // Track used sheet names to ensure uniqueness
            const usedSheetNames = new Set<string>();

            for (const sample of targetSamples) {
                // Sanitize sheet name (remove invalid chars for Excel)
                let baseName = sample.name.replace(/[\\/?*[\]]/g, ' ').substring(0, 31).trim();
                let sheetName = baseName;
                let counter = 1;

                while (usedSheetNames.has(sheetName)) {
                    // Truncate to make room for counter if needed
                    const suffix = ` (${counter})`;
                    const maxBaseLen = 31 - suffix.length;
                    sheetName = baseName.substring(0, maxBaseLen) + suffix;
                    counter++;
                }

                usedSheetNames.add(sheetName);
                const sheet = workbook.addWorksheet(sheetName);

                // EMBED SAMPLE ID into Cell ZZ1 (Column 702) for robust matching
                // Z1 (Column 26) might be overwritten if many parameters exist. 
                // ZZ1 is safe provided < 700 params. 
                sheet.getCell('ZZ1').value = `ID:${sample.id}`;
                sheet.getColumn('ZZ').hidden = true;

                // Filter parameters for this sample
                const sampleParams = parameters
                    .filter(p => p.sample_definition_id === sample.id)
                    .sort((a, b) => a.order_index - b.order_index);

                // Define Columns
                const columns = [
                    { header: 'Tanggal (YYYY-MM-DD)', key: 'date', width: 15 },
                    { header: 'Jam (HH:mm)', key: 'time', width: 10 },
                    { header: 'Shift', key: 'shift', width: 10 },
                    { header: 'Operator', key: 'operator', width: 15 },
                    { header: 'Catatan', key: 'notes', width: 30 },
                    // Add parameters dynamically
                    ...sampleParams.map(p => ({
                        header: `${p.name} (${p.code})`,
                        key: p.code,
                        width: 12
                    }))
                ];

                sheet.columns = columns;

                // Add Help/Instruction Row
                const headerRow = sheet.getRow(1);
                headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                headerRow.fill = {
                    type: 'pattern',
                    pattern: 'solid',
                    fgColor: { argb: 'FF475569' } // Slate-600
                };

                // Add Example Row
                const exampleDate = new Date();
                const exampleTime = '10:00';

                const exampleValues = [];
                // Add first 5 fixed columns data
                exampleValues.push(exampleDate.toISOString().slice(0, 10)); // Date
                exampleValues.push(exampleTime); // Time
                exampleValues.push(getShiftForTime(new Date(`${exampleDate.toISOString().slice(0, 10)}T10:00:00`), shifts)?.name || 'Shift I'); // Shift
                exampleValues.push('OP1'); // Operator
                exampleValues.push('Contoh Data (Hapus Baris Ini)'); // Notes

                // Fill parameters with random realistic values or 0
                sampleParams.forEach(() => exampleValues.push(0.00));

                const exampleRow = sheet.addRow(exampleValues);
                exampleRow.font = { italic: true, color: { argb: 'FF94A3B8' } }; // Slate-400

                // Add some example data logic or just leave empty
                // Maybe add data validation for Date/Time?
            }

            // Add Instructions Sheet
            const infoSheet = workbook.addWorksheet('PETUNJUK PENGISIAN');
            infoSheet.columns = [{ header: 'PETUNJUK', key: 'info', width: 100 }];
            infoSheet.addRow({ info: '1. JANGAN MENGUBAH NAMA SHEET. Sistem membaca Hidden ID di kolom ZZ.' });
            infoSheet.addRow({ info: '2. Baris ke-2 adalah CONTOH. Anda bisa menghapusnya atau menimpa mulai dari baris ke-3.' });
            infoSheet.addRow({ info: '3. Format Tanggal: YYYY-MM-DD (Contoh: 2026-01-30)' });
            infoSheet.addRow({ info: '4. Format Jam: HH:mm (Contoh: 14:30). Bisa input banyak baris (misal 10:00, 11:00, dst).' });
            infoSheet.addRow({ info: '5. Kolom parameter diisi angka desimal. Gunakan titik (.) atau koma (,) sesuai setting Excel Anda.' });
            infoSheet.addRow({ info: '6. Kosongkan kolom jika tidak ada data analisa.' });

            const buffer = await workbook.xlsx.writeBuffer();
            const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
            saveAs(blob, `CemLab_Offline_${selectedPlantName.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`);

        } catch (error) {
            console.error('Failed to generate template', error);
            alert('Gagal membuat template excel: ' + (error as any).message);
        } finally {
            setIsGenerating(false);
        }
    };

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setStage('uploading'); // Actually "parsing" state
        setPreviewData([]);
        setUploadStats(null);

        try {
            const workbook = new ExcelJS.Workbook();
            const arrayBuffer = await file.arrayBuffer();
            await workbook.xlsx.load(arrayBuffer);

            const parsedRecords: PreviewRecord[] = [];

            // Iterate over all worksheets (except Instructions)
            workbook.eachSheet((sheet, sheetId) => {
                if (sheet.name === 'PETUNJUK PENGISIAN') return;

                // 1. Try to find Sample ID from hidden cell ZZ1 (New) OR Z1 (Legacy)
                let idCell = sheet.getCell('ZZ1').value?.toString();
                if ((!idCell || !idCell.startsWith('ID:')) && sheet.getCell('Z1').value) {
                    idCell = sheet.getCell('Z1').value?.toString(); // Fallback to Z1
                }

                let sampleDef: SampleDefinition | undefined;

                if (idCell && idCell.startsWith('ID:')) {
                    const extractedId = idCell.replace('ID:', '').trim();
                    sampleDef = samples.find(s => s.id === extractedId);
                }

                // 2. Fallback: match by name
                if (!sampleDef) {
                    sampleDef = samples.find(s => {
                        const generatedName = s.name.replace(/[\\/?*[\]]/g, ' ').substring(0, 31).trim();
                        return generatedName === sheet.name;
                    });
                }

                if (!sampleDef && sheet.name.includes('(') && sheet.name.includes(')')) {
                    const baseName = sheet.name.replace(/\s\(\d+\)$/, '').trim();
                    sampleDef = samples.find(s => {
                        const generatedName = s.name.replace(/[\\/?*[\]]/g, ' ').substring(0, 31).trim();
                        return generatedName === baseName;
                    });
                }

                if (!sampleDef) {
                    sampleDef = samples.find(s => s.name === sheet.name);
                }

                // If sample not found, skip sheet? Or add invalid record?
                // Let's skip entirely if we can't map it, but log a warning
                if (!sampleDef) {
                    console.warn(`Sheet '${sheet.name}' skipped: No sample match found.`);
                    return;
                }

                const sampleParams = parameters.filter(p => p.sample_definition_id === sampleDef!.id);

                // Map header row (Row 1)
                const headerRow = sheet.getRow(1);
                const colMap: Record<number, string> = {};

                headerRow.eachCell((cell, colNumber) => {
                    const val = cell.value?.toString().trim() || '';
                    if (val.startsWith('Tanggal')) colMap[colNumber] = 'date';
                    else if (val.startsWith('Jam')) colMap[colNumber] = 'time';
                    else if (val.startsWith('Shift')) colMap[colNumber] = 'shift';
                    else if (val.startsWith('Operator')) colMap[colNumber] = 'operator';
                    else if (val.startsWith('Catatan')) colMap[colNumber] = 'notes';
                    else {
                        const match = val.match(/\((.*?)\)$/);
                        if (match && match[1]) colMap[colNumber] = match[1];
                    }
                });

                // Iterate data rows
                sheet.eachRow((row, rowNumber) => {
                    if (rowNumber === 1) return; // Skip header
                    if (rowNumber === 2) return; // Skip Example Row

                    const rowData: Record<string, any> = {};
                    const values: Record<string, number | null> = {};
                    const productionValues: Record<string, number | null> = {};

                    let hasData = false;
                    let dateStr = '';
                    let timeStr = '';
                    let paramCount = 0;

                    row.eachCell((cell, colNumber) => {
                        const key = colMap[colNumber];
                        if (!key) return;

                        let cellValue = cell.value;
                        if (cellValue && typeof cellValue === 'object' && 'text' in cellValue) {
                            cellValue = cellValue.text; // Handle rich text
                        }

                        if (key === 'date') {
                            if (cellValue instanceof Date) {
                                dateStr = cellValue.toISOString().split('T')[0];
                            } else {
                                dateStr = String(cellValue);
                            }
                        } else if (key === 'time') {
                            if (typeof cellValue === 'number') {
                                const totalMinutes = Math.round(cellValue * 24 * 60);
                                const h = Math.floor(totalMinutes / 60);
                                const m = totalMinutes % 60;
                                timeStr = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
                            } else if (cellValue instanceof Date) {
                                // Use UTC methods because ExcelJS parses generic dates as UTC
                                // Avoids 1899 Local Mean Time (LMT) offset issues
                                const h = cellValue.getUTCHours();
                                const m = cellValue.getUTCMinutes();
                                timeStr = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
                            } else {
                                timeStr = String(cellValue);
                            }
                        } else if (key === 'shift') {
                            rowData['shift'] = String(cellValue);
                        } else if (key === 'operator') {
                            rowData['operator'] = String(cellValue);
                        } else if (key === 'notes') {
                            rowData['notes'] = String(cellValue);
                        } else {
                            // It's a parameter
                            const numVal = parseFloat(String(cellValue));
                            if (!isNaN(numVal)) {
                                hasData = true;
                                paramCount++;
                                const param = sampleParams.find(p => p.code === key);
                                if (param) {
                                    if (param.parameter_type === 'production_input' || param.parameter_type === 'production_calculated') {
                                        productionValues[key] = numVal;
                                    } else {
                                        values[key] = numVal;
                                    }
                                }
                            }
                        }
                    });

                    if (dateStr && timeStr && hasData) {
                        let isValid = true;
                        const errors: string[] = [];

                        const scheduledTimeStr = `${dateStr}T${timeStr}:00`;
                        let scheduledTime: Date;
                        try {
                            scheduledTime = new Date(scheduledTimeStr);
                            if (isNaN(scheduledTime.getTime())) throw new Error("Invalid Date");
                        } catch (e) {
                            errors.push("Invalid Date/Time Format");
                            isValid = false;
                        }

                        let shiftName = rowData['shift'];
                        if (!shiftName && isValid && shifts.length > 0) {
                            const sh = getShiftForTime(scheduledTime!, shifts);
                            if (sh) shiftName = sh.name;
                        }

                        const recordToInsert: Partial<AnalysisRecord> = {
                            sample_definition_id: sampleDef!.id,
                            scheduled_time: scheduledTime.toISOString(),
                            collected_time: new Date().toISOString(),
                            status: 'completed',
                            shift: shiftName,
                            operator: rowData['operator'] || 'Offline Import',
                            notes: (rowData['notes'] || '') + ' [Offline Import]',
                            values: values,
                            production_values: productionValues,
                            direction_values: {} // Empty as per plan
                        };

                        parsedRecords.push({
                            id: `${sheet.name}-${rowNumber}`,
                            sheetName: sheet.name,
                            rowNumber,
                            sampleName: sampleDef!.name,
                            sampleId: sampleDef!.id,
                            date: dateStr,
                            time: timeStr,
                            shift: shiftName || 'Auto',
                            operator: rowData['operator'] || '',
                            paramCount,
                            isValid: errors.length === 0,
                            errors,
                            record: recordToInsert
                        });
                    }
                });
            });

            setPreviewData(parsedRecords);
            setStage('preview');

        } catch (error: any) {
            console.error('File parsing error', error);
            alert(`Gagal membaca file Excel: ${error.message}`);
            setStage('metadata');
        } finally {
            // Do not clear file input yet, maybe they want to re-upload SAME file if they fix it? 
            // Actually better to clear it so onChange fires again if they select same file
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const confirmUpload = async () => {
        setStage('uploading');
        setUploadProgress(0);

        let successRecords = 0;
        let failedRecords = 0;
        const errors: string[] = [];
        const recordsToProcess = previewData.filter(r => r.isValid);

        // Process Records sequentially with duplicate checks
        const BATCH_SIZE = 10;
        for (let i = 0; i < recordsToProcess.length; i += BATCH_SIZE) {
            const batch = recordsToProcess.slice(i, i + BATCH_SIZE);

            await Promise.all(batch.map(async (item) => {
                try {
                    const { data: existing } = await supabase
                        .from('analysis_records')
                        .select('id')
                        .eq('sample_definition_id', item.record.sample_definition_id)
                        .eq('scheduled_time', item.record.scheduled_time) // Exact match
                        .limit(1)
                        .single();

                    if (existing) {
                        // Update existing
                        const { error: updateError } = await supabase
                            .from('analysis_records')
                            .update({
                                ...item.record,
                                // Keep original ID
                            })
                            .eq('id', existing.id);

                        if (updateError) throw updateError;
                    } else {
                        // Insert new
                        const { error: insertError } = await supabase
                            .from('analysis_records')
                            .insert(item.record);

                        if (insertError) throw insertError;
                    }

                    successRecords++;
                } catch (err: any) {
                    console.error('Row error:', err);
                    errors.push(`Sheet ${item.sheetName} Row ${item.rowNumber}: ${err.message}`);
                    failedRecords++;
                }
            }));

            setUploadProgress(Math.round(((i + batch.length) / recordsToProcess.length) * 100));
        }

        setUploadStats({
            total: recordsToProcess.length,
            success: successRecords,
            failed: failedRecords,
            errors: errors
        });

        setStage('complete');
    };

    const resetUpload = () => {
        setStage('metadata');
        setPreviewData([]);
        setUploadStats(null);
    };

    return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white transition-colors pb-20">
            {/* Header */}
            <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-white/10 sticky top-0 z-10 transition-colors">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="h-16 flex items-center justify-between">
                        <div className="flex items-center gap-4">
                            <button
                                onClick={() => window.location.hash = '#'}
                                className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400 transition-colors"
                                title="Back to Dashboard"
                            >
                                <ChevronLeft size={24} />
                            </button>
                            <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white shadow-sm">
                                    <Database size={18} />
                                </div>
                                <h1 className="text-xl font-bold text-slate-800 dark:text-white transition-colors">
                                    Offline Data Entry
                                </h1>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <main className="max-w-5xl mx-auto px-4 py-8 space-y-8">

                {/* Intro Card - Only show in metadata stage to reduce clutter */}
                {stage === 'metadata' && (
                    <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex gap-4">
                        <div className="flex-shrink-0 w-12 h-12 rounded-full bg-blue-50 flex items-center justify-center text-blue-600">
                            <Info size={24} />
                        </div>
                        <div>
                            <h2 className="text-lg font-bold text-slate-800 mb-1">Mode Darurat / Offline</h2>
                            <p className="text-slate-600 text-sm leading-relaxed">
                                Gunakan fitur ini jika aplikasi tidak dapat diakses karena gangguan jaringan.
                                (Plant dapat dipilih untuk membatasi sheet yang didownload).
                            </p>
                        </div>
                    </div>
                )}

                {/* Main Content Area */}
                {stage === 'metadata' ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Step 1: Download */}
                        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-white/10 p-6 flex flex-col h-full relative overflow-hidden transition-colors shadow-sm">
                            <div className="absolute top-0 right-0 p-4 opacity-5 dark:opacity-10 text-slate-400">
                                <FileSpreadsheet size={120} />
                            </div>
                            <div className="flex items-center gap-3 mb-4">
                                <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-bold text-slate-500 dark:text-slate-400 text-sm transition-colors">1</div>
                                <h3 className="font-bold text-slate-800 dark:text-white transition-colors">Download Template</h3>
                            </div>

                            <div className="mb-4">
                                <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">Pilih Plant</label>
                                <div className="relative">
                                    <Building2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                                    <select
                                        className="w-full pl-10 pr-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none appearance-none bg-white dark:bg-slate-800 text-slate-900 dark:text-white transition-colors"
                                        value={selectedPlantId}
                                        onChange={(e) => setSelectedPlantId(e.target.value)}
                                    >
                                        <option value="" disabled className="dark:bg-slate-900">-- Pilih Plant --</option>
                                        {plants.map(p => (
                                            <option key={p.id} value={p.id} className="dark:bg-slate-900">{p.name}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <p className="text-slate-500 dark:text-slate-400 text-sm mb-6 flex-1 transition-colors">
                                Unduh "Excel Template" khusus untuk Plant yang dipilih. Simpan file ini untuk persiapan jika internet mati.
                            </p>

                            <button
                                onClick={generateTemplate}
                                disabled={isGenerating || !selectedPlantId}
                                className="w-full py-3 rounded-xl bg-slate-800 text-white font-bold hover:bg-slate-700 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {isGenerating ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
                                {isGenerating ? 'Generating...' : 'Download Template (.xlsx)'}
                            </button>
                        </div>

                        {/* Step 2: Upload */}
                        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-white/10 p-6 flex flex-col h-full relative overflow-hidden transition-colors shadow-sm">
                            <div className="absolute top-0 right-0 p-4 opacity-5 dark:opacity-10 text-slate-400">
                                <Upload size={120} />
                            </div>
                            <div className="flex items-center gap-3 mb-4">
                                <div className="w-8 h-8 rounded-full bg-indigo-50 dark:bg-indigo-900/20 flex items-center justify-center font-bold text-indigo-600 dark:text-indigo-400 text-sm transition-colors">2</div>
                                <h3 className="font-bold text-slate-800 dark:text-white transition-colors">Upload Data Offline</h3>
                            </div>

                            <p className="text-slate-500 dark:text-slate-400 text-sm mb-6 flex-1 transition-colors">
                                Pilih file Excel yang telah diisi data. Sistem akan membaca Hidden ID (Kolom Z/ZZ) untuk mengenali sampel.
                            </p>

                            <input
                                type="file"
                                accept=".xlsx"
                                ref={fileInputRef}
                                className="hidden"
                                onChange={handleFileSelect}
                            />

                            <button
                                onClick={() => fileInputRef.current?.click()}
                                className="w-full py-3 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-500 transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-200/20 dark:shadow-indigo-900/40"
                            >
                                <Upload size={18} />
                                Select Excel File
                            </button>
                        </div>
                    </div>
                ) : (
                    // PREVIEW & UPLOADING STAGE
                    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-white/10 shadow-sm overflow-hidden transition-colors">
                        <div className="bg-slate-50 dark:bg-slate-800/50 px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between transition-colors">
                            <div className="flex items-center gap-3">
                                <Table className="text-slate-500 dark:text-slate-400" size={20} />
                                <h3 className="font-bold text-slate-800 dark:text-white transition-colors">
                                    {stage === 'preview' ? 'Verify Data Before Upload' : (stage === 'uploading' ? 'Uploading Data...' : 'Upload Complete')}
                                </h3>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase bg-slate-200 dark:bg-slate-700 px-2 py-1 rounded transition-colors">
                                    Records: {previewData.length}
                                </span>
                            </div>
                        </div>

                        {/* Preview Table */}
                        <div className="max-h-[60vh] overflow-y-auto">
                            <table className="w-full text-sm text-left">
                                <thead className="text-xs text-slate-500 dark:text-slate-400 uppercase bg-slate-50 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 font-bold sticky top-0 z-10 transition-colors">
                                    <tr>
                                        <th className="px-6 py-3">Status</th>
                                        <th className="px-6 py-3">Sheet / Sample</th>
                                        <th className="px-6 py-3">Date / Time</th>
                                        <th className="px-6 py-3">Shift (Auto/Manual)</th>
                                        <th className="px-6 py-3">Params</th>
                                        <th className="px-6 py-3">Operator</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {previewData.length === 0 ? (
                                        <tr>
                                            <td colSpan={6} className="px-6 py-8 text-center text-slate-500 dark:text-slate-400 italic">No valid data found in file.</td>
                                        </tr>
                                    ) : (
                                        previewData.map((row) => (
                                            <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                                                <td className="px-6 py-3">
                                                    {row.isValid ? (
                                                        <span className="inline-flex items-center text-emerald-600 dark:text-emerald-400 text-xs font-bold bg-emerald-50 dark:bg-emerald-900/30 px-2 py-1 rounded-full gap-1 transition-colors">
                                                            <Check size={12} /> Ready
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center text-red-600 dark:text-red-400 text-xs font-bold bg-red-50 dark:bg-red-900/30 px-2 py-1 rounded-full gap-1 transition-colors">
                                                            <X size={12} /> Error
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-6 py-3 font-medium text-slate-700 dark:text-slate-300">
                                                    {row.sampleName}
                                                    <div className="text-xs text-slate-400 dark:text-slate-500 font-normal">{row.sheetName} (Row {row.rowNumber})</div>
                                                </td>
                                                <td className="px-6 py-3">
                                                    <div className="font-mono text-slate-600 dark:text-slate-400">{row.date}</div>
                                                    <div className="text-xs text-slate-400 dark:text-slate-500">{row.time}</div>
                                                </td>
                                                <td className="px-6 py-3 text-slate-600 dark:text-slate-400">{row.shift}</td>
                                                <td className="px-6 py-3">
                                                    <span className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2 py-0.5 rounded text-xs font-bold transition-colors">
                                                        {row.paramCount} values
                                                    </span>
                                                </td>
                                                <td className="px-6 py-3 text-slate-600 dark:text-slate-400">{row.operator}</td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {/* Actions Footer */}
                        <div className="p-6 border-t border-slate-100 dark:border-white/10 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between transition-colors">
                            {stage === 'complete' ? (
                                <div className="w-full">
                                    {/* Completion Stats */}
                                    {uploadStats && (
                                        <div className={`rounded-xl border p-4 mb-4 transition-colors ${uploadStats.errors.length > 0 ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-500/30' : 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-500/30'}`}>
                                            <div className="flex items-start gap-4">
                                                {uploadStats.errors.length > 0 ? <AlertCircle className="text-amber-600 dark:text-amber-400 shrink-0" /> : <CheckCircle2 className="text-emerald-600 dark:text-emerald-400 shrink-0" />}
                                                <div className="flex-1">
                                                    <h4 className={`font-bold text-base mb-1 transition-colors ${uploadStats.errors.length > 0 ? 'text-amber-800 dark:text-amber-200' : 'text-emerald-800 dark:text-emerald-200'}`}>
                                                        {uploadStats.errors.length === 0 ? 'Upload Berhasil Sempurna!' : 'Upload Selesai dengan Catatan'}
                                                    </h4>
                                                    <div className="flex gap-4 my-2 text-sm font-medium">
                                                        <span className="text-emerald-600 dark:text-emerald-400">Sukses: {uploadStats.success}</span>
                                                        <span className="text-red-600 dark:text-red-400">Gagal: {uploadStats.failed}</span>
                                                    </div>
                                                    {uploadStats.errors.length > 0 && (
                                                        <div className="bg-white/50 dark:bg-black/20 rounded p-2 max-h-32 overflow-y-auto text-xs font-mono text-slate-600 dark:text-slate-400 border border-black/5 dark:border-white/5 transition-colors">
                                                            <ul className="list-disc list-inside">
                                                                {uploadStats.errors.map((e, i) => <li key={i}>{e}</li>)}
                                                            </ul>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                    <button
                                        onClick={resetUpload}
                                        className="w-full py-3 bg-slate-800 dark:bg-slate-700 text-white rounded-xl font-bold hover:bg-slate-700 dark:hover:bg-slate-600 transition shadow-lg"
                                    >
                                        Upload File Lain
                                    </button>
                                </div>
                            ) : (
                                <>
                                    <button
                                        onClick={resetUpload}
                                        disabled={stage === 'uploading'}
                                        className="px-6 py-3 text-slate-600 dark:text-slate-400 font-bold hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition disabled:opacity-50"
                                    >
                                        Batal / Ganti File
                                    </button>

                                    <button
                                        onClick={confirmUpload}
                                        disabled={stage === 'uploading' || previewData.filter(r => r.isValid).length === 0}
                                        className="px-8 py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-500 transition shadow-lg shadow-indigo-200/20 dark:shadow-indigo-900/40 flex items-center gap-2 disabled:opacity-50"
                                    >
                                        {stage === 'uploading' ? (
                                            <>
                                                <Loader2 size={18} className="animate-spin" />
                                                Processing {uploadProgress}%
                                            </>
                                        ) : (
                                            <>
                                                <CheckCircle2 size={18} />
                                                Confirm & Upload ({previewData.filter(r => r.isValid).length})
                                            </>
                                        )}
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                )}

            </main>
        </div>
    );
};
