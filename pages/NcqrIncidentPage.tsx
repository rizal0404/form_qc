import React, { useState, useEffect } from 'react';
import { AlertTriangle, Plus, FileSpreadsheet, Eye, PlusCircle, MinusCircle, RefreshCw } from 'lucide-react';
import { ncqrService } from '../services/api/ncqr';
import { NcqrIncident, NcqrFilter } from '../types/ncqr';
import { NcqrFilterBar } from '../components/ncqr/NcqrFilterBar';
import { NcqrStatusBadge } from '../components/ncqr/NcqrStatusBadge';
import { NcqrIncidentDetailModal } from '../components/ncqr/NcqrIncidentDetailModal';
import { useAuthStore } from '../stores/authStore';

export const NcqrIncidentPage: React.FC = () => {
    const { userProfile } = useAuthStore();
    const [incidents, setIncidents] = useState<NcqrIncident[]>([]);
    const [loading, setLoading] = useState(true);
    const [filters, setFilters] = useState<NcqrFilter>({
        status: ['in_progress', 'resolved', 'closed'],
        periode: 'hourly'
    });

    // Expandable rows state
    const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

    // Modal state
    const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
    const [showDetailModal, setShowDetailModal] = useState(false);

    useEffect(() => {
        loadIncidents();
    }, [filters]);

    const loadIncidents = async () => {
        setLoading(true);
        try {
            const data = await ncqrService.getIncidents(filters);
            setIncidents(data);
        } catch (err) {
            console.error('Error loading NCQR incidents:', err);
        } finally {
            setLoading(false);
        }
    };

    const toggleRow = (id: string) => {
        setExpandedRows(prev => ({
            ...prev,
            [id]: !prev[id]
        }));
    };

    const handleViewDetail = (id: string) => {
        setSelectedIncidentId(id);
        setShowDetailModal(true);
    };

    const handleExport = (id: string) => {
        alert(`Mengekspor laporan NCQR ${id} ke format PDF/Excel...`);
        // Future exportService integration
    };

    const formatDateString = (isoString?: string) => {
        if (!isoString) return '-';
        return new Date(isoString).toLocaleString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    // Parse details list into multi-line lists
    const renderIncidentDetailsCell = (details?: any[]) => {
        if (!details || details.length === 0) return <span className="text-slate-400 font-bold">-</span>;
        
        return (
            <div className="flex flex-col gap-1 text-slate-700 dark:text-slate-350 py-1">
                {details.map((d: any, index: number) => (
                    <div key={index} className="whitespace-nowrap font-bold">
                        {d.component_code} : {d.actual_value !== null ? Number(d.actual_value).toFixed(2) : '-'}
                    </div>
                ))}
            </div>
        );
    };

    const renderIncidentDatesCell = (details?: any[]) => {
        if (!details || details.length === 0) return <span className="text-slate-400 font-bold">-</span>;

        return (
            <div className="flex flex-col gap-1 text-slate-400 font-semibold py-1">
                {details.map((d: any, index: number) => (
                    <div key={index} className="whitespace-nowrap">
                        {formatDateString(d.scheduled_time)}
                    </div>
                ))}
            </div>
        );
    };

    return (
        <div className="flex-1 h-full min-h-0 overflow-y-auto bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 transition-colors">
            
            {/* Header Area */}
            <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30 shadow-sm">
                <div className="max-w-7xl mx-auto px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-12 h-12 bg-red-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-red-500/20">
                            <AlertTriangle size={24} />
                        </div>
                        <div>
                            <h1 className="text-2xl font-black tracking-tight">NCQR Incident</h1>
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Reporting / NCQR Incident Report</p>
                        </div>
                    </div>

                    <button
                        onClick={loadIncidents}
                        className="self-end sm:self-center px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-750 border border-slate-200 dark:border-slate-700 text-xs font-bold rounded-xl flex items-center gap-2 transition-all"
                    >
                        <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
                        Reload
                    </button>
                </div>
            </div>

            {/* Main Content Area */}
            <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">
                
                {/* Custom premium Filter Bar */}
                <NcqrFilterBar 
                    onFilterChange={(newFilters) => setFilters(prev => ({ ...prev, ...newFilters }))}
                    onReset={() => setFilters({
                        status: ['in_progress', 'resolved', 'closed'],
                        periode: 'hourly'
                    })}
                />

                {/* Incidents Table Card */}
                <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden p-6">
                    <div className="flex justify-between items-center mb-6">
                        <div>
                            <h2 className="text-lg font-black text-slate-800 dark:text-white tracking-tight">Laporan Insiden Kualitas</h2>
                            <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mt-0.5">Daftar parameter out-of-spec terdeteksi sistem</p>
                        </div>
                    </div>

                    {loading ? (
                        <div className="flex flex-col items-center justify-center py-20 gap-3">
                            <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                            <div className="text-slate-400 text-xs font-bold uppercase tracking-widest">Memuat insiden...</div>
                        </div>
                    ) : (
                        <div className="overflow-x-auto rounded-3xl border border-slate-200 dark:border-slate-800">
                            <table className="w-full text-left text-xs border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-400 border-b border-slate-200 dark:border-slate-800 font-black uppercase tracking-wider">
                                        <th className="px-4 py-3.5 w-10">ID</th>
                                        <th className="px-4 py-3.5">No.</th>
                                        <th className="px-4 py-3.5">Company</th>
                                        <th className="px-4 py-3.5">Plant</th>
                                        <th className="px-4 py-3.5">Area</th>
                                        <th className="px-4 py-3.5">PRODUCT</th>
                                        <th className="px-4 py-3.5">Date Incident</th>
                                        <th className="px-4 py-3.5">Incident Detail</th>
                                        <th className="px-4 py-3.5">Analisa</th>
                                        <th className="px-4 py-3.5">Tindakan</th>
                                        <th className="px-4 py-3.5">Pencegahan</th>
                                        <th className="px-4 py-3.5">Verifikasi</th>
                                        <th className="px-4 py-3.5">Type</th>
                                        <th className="px-4 py-3.5">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-150 dark:divide-slate-800/80 font-medium">
                                    {incidents.map((row, index) => {
                                        const isExpanded = !!expandedRows[row.id];
                                        const incIdNumber = 110080 + index; // Mock ID matching format
                                        
                                        return (
                                            <React.Fragment key={row.id}>
                                                
                                                {/* Main Table Row */}
                                                <tr className={`hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-colors ${isExpanded ? 'bg-blue-50/10 dark:bg-blue-900/5' : ''}`}>
                                                    <td className="px-4 py-3">
                                                        <button 
                                                            onClick={() => toggleRow(row.id)}
                                                            className="flex items-center gap-1.5 focus:outline-none"
                                                        >
                                                            {isExpanded ? (
                                                                <MinusCircle className="text-red-500" size={16} />
                                                            ) : (
                                                                <PlusCircle className="text-blue-600" size={16} />
                                                            )}
                                                            <span className="font-bold">{incIdNumber}</span>
                                                        </button>
                                                    </td>
                                                    <td className="px-4 py-3 font-bold text-slate-700 dark:text-slate-200">{row.incident_number}</td>
                                                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 font-semibold">SEMEN TONASA</td>
                                                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 font-semibold">{row.plant_name || 'TONASA II/III'}</td>
                                                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 font-semibold">{row.unit_name}</td>
                                                    <td className="px-4 py-3 text-indigo-600 font-bold">{row.product_name}</td>
                                                    <td className="px-4 py-3">{renderIncidentDatesCell(row.details)}</td>
                                                    <td className="px-4 py-3">{renderIncidentDetailsCell(row.details)}</td>
                                                    <td className="px-4 py-3 text-slate-400 truncate max-w-[100px]">{row.analisa || '-'}</td>
                                                    <td className="px-4 py-3 text-slate-400 truncate max-w-[100px]">{row.tindakan || '-'}</td>
                                                    <td className="px-4 py-3 text-slate-400 truncate max-w-[100px]">{row.pencegahan || '-'}</td>
                                                    <td className="px-4 py-3 text-slate-400 truncate max-w-[100px]">{row.verifikasi || '-'}</td>
                                                    <td className="px-4 py-3">
                                                        <NcqrStatusBadge type={row.ncqr_type} />
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <NcqrStatusBadge status={row.status} />
                                                    </td>
                                                </tr>

                                                {/* Expanded Panel Row */}
                                                {isExpanded && (
                                                    <tr className="bg-slate-50/40 dark:bg-slate-850/40">
                                                        <td colSpan={14} className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
                                                            <div className="flex items-center gap-3 animate-fade-in">
                                                                <button
                                                                    onClick={() => handleViewDetail(row.id)}
                                                                    className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs rounded-xl shadow-md shadow-amber-500/10 flex items-center gap-1.5 transition-all outline-none"
                                                                >
                                                                    <Eye size={14} />
                                                                    View Incident Detail
                                                                </button>
                                                                <button
                                                                    onClick={() => handleExport(row.id)}
                                                                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-md shadow-blue-500/10 flex items-center gap-1.5 transition-all outline-none"
                                                                >
                                                                    <FileSpreadsheet size={14} />
                                                                    Export
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                )}

                                            </React.Fragment>
                                        );
                                    })}
                                    {incidents.length === 0 && (
                                        <tr>
                                            <td colSpan={14} className="px-4 py-16 text-center text-slate-400 italic">Tidak ada laporan insiden NCQR yang cocok dengan filter aktif.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

            </div>

            {/* Incident Details Modal */}
            <NcqrIncidentDetailModal 
                open={showDetailModal}
                onClose={() => setShowDetailModal(false)}
                incidentId={selectedIncidentId}
                onSuccess={loadIncidents}
            />

        </div>
    );
};
