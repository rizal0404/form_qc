import React, { useState, useEffect, useMemo } from 'react';
import { Search, Edit2, Trash2, X, Save, ChevronLeft, ChevronRight, Loader2, RefreshCw, Calendar, Clock, Database, Filter } from 'lucide-react';
import { api } from '../../services/apiProvider';
import { SampleSearchFilters, SearchResult, ComparisonOperator, ParameterCondition } from '../../services/api/sampleBrowser';
import { AnalysisRecord } from '../../types';
import { useToast } from '../Toast';
import { useQueryMetadata } from '../../hooks';
import { useAuthStore } from '../../stores/authStore';
import { usePermissions } from '../../services/permissions';

// No props — all data is self-fetched via hooks.
export const SampleBrowserView: React.FC = () => {
    const { showToast } = useToast();
    const userProfile = useAuthStore((s) => s.userProfile);
    const permissions = usePermissions(userProfile);
    const { plants: allPlants, units, subUnits, samples, parameters, shifts } = useQueryMetadata();

    const plants = useMemo(() => {
        return allPlants.filter(p => permissions.canAccessScope('plants', p.id));
    }, [allPlants, permissions]);

    // Filter state
    const [startDate, setStartDate] = useState<string>(() => {
        const d = new Date();
        d.setDate(d.getDate() - 7);
        return d.toISOString().split('T')[0];
    });
    const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
    const [selectedShift, setSelectedShift] = useState<string>('');
    const [selectedHour, setSelectedHour] = useState<string>('');
    const [selectedPlantId, setSelectedPlantId] = useState<string>('');
    const [selectedUnitId, setSelectedUnitId] = useState<string>('');
    const [selectedSubUnitId, setSelectedSubUnitId] = useState<string>('');
    const [selectedSampleId, setSelectedSampleId] = useState<string>('');
    const [sampleNameSearch, setSampleNameSearch] = useState<string>('');

    // Parameter condition filter state
    const [filterParamCode, setFilterParamCode] = useState<string>('');
    const [filterOperator, setFilterOperator] = useState<ComparisonOperator>('>');
    const [filterValue, setFilterValue] = useState<string>('');
    const [useParamFilter, setUseParamFilter] = useState<boolean>(false);

    // Data state
    const [searchResult, setSearchResult] = useState<SearchResult>({ data: [], count: 0 });
    const [loading, setLoading] = useState(false);
    const [page, setPage] = useState(0);
    const pageSize = 20;

    // Edit state
    const [editingRecord, setEditingRecord] = useState<AnalysisRecord | null>(null);
    const [editValues, setEditValues] = useState<Record<string, number | null>>({});
    const [editProductionValues, setEditProductionValues] = useState<Record<string, number | null>>({});
    const [editNotes, setEditNotes] = useState<string>('');
    const [saving, setSaving] = useState(false);

    // Delete state
    const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
    const [deleting, setDeleting] = useState(false);

    // Cascading filter options
    const filteredUnits = useMemo(() => {
        if (!selectedPlantId) return units;
        return units.filter(u => u.plant_id === selectedPlantId);
    }, [units, selectedPlantId]);

    const filteredSubUnits = useMemo(() => {
        if (!selectedUnitId) return subUnits.filter(su => filteredUnits.some(u => u.id === su.unit_id));
        return subUnits.filter(su => su.unit_id === selectedUnitId);
    }, [subUnits, filteredUnits, selectedUnitId]);

    const filteredSamples = useMemo(() => {
        if (!selectedSubUnitId) return samples.filter(s => filteredSubUnits.some(su => su.id === s.sub_unit_id));
        return samples.filter(s => s.sub_unit_id === selectedSubUnitId);
    }, [samples, filteredSubUnits, selectedSubUnitId]);

    // Get unique parameter codes for filter dropdown
    const uniqueParameterCodes = useMemo(() => {
        const codes = new Set<string>();
        parameters.forEach(p => {
            if (p.code) codes.add(p.code);
        });
        return Array.from(codes).sort();
    }, [parameters]);

    // Reset cascading selections when parent changes
    useEffect(() => {
        setSelectedUnitId('');
        setSelectedSubUnitId('');
        setSelectedSampleId('');
    }, [selectedPlantId]);

    useEffect(() => {
        setSelectedSubUnitId('');
        setSelectedSampleId('');
    }, [selectedUnitId]);

    useEffect(() => {
        setSelectedSampleId('');
    }, [selectedSubUnitId]);

    const handleSearch = async () => {
        setLoading(true);
        setPage(0);
        try {
            // Build parameter condition if filter is enabled
            let parameterCondition: ParameterCondition | undefined;
            if (useParamFilter && filterParamCode && filterValue) {
                parameterCondition = {
                    parameterCode: filterParamCode,
                    operator: filterOperator,
                    value: parseFloat(filterValue)
                };
            }

            const filters: SampleSearchFilters = {
                startDate: startDate ? new Date(startDate) : undefined,
                endDate: endDate ? new Date(endDate) : undefined,
                shift: selectedShift || undefined,
                hour: selectedHour ? parseInt(selectedHour) : undefined,
                plantId: selectedPlantId || undefined,
                unitId: selectedUnitId || undefined,
                subUnitId: selectedSubUnitId || undefined,
                sampleDefinitionId: selectedSampleId || undefined,
                sampleName: sampleNameSearch || undefined,
                parameterCondition,
                limit: pageSize,
                offset: 0
            };
            const result = await api.sampleBrowser.searchRecords(filters);
            setSearchResult(result);
        } catch (error) {
            console.error('Search error:', error);
            showToast('error', 'Gagal mencari data: ' + (error as Error).message);
        } finally {
            setLoading(false);
        }
    };

    const handlePageChange = async (newPage: number) => {
        setLoading(true);
        try {
            // Build parameter condition if filter is enabled
            let parameterCondition: ParameterCondition | undefined;
            if (useParamFilter && filterParamCode && filterValue) {
                parameterCondition = {
                    parameterCode: filterParamCode,
                    operator: filterOperator,
                    value: parseFloat(filterValue)
                };
            }

            const filters: SampleSearchFilters = {
                startDate: startDate ? new Date(startDate) : undefined,
                endDate: endDate ? new Date(endDate) : undefined,
                shift: selectedShift || undefined,
                hour: selectedHour ? parseInt(selectedHour) : undefined,
                plantId: selectedPlantId || undefined,
                unitId: selectedUnitId || undefined,
                subUnitId: selectedSubUnitId || undefined,
                sampleDefinitionId: selectedSampleId || undefined,
                sampleName: sampleNameSearch || undefined,
                parameterCondition,
                limit: pageSize,
                offset: newPage * pageSize
            };
            const result = await api.sampleBrowser.searchRecords(filters);
            setSearchResult(result);
            setPage(newPage);
        } catch (error) {
            console.error('Page change error:', error);
            showToast('error', 'Gagal memuat halaman');
        } finally {
            setLoading(false);
        }
    };

    const handleEdit = (record: AnalysisRecord) => {
        setEditingRecord(record);
        setEditValues(record.values || {});
        setEditProductionValues(record.production_values || {});
        setEditNotes(record.notes || '');
    };

    const handleSaveEdit = async () => {
        if (!editingRecord) return;
        setSaving(true);
        try {
            await api.sampleBrowser.updateRecord(editingRecord.id, {
                values: editValues,
                production_values: editProductionValues,
                notes: editNotes
            });

            // Update local state
            setSearchResult(prev => ({
                ...prev,
                data: prev.data.map(r =>
                    r.id === editingRecord.id
                        ? { ...r, values: editValues, production_values: editProductionValues, notes: editNotes }
                        : r
                )
            }));

            setEditingRecord(null);
            showToast('success', 'Data berhasil diupdate');
        } catch (error) {
            console.error('Save error:', error);
            showToast('error', 'Gagal menyimpan: ' + (error as Error).message);
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id: string) => {
        setDeleting(true);
        try {
            await api.sampleBrowser.deleteRecord(id);
            setSearchResult(prev => ({
                ...prev,
                data: prev.data.filter(r => r.id !== id),
                count: prev.count - 1
            }));
            setDeleteConfirm(null);
            showToast('success', 'Data berhasil dihapus');
        } catch (error) {
            console.error('Delete error:', error);
            showToast('error', 'Gagal menghapus: ' + (error as Error).message);
        } finally {
            setDeleting(false);
        }
    };

    const getSampleInfo = (record: AnalysisRecord) => {
        const sample = samples.find(s => s.id === record.sample_definition_id);
        if (!sample) return { name: 'Unknown', unit: '', subUnit: '', plant: '' };

        const subUnit = subUnits.find(su => su.id === sample.sub_unit_id);
        const unit = subUnit ? units.find(u => u.id === subUnit.unit_id) : null;
        const plant = unit ? plants.find(p => p.id === unit.plant_id) : null;

        return {
            name: sample.name,
            subUnit: subUnit?.name || '',
            unit: unit?.name || '',
            plant: plant?.name || ''
        };
    };

    const getRecordParameters = (record: AnalysisRecord) => {
        return parameters.filter(p => p.sample_definition_id === record.sample_definition_id)
            .sort((a, b) => a.order_index - b.order_index);
    };

    // Separate quality and production parameters
    const getQualityParameters = (record: AnalysisRecord) => {
        return getRecordParameters(record).filter(p => p.parameter_type === 'quality' || !p.parameter_type);
    };

    const getProductionParameters = (record: AnalysisRecord) => {
        return getRecordParameters(record).filter(p =>
            p.parameter_type === 'production_input' || p.parameter_type === 'production_calculated'
        );
    };

    const formatDateTime = (isoString: string) => {
        const d = new Date(isoString);
        return d.toLocaleString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    const totalPages = Math.ceil(searchResult.count / pageSize);

    return (
        <div className="qc-analytics-standalone space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="qc-analytics-heading text-2xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                        <Database className="text-blue-500" size={24} />
                        Browser Sampel
                    </h2>
                    <p className="text-slate-500 dark:text-slate-400 text-sm">
                        Cari, lihat, dan edit data analisis sampel dari database
                    </p>
                </div>
            </div>

            {/* Search Filters */}
            <div className="qc-analytics-filters bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm p-6 transition-colors">
                <h3 className="font-semibold text-slate-700 dark:text-slate-200 mb-4 flex items-center gap-2">
                    <Search size={18} className="text-blue-500" />
                    Filter Pencarian
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* Date Range */}
                    <div>
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1 uppercase tracking-wide">
                            <Calendar size={12} className="inline mr-1" />
                            Tanggal Mulai
                        </label>
                        <input
                            type="date"
                            value={startDate}
                            onChange={e => setStartDate(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1 uppercase tracking-wide">
                            <Calendar size={12} className="inline mr-1" />
                            Tanggal Akhir
                        </label>
                        <input
                            type="date"
                            value={endDate}
                            onChange={e => setEndDate(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                        />
                    </div>

                    {/* Shift */}
                    <div>
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1 uppercase tracking-wide">
                            Shift
                        </label>
                        <select
                            value={selectedShift}
                            onChange={e => setSelectedShift(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                        >
                            <option value="">Semua Shift</option>
                            {shifts.map(s => (
                                <option key={s.id} value={s.name}>{s.name}</option>
                            ))}
                        </select>
                    </div>

                    {/* Hour */}
                    <div>
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1 uppercase tracking-wide">
                            <Clock size={12} className="inline mr-1" />
                            Jam
                        </label>
                        <select
                            value={selectedHour}
                            onChange={e => setSelectedHour(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                        >
                            <option value="">Semua Jam</option>
                            {Array.from({ length: 24 }, (_, i) => (
                                <option key={i} value={i}>{i.toString().padStart(2, '0')}:00</option>
                            ))}
                        </select>
                    </div>

                    {/* Plant */}
                    <div>
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1 uppercase tracking-wide">
                            Plant
                        </label>
                        <select
                            value={selectedPlantId}
                            onChange={e => setSelectedPlantId(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                        >
                            <option value="">Semua Plant</option>
                            {plants.map(p => (
                                <option key={p.id} value={p.id}>{p.name}</option>
                            ))}
                        </select>
                    </div>

                    {/* Unit */}
                    <div>
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1 uppercase tracking-wide">
                            Unit
                        </label>
                        <select
                            value={selectedUnitId}
                            onChange={e => setSelectedUnitId(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                        >
                            <option value="">Semua Unit</option>
                            {filteredUnits.map(u => (
                                <option key={u.id} value={u.id}>{u.name}</option>
                            ))}
                        </select>
                    </div>

                    {/* Sub-Unit */}
                    <div>
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1 uppercase tracking-wide">
                            Sub-Unit
                        </label>
                        <select
                            value={selectedSubUnitId}
                            onChange={e => setSelectedSubUnitId(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                        >
                            <option value="">Semua Sub-Unit</option>
                            {filteredSubUnits.map(su => (
                                <option key={su.id} value={su.id}>{su.name}</option>
                            ))}
                        </select>
                    </div>

                    {/* Sample */}
                    <div>
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1 uppercase tracking-wide">
                            Sampel
                        </label>
                        <select
                            value={selectedSampleId}
                            onChange={e => setSelectedSampleId(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                        >
                            <option value="">Semua Sampel</option>
                            {filteredSamples.map(s => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                        </select>
                    </div>
                </div>

                {/* Parameter Value Condition Filter */}
                <div className="mt-4 border-t border-slate-200 dark:border-slate-700 pt-4">
                    <div className="flex items-center gap-3 mb-3">
                        <label className="flex items-center gap-2 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={useParamFilter}
                                onChange={e => setUseParamFilter(e.target.checked)}
                                className="w-4 h-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                            />
                            <span className="text-sm font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                                <Filter size={14} />
                                Filter Nilai Parameter (Outlier)
                            </span>
                        </label>
                    </div>

                    {useParamFilter && (
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 p-4 bg-amber-50 dark:bg-amber-900/20 rounded-xl border border-amber-200 dark:border-amber-700 animate-in fade-in slide-in-from-top-2 duration-200">
                            {/* Parameter Code */}
                            <div>
                                <label className="block text-xs font-bold text-amber-600 dark:text-amber-400 mb-1 uppercase tracking-wide">
                                    Parameter
                                </label>
                                <select
                                    value={filterParamCode}
                                    onChange={e => setFilterParamCode(e.target.value)}
                                    className="w-full px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-colors"
                                >
                                    <option value="">Pilih Parameter</option>
                                    {uniqueParameterCodes.map(code => (
                                        <option key={code} value={code}>{code}</option>
                                    ))}
                                </select>
                            </div>

                            {/* Operator */}
                            <div>
                                <label className="block text-xs font-bold text-amber-600 dark:text-amber-400 mb-1 uppercase tracking-wide">
                                    Operator
                                </label>
                                <select
                                    value={filterOperator}
                                    onChange={e => setFilterOperator(e.target.value as ComparisonOperator)}
                                    className="w-full px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-colors font-mono font-bold"
                                >
                                    <option value=">">&gt; (Lebih besar)</option>
                                    <option value="<">&lt; (Lebih kecil)</option>
                                    <option value="=">=  (Sama dengan)</option>
                                    <option value=">=">&gt;= (Minimal)</option>
                                    <option value="<=">&lt;= (Maksimal)</option>
                                    <option value="!=">!= (Tidak sama)</option>
                                </select>
                            </div>

                            {/* Value */}
                            <div>
                                <label className="block text-xs font-bold text-amber-600 dark:text-amber-400 mb-1 uppercase tracking-wide">
                                    Nilai
                                </label>
                                <input
                                    type="number"
                                    step="any"
                                    value={filterValue}
                                    onChange={e => setFilterValue(e.target.value)}
                                    placeholder="contoh: 500"
                                    className="w-full px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-colors"
                                />
                            </div>

                            {/* Preview */}
                            <div className="flex items-end">
                                <div className="w-full px-3 py-2 bg-amber-100 dark:bg-amber-900/40 rounded-lg text-sm text-amber-800 dark:text-amber-200 font-mono">
                                    {filterParamCode || '?'} {filterOperator} {filterValue || '?'}
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* Search Button */}
                <div className="mt-4 flex justify-end">
                    <button
                        onClick={handleSearch}
                        disabled={loading}
                        className="qc-analytics-primary flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-bold rounded-xl shadow-lg shadow-blue-600/20 transition-all"
                    >
                        {loading ? <Loader2 size={18} className="animate-spin" /> : <Search size={18} />}
                        Cari Data
                    </button>
                </div>
            </div>

            {/* Results Table */}
            <div className="qc-analytics-surface bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden transition-colors">
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                    <h3 className="font-semibold text-slate-700 dark:text-slate-200">
                        Hasil Pencarian
                        {searchResult.count > 0 && (
                            <span className="ml-2 text-sm text-slate-500 dark:text-slate-400 font-normal">
                                ({searchResult.count} record)
                            </span>
                        )}
                    </h3>
                    {searchResult.count > 0 && (
                        <button
                            onClick={handleSearch}
                            className="text-sm text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                        >
                            <RefreshCw size={14} />
                            Refresh
                        </button>
                    )}
                </div>

                {loading ? (
                    <div className="flex items-center justify-center py-12">
                        <Loader2 size={32} className="animate-spin text-blue-500" />
                    </div>
                ) : searchResult.data.length === 0 ? (
                    <div className="text-center py-12 text-slate-500 dark:text-slate-400">
                        <Database size={48} className="mx-auto mb-4 opacity-30" />
                        <p>Tidak ada data. Gunakan filter di atas untuk mencari sampel.</p>
                    </div>
                ) : (
                    <>
                        <div className="overflow-x-auto">
                            <table className="qc-analytics-table w-full text-sm">
                                <thead className="bg-slate-50 dark:bg-slate-700/50">
                                    <tr>
                                        <th className="px-4 py-3 text-left font-bold text-slate-600 dark:text-slate-300 uppercase text-xs tracking-wide">Waktu</th>
                                        <th className="px-4 py-3 text-left font-bold text-slate-600 dark:text-slate-300 uppercase text-xs tracking-wide">Sample</th>
                                        <th className="px-4 py-3 text-left font-bold text-slate-600 dark:text-slate-300 uppercase text-xs tracking-wide">Unit</th>
                                        <th className="px-4 py-3 text-left font-bold text-slate-600 dark:text-slate-300 uppercase text-xs tracking-wide">Shift</th>
                                        <th className="px-4 py-3 text-left font-bold text-slate-600 dark:text-slate-300 uppercase text-xs tracking-wide">Values</th>
                                        <th className="px-4 py-3 text-left font-bold text-slate-600 dark:text-slate-300 uppercase text-xs tracking-wide">Notes</th>
                                        <th className="px-4 py-3 text-center font-bold text-slate-600 dark:text-slate-300 uppercase text-xs tracking-wide">Aksi</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                                    {searchResult.data.map((record) => {
                                        const sampleInfo = getSampleInfo(record);
                                        const recordParams = getRecordParameters(record);
                                        const displayValues = recordParams.slice(0, 3).map(p =>
                                            `${p.code}: ${record.values?.[p.code] ?? '-'}`
                                        ).join(', ');
                                        const hasMore = recordParams.length > 3;

                                        return (
                                            <tr key={record.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors">
                                                <td className="px-4 py-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                                    {formatDateTime(record.scheduled_time)}
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="font-medium text-slate-800 dark:text-slate-200">{sampleInfo.name}</div>
                                                    <div className="text-xs text-slate-500 dark:text-slate-400">{sampleInfo.plant}</div>
                                                </td>
                                                <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                                                    <div>{sampleInfo.unit}</div>
                                                    <div className="text-xs text-slate-400 dark:text-slate-500">{sampleInfo.subUnit}</div>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span className="px-2 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-lg text-xs font-bold">
                                                        {record.shift || '-'}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3 text-slate-600 dark:text-slate-400 text-xs max-w-xs truncate" title={displayValues}>
                                                    {displayValues}{hasMore && '...'}
                                                </td>
                                                <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs max-w-[150px] truncate" title={record.notes || ''}>
                                                    {record.notes || '-'}
                                                </td>
                                                <td className="px-4 py-3 text-center">
                                                    <div className="flex items-center justify-center gap-2">
                                                        <button
                                                            onClick={() => handleEdit(record)}
                                                            className="p-1.5 rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
                                                            title="Edit"
                                                        >
                                                            <Edit2 size={16} />
                                                        </button>
                                                        {(userProfile?.role === 'admin' || userProfile?.role === 'manager') && (
                                                            <button
                                                                onClick={() => setDeleteConfirm(record.id)}
                                                                className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                                                                title="Hapus"
                                                            >
                                                                <Trash2 size={16} />
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* Pagination */}
                        {totalPages > 1 && (
                            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
                                <span className="text-sm text-slate-500 dark:text-slate-400">
                                    Halaman {page + 1} dari {totalPages}
                                </span>
                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={() => handlePageChange(page - 1)}
                                        disabled={page === 0 || loading}
                                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-600 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                                    >
                                        <ChevronLeft size={18} />
                                    </button>
                                    <button
                                        onClick={() => handlePageChange(page + 1)}
                                        disabled={page >= totalPages - 1 || loading}
                                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-600 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                                    >
                                        <ChevronRight size={18} />
                                    </button>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* Edit Modal */}
            {editingRecord && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden">
                        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                            <h3 className="font-bold text-lg text-slate-800 dark:text-slate-100">Edit Record</h3>
                            <button
                                onClick={() => setEditingRecord(null)}
                                className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="p-6 overflow-y-auto max-h-[60vh]">
                            {/* Record Info */}
                            <div className="mb-6 p-4 bg-slate-50 dark:bg-slate-700/50 rounded-xl">
                                <div className="grid grid-cols-2 gap-4 text-sm">
                                    <div>
                                        <span className="text-slate-500 dark:text-slate-400">Sampel:</span>
                                        <span className="ml-2 font-medium text-slate-800 dark:text-slate-200">
                                            {getSampleInfo(editingRecord).name}
                                        </span>
                                    </div>
                                    <div>
                                        <span className="text-slate-500 dark:text-slate-400">Waktu:</span>
                                        <span className="ml-2 font-medium text-slate-800 dark:text-slate-200">
                                            {formatDateTime(editingRecord.scheduled_time)}
                                        </span>
                                    </div>
                                    <div>
                                        <span className="text-slate-500 dark:text-slate-400">Shift:</span>
                                        <span className="ml-2 font-medium text-slate-800 dark:text-slate-200">
                                            {editingRecord.shift || '-'}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Quality Parameter Values */}
                            {getQualityParameters(editingRecord).length > 0 && (
                                <div className="mb-6">
                                    <h4 className="font-semibold text-slate-700 dark:text-slate-200 mb-3">Quality Values</h4>
                                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                        {getQualityParameters(editingRecord).map(param => (
                                            <div key={param.id}>
                                                <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
                                                    {param.code} ({param.unit})
                                                </label>
                                                <input
                                                    type="number"
                                                    step="any"
                                                    value={editValues[param.code] ?? ''}
                                                    onChange={e => setEditValues(prev => ({
                                                        ...prev,
                                                        [param.code]: e.target.value ? parseFloat(e.target.value) : null
                                                    }))}
                                                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                                                />
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Production Parameter Values */}
                            {getProductionParameters(editingRecord).length > 0 && (
                                <div className="mb-6">
                                    <h4 className="font-semibold text-amber-700 dark:text-amber-400 mb-3">Production Values</h4>
                                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                        {getProductionParameters(editingRecord).map(param => (
                                            <div key={param.id}>
                                                <label className="block text-xs font-bold text-amber-600 dark:text-amber-500 mb-1">
                                                    {param.code} ({param.unit})
                                                </label>
                                                <input
                                                    type="number"
                                                    step="any"
                                                    value={editProductionValues[param.code] ?? ''}
                                                    onChange={e => setEditProductionValues(prev => ({
                                                        ...prev,
                                                        [param.code]: e.target.value ? parseFloat(e.target.value) : null
                                                    }))}
                                                    className="w-full px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-600 bg-amber-50 dark:bg-amber-900/20 text-slate-800 dark:text-slate-200 text-sm focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-colors"
                                                />
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Notes */}
                            <div>
                                <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Catatan
                                </label>
                                <textarea
                                    value={editNotes}
                                    onChange={e => setEditNotes(e.target.value)}
                                    rows={3}
                                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors resize-none"
                                    placeholder="Tambahkan catatan..."
                                />
                            </div>
                        </div>

                        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-3">
                            <button
                                onClick={() => setEditingRecord(null)}
                                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 font-medium transition-colors"
                            >
                                Batal
                            </button>
                            <button
                                onClick={handleSaveEdit}
                                disabled={saving}
                                className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-bold rounded-xl transition-colors"
                            >
                                {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                                Simpan
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Delete Confirmation Modal */}
            {deleteConfirm && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-6">
                        <div className="text-center">
                            <div className="w-16 h-16 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center mx-auto mb-4">
                                <Trash2 size={32} className="text-red-600 dark:text-red-400" />
                            </div>
                            <h3 className="font-bold text-lg text-slate-800 dark:text-slate-100 mb-2">
                                Hapus Record?
                            </h3>
                            <p className="text-slate-500 dark:text-slate-400 text-sm mb-6">
                                Data yang dihapus tidak dapat dikembalikan. Apakah Anda yakin ingin melanjutkan?
                            </p>
                            <div className="flex justify-center gap-3">
                                <button
                                    onClick={() => setDeleteConfirm(null)}
                                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 font-medium transition-colors"
                                >
                                    Batal
                                </button>
                                <button
                                    onClick={() => handleDelete(deleteConfirm)}
                                    disabled={deleting}
                                    className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white font-bold rounded-xl transition-colors"
                                >
                                    {deleting ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                                    Hapus
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
