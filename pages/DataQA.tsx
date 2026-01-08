import React, { useState, useRef } from 'react';
import ExcelJS from 'exceljs';
import { Upload, FileSpreadsheet, CheckCircle, AlertCircle, Loader2, ArrowLeft, Database, Trash2 } from 'lucide-react';
import { supabase } from '../services/supabaseClient';
import { SUPABASE_URL } from '../constants';
import { UserProfile } from '../types';

interface DataQAProps {
    userProfile?: UserProfile | null;
}

interface XlsxRow {
    Date: string;
    day: string | number;
    Unit: string;
    "Parameter Uji": string;
    Value: string | number | null;
}

interface NormalizedRow {
    date: string;
    day: number | null;
    unit: string;
    parameter_uji: string;
    value: number | null;
}

interface UploadStats {
    total: number;
    valid: number;
    invalid: number;
    uploaded: number;
    errors: string[];
}

function formatDate(dateValue: any): string {
    if (!dateValue) return "";

    // If it's already a Date object (from ExcelJS)
    if (dateValue instanceof Date) {
        const year = dateValue.getFullYear();
        const month = String(dateValue.getMonth() + 1).padStart(2, '0');
        const day = String(dateValue.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    // If it's an Excel serial date number
    if (typeof dateValue === 'number') {
        // Excel serial date: days since 1899-12-30
        const excelEpoch = new Date(1899, 11, 30);
        const date = new Date(excelEpoch.getTime() + dateValue * 86400000);
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    // If it's already a string, try to parse it
    const str = String(dateValue);
    // Check if already in YYYY-MM-DD format
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        return str;
    }

    // Try to parse other date formats
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
        const year = parsed.getFullYear();
        const month = String(parsed.getMonth() + 1).padStart(2, '0');
        const day = String(parsed.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    return str.slice(0, 10);
}

function normalize(r: XlsxRow): NormalizedRow {
    return {
        date: formatDate(r.Date),
        day: r.day === "" || r.day == null ? null : Number(r.day),
        unit: (r.Unit ?? "").toString().trim(),
        parameter_uji: (r["Parameter Uji"] ?? "").toString().trim(),
        value: r.Value === "" || r.Value == null ? null : Number(r.Value),
    };
}

function isValidRow(r: NormalizedRow): boolean {
    return !!r.date && !!r.unit && !!r.parameter_uji && /^\d{4}-\d{2}-\d{2}$/.test(r.date);
}

export const DataQA: React.FC<DataQAProps> = ({ userProfile }) => {
    const [file, setFile] = useState<File | null>(null);
    const [parsedData, setParsedData] = useState<NormalizedRow[]>([]);
    const [stats, setStats] = useState<UploadStats | null>(null);
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [uploadComplete, setUploadComplete] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const selectedFile = e.target.files?.[0];
        if (!selectedFile) return;

        setFile(selectedFile);
        setUploadComplete(false);
        setStats(null);

        try {
            const arrayBuffer = await selectedFile.arrayBuffer();
            const workbook = new ExcelJS.Workbook();
            await workbook.xlsx.load(arrayBuffer);

            const worksheet = workbook.worksheets[0];
            if (!worksheet) {
                throw new Error('No worksheet found in the file');
            }

            // Get header row
            const headerRow = worksheet.getRow(1);
            const headers: string[] = [];
            headerRow.eachCell((cell, colNumber) => {
                headers[colNumber - 1] = cell.value?.toString() ?? '';
            });

            // Parse data rows
            const rows: XlsxRow[] = [];
            worksheet.eachRow((row, rowNumber) => {
                if (rowNumber === 1) return; // Skip header

                const rowData: Record<string, any> = {};
                row.eachCell((cell, colNumber) => {
                    const header = headers[colNumber - 1];
                    if (header) {
                        rowData[header] = cell.value;
                    }
                });

                // Only add if row has data
                if (Object.keys(rowData).length > 0) {
                    rows.push(rowData as XlsxRow);
                }
            });

            const normalized = rows.map(normalize);
            const valid = normalized.filter(isValidRow);
            const invalid = normalized.filter(r => !isValidRow(r));

            setParsedData(normalized);
            setStats({
                total: normalized.length,
                valid: valid.length,
                invalid: invalid.length,
                uploaded: 0,
                errors: [],
            });
        } catch (error: any) {
            console.error('XLSX parse error:', error);
            setStats({
                total: 0,
                valid: 0,
                invalid: 0,
                uploaded: 0,
                errors: [`Parse error: ${error.message}`],
            });
        }
    };

    const handleUpload = async () => {
        if (!stats || stats.valid === 0) return;

        setUploading(true);
        setUploadProgress(0);

        const validRows = parsedData.filter(isValidRow);
        const chunkSize = 1000;
        let uploaded = 0;
        const errors: string[] = [];

        try {
            const session = await supabase.auth.getSession();
            const accessToken = session.data.session?.access_token;

            if (!accessToken) {
                throw new Error('Not authenticated');
            }

            for (let i = 0; i < validRows.length; i += chunkSize) {
                const chunk = validRows.slice(i, i + chunkSize);

                const res = await fetch(`${SUPABASE_URL}/functions/v1/import-labhar`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${accessToken}`,
                    },
                    body: JSON.stringify({ rows: chunk }),
                });

                const result = await res.json();

                if (!res.ok || !result.ok) {
                    errors.push(`Chunk ${Math.floor(i / chunkSize) + 1}: ${result.error || result.message || 'Unknown error'}`);
                } else {
                    uploaded += result.inserted_or_updated || chunk.length;
                }

                setUploadProgress(Math.round(((i + chunk.length) / validRows.length) * 100));
            }

            setStats(prev => prev ? { ...prev, uploaded, errors } : null);
            setUploadComplete(true);
        } catch (err: any) {
            console.error('Upload error:', err);
            setStats(prev => prev ? {
                ...prev,
                errors: [...(prev.errors || []), err.message || 'Upload failed']
            } : null);
        } finally {
            setUploading(false);
            setUploadProgress(100);
        }
    };

    const handleClear = () => {
        setFile(null);
        setParsedData([]);
        setStats(null);
        setUploadComplete(false);
        setUploadProgress(0);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const previewRows = parsedData.slice(0, 20);

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white">
            {/* Header */}
            <header className="bg-slate-800/50 border-b border-white/10 backdrop-blur-sm sticky top-0 z-10">
                <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => window.location.hash = ''}
                            className="p-2 hover:bg-white/10 rounded-lg transition-colors"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center shadow-lg">
                                <Database size={22} />
                            </div>
                            <div>
                                <h1 className="text-xl font-bold">Data QA</h1>
                                <p className="text-xs text-slate-400">Import Lab Results from XLSX</p>
                            </div>
                        </div>
                    </div>
                    {userProfile && (
                        <div className="text-right">
                            <p className="text-xs text-slate-400">Logged in as</p>
                            <p className="text-sm font-medium text-emerald-400">{userProfile.role.toUpperCase()}</p>
                        </div>
                    )}
                </div>
            </header>

            <main className="max-w-7xl mx-auto px-6 py-8">
                {/* Upload Section */}
                <div className="bg-slate-800/50 rounded-2xl border border-white/10 p-6 mb-6">
                    <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                        <FileSpreadsheet size={20} className="text-blue-400" />
                        Upload XLSX File
                    </h2>

                    <div className="flex items-center gap-4">
                        <label className="flex-1 cursor-pointer">
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".xlsx"
                                onChange={handleFileSelect}
                                className="hidden"
                            />
                            <div className="border-2 border-dashed border-slate-600 hover:border-blue-500 rounded-xl p-8 text-center transition-colors">
                                <Upload size={40} className="mx-auto mb-3 text-slate-400" />
                                <p className="text-slate-300 font-medium">
                                    {file ? file.name : 'Click to select XLSX file'}
                                </p>
                                <p className="text-xs text-slate-500 mt-1">
                                    Expected columns: Date, day, Unit, Parameter Uji, Value
                                </p>
                            </div>
                        </label>

                        {file && (
                            <button
                                onClick={handleClear}
                                className="p-3 bg-red-600/20 hover:bg-red-600/30 text-red-400 rounded-xl transition-colors"
                                title="Clear"
                            >
                                <Trash2 size={20} />
                            </button>
                        )}
                    </div>

                    {/* Upload Button */}
                    {stats && stats.valid > 0 && !uploadComplete && (
                        <div className="mt-6 flex justify-center animate-in fade-in slide-in-from-top-4 duration-300">
                            <button
                                onClick={handleUpload}
                                disabled={uploading}
                                className={`w-full py-3 rounded-xl font-bold text-white transition-all flex items-center justify-center gap-2
                                    ${uploading
                                        ? 'bg-slate-600 cursor-not-allowed'
                                        : 'bg-gradient-to-r from-emerald-600 to-blue-600 hover:from-emerald-500 hover:to-blue-500 shadow-lg hover:shadow-emerald-500/30'
                                    }`}
                            >
                                {uploading ? (
                                    <>
                                        <Loader2 size={20} className="animate-spin" />
                                        Uploading {uploadProgress}%...
                                    </>
                                ) : (
                                    <>
                                        <Upload size={20} />
                                        Upload {stats.valid} Valid Rows
                                    </>
                                )}
                            </button>
                        </div>
                    )}
                </div>

                {/* Stats Section */}
                {stats && (
                    <div className="grid grid-cols-4 gap-4 mb-6">
                        <div className="bg-slate-800/50 rounded-xl border border-white/10 p-4 text-center">
                            <p className="text-2xl font-bold text-white">{stats.total}</p>
                            <p className="text-xs text-slate-400">Total Rows</p>
                        </div>
                        <div className="bg-emerald-900/30 rounded-xl border border-emerald-500/30 p-4 text-center">
                            <p className="text-2xl font-bold text-emerald-400">{stats.valid}</p>
                            <p className="text-xs text-slate-400">Valid Rows</p>
                        </div>
                        <div className="bg-amber-900/30 rounded-xl border border-amber-500/30 p-4 text-center">
                            <p className="text-2xl font-bold text-amber-400">{stats.invalid}</p>
                            <p className="text-xs text-slate-400">Invalid Rows</p>
                        </div>
                        <div className="bg-blue-900/30 rounded-xl border border-blue-500/30 p-4 text-center">
                            <p className="text-2xl font-bold text-blue-400">{stats.uploaded}</p>
                            <p className="text-xs text-slate-400">Uploaded</p>
                        </div>
                    </div>
                )}

                {/* Progress Bar */}
                {uploading && (
                    <div className="bg-slate-800/50 rounded-xl border border-white/10 p-4 mb-6">
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-sm text-slate-300 flex items-center gap-2">
                                <Loader2 size={16} className="animate-spin" />
                                Uploading...
                            </span>
                            <span className="text-sm font-medium text-blue-400">{uploadProgress}%</span>
                        </div>
                        <div className="w-full bg-slate-700 rounded-full h-2">
                            <div
                                className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                                style={{ width: `${uploadProgress}%` }}
                            />
                        </div>
                    </div>
                )}

                {/* Upload Complete */}
                {uploadComplete && stats && (
                    <div className={`rounded-xl border p-4 mb-6 flex items-center gap-3 ${stats.errors.length > 0
                        ? 'bg-amber-900/30 border-amber-500/30'
                        : 'bg-emerald-900/30 border-emerald-500/30'
                        }`}>
                        {stats.errors.length > 0 ? (
                            <AlertCircle size={24} className="text-amber-400" />
                        ) : (
                            <CheckCircle size={24} className="text-emerald-400" />
                        )}
                        <div>
                            <p className="font-medium">
                                {stats.errors.length > 0
                                    ? `Upload completed with ${stats.errors.length} error(s)`
                                    : `Successfully uploaded ${stats.uploaded} rows`
                                }
                            </p>
                            {stats.errors.length > 0 && (
                                <ul className="text-sm text-slate-300 mt-1 list-disc list-inside">
                                    {stats.errors.map((err, i) => (
                                        <li key={i}>{err}</li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>
                )}

                {/* Preview Table */}
                {previewRows.length > 0 && (
                    <div className="bg-slate-800/50 rounded-2xl border border-white/10 p-6 mb-6">
                        <h2 className="text-lg font-semibold mb-4">
                            Preview (First 20 Rows)
                        </h2>
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="border-b border-white/10">
                                        <th className="text-left py-2 px-3 text-slate-400 font-medium">#</th>
                                        <th className="text-left py-2 px-3 text-slate-400 font-medium">Date</th>
                                        <th className="text-left py-2 px-3 text-slate-400 font-medium">Day</th>
                                        <th className="text-left py-2 px-3 text-slate-400 font-medium">Unit</th>
                                        <th className="text-left py-2 px-3 text-slate-400 font-medium">Parameter Uji</th>
                                        <th className="text-left py-2 px-3 text-slate-400 font-medium">Value</th>
                                        <th className="text-left py-2 px-3 text-slate-400 font-medium">Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {previewRows.map((row, idx) => {
                                        const valid = isValidRow(row);
                                        return (
                                            <tr key={idx} className={`border-b border-white/5 ${!valid ? 'bg-red-900/10' : ''}`}>
                                                <td className="py-2 px-3 text-slate-500">{idx + 1}</td>
                                                <td className="py-2 px-3 font-mono">{row.date || '-'}</td>
                                                <td className="py-2 px-3">{row.day ?? '-'}</td>
                                                <td className="py-2 px-3">{row.unit || '-'}</td>
                                                <td className="py-2 px-3">{row.parameter_uji || '-'}</td>
                                                <td className="py-2 px-3 font-mono">{row.value ?? '-'}</td>
                                                <td className="py-2 px-3">
                                                    {valid ? (
                                                        <span className="text-emerald-400 text-xs">✓ Valid</span>
                                                    ) : (
                                                        <span className="text-red-400 text-xs">✗ Invalid</span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                        {parsedData.length > 20 && (
                            <p className="text-center text-sm text-slate-500 mt-4">
                                + {parsedData.length - 20} more rows
                            </p>
                        )}
                    </div>
                )}


            </main>
        </div>
    );
};
