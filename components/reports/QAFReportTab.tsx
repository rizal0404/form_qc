import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Factory, Calendar, RefreshCw, FileDown, Settings, Plus, Trash2,
  ChevronDown, ChevronRight, Save, X, Edit3, Clock, ArrowRightLeft
} from 'lucide-react';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import { api } from '../../services/apiProvider';
import type {
  QAFBusinessUnit, QAFAttributeTarget, QAFProductionTonnage,
  QAFReportData, QAFBusinessUnitResult,
} from '../../types/qafReport';
import type { Plant, SampleDefinition, AnalysisParameter } from '../../types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ─── Helpers ──────────────────────────────────────────────────────────

const fmtPct = (v: number | null | undefined): string => {
  if (v === null || v === undefined) return '-';
  return v.toFixed(2) + '%';
};

const fmtTon = (v: number | null | undefined): string => {
  if (v === null || v === undefined || v === 0) return '-';
  return v.toLocaleString('id-ID');
};

const getQafColor = (v: number | null | undefined, target?: number): string => {
  if (v === null || v === undefined) return '';
  const t = target || 90;
  if (v >= t) return 'text-emerald-600 dark:text-emerald-400';
  if (v >= t * 0.9) return 'text-amber-600 dark:text-amber-400';
  return 'text-red-600 dark:text-red-400';
};

const getFulfillmentColor = (v: number | null | undefined): string => {
  if (v === null || v === undefined) return '';
  if (v >= 100) return 'text-emerald-600 dark:text-emerald-400 font-bold';
  if (v >= 90) return 'text-amber-600 dark:text-amber-400';
  return 'text-red-600 dark:text-red-400';
};

// ─── Config Modal ─────────────────────────────────────────────────────

interface ConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  plantId: string;
  plants: Plant[];
  onSaved: () => void;
}

const QAFConfigModal: React.FC<ConfigModalProps> = ({ isOpen, onClose, plantId, plants, onSaved }) => {
  const [tab, setTab] = useState<'units' | 'targets' | 'tonnage'>('units');
  const [businessUnits, setBusinessUnits] = useState<QAFBusinessUnit[]>([]);
  const [allSamples, setAllSamples] = useState<SampleDefinition[]>([]);
  const [allParams, setAllParams] = useState<AnalysisParameter[]>([]);
  const [loading, setLoading] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');
  const [newUnitTarget, setNewUnitTarget] = useState(90);
  const [editingUnit, setEditingUnit] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editTarget, setEditTarget] = useState(90);
  const [movingUnit, setMovingUnit] = useState<string | null>(null);

  // Unit Samples mapping
  const [selectedUnit, setSelectedUnit] = useState<string | null>(null);
  const [unitSampleIds, setUnitSampleIds] = useState<string[]>([]);

  // Attribute targets
  const [selectedSampleForTarget, setSelectedSampleForTarget] = useState<string | null>(null);
  const [attrTargets, setAttrTargets] = useState<QAFAttributeTarget[]>([]);
  const [newTarget, setNewTarget] = useState({ parameter_code: '', parameter_name: '', min_value: '', max_value: '', target_description: '' });
  const [editingTargetId, setEditingTargetId] = useState<string | null>(null);
  const [editingTargetData, setEditingTargetData] = useState<{ min_value: string; max_value: string; target_description: string }>({ min_value: '', max_value: '', target_description: '' });

  // Tonnage
  const [tonnageYear, setTonnageYear] = useState(new Date().getFullYear());
  const [tonnageData, setTonnageData] = useState<Record<string, number[]>>({});
  const [tonnageSamples, setTonnageSamples] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    loadData();
  }, [isOpen, plantId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [bus, samples, params] = await Promise.all([
        api.qafReport?.businessUnits.getAll(plantId) || [],
        api.samples.getAll(),
        api.parameters.getAll(),
      ]);
      setBusinessUnits(bus);
      setAllSamples(samples);
      setAllParams(params);
    } catch (e) { console.error(e); }
    setLoading(false);
  };

  // ── Business Units CRUD ──
  const handleAddUnit = async () => {
    if (!newUnitName.trim()) return;
    try {
      await api.qafReport?.businessUnits.create({
        plant_id: plantId,
        name: newUnitName.trim(),
        target_qaf: newUnitTarget,
        display_order: businessUnits.length,
      });
      setNewUnitName('');
      setNewUnitTarget(90);
      loadData();
    } catch (e) { console.error(e); }
  };

  const handleUpdateUnit = async (id: string) => {
    try {
      await api.qafReport?.businessUnits.update(id, { name: editName, target_qaf: editTarget });
      setEditingUnit(null);
      loadData();
    } catch (e) { console.error(e); }
  };

  const handleDeleteUnit = async (id: string) => {
    if (!confirm('Hapus unit kerja ini?')) return;
    try {
      await api.qafReport?.businessUnits.delete(id);
      loadData();
    } catch (e) { console.error(e); }
  };

  const handleMoveUnit = async (unitId: string, targetPlantId: string) => {
    try {
      await api.qafReport?.businessUnits.update(unitId, { plant_id: targetPlantId });
      setMovingUnit(null);
      loadData();
      onSaved();
    } catch (e) { console.error(e); }
  };

  // ── Unit Sample Mapping ──
  const loadUnitSamples = async (unitId: string) => {
    setSelectedUnit(unitId);
    try {
      const data = await api.qafReport?.unitSamples.getByUnit(unitId) || [];
      setUnitSampleIds(data.map((d: any) => d.sample_definition_id));
    } catch (e) { console.error(e); }
  };

  const handleSaveSampleMapping = async () => {
    if (!selectedUnit) return;
    try {
      await api.qafReport?.unitSamples.saveMappings(selectedUnit, unitSampleIds);
      onSaved();
    } catch (e) { console.error(e); }
  };

  const toggleSample = (sampleId: string) => {
    setUnitSampleIds(prev =>
      prev.includes(sampleId) ? prev.filter(id => id !== sampleId) : [...prev, sampleId]
    );
  };

  // ── Attribute Targets ──
  const loadAttrTargets = async (sampleId: string) => {
    setSelectedSampleForTarget(sampleId);
    try {
      const data = await api.qafReport?.attributeTargets.getBySample(sampleId) || [];
      setAttrTargets(data);
    } catch (e) { console.error(e); }
  };

  const handleAddTarget = async () => {
    if (!selectedSampleForTarget || !newTarget.parameter_code) return;
    try {
      await api.qafReport?.attributeTargets.upsert({
        sample_definition_id: selectedSampleForTarget,
        parameter_code: newTarget.parameter_code,
        parameter_name: newTarget.parameter_name || newTarget.parameter_code,
        min_value: newTarget.min_value === '' ? null : Number(newTarget.min_value),
        max_value: newTarget.max_value === '' ? null : Number(newTarget.max_value),
        target_description: newTarget.target_description,
        display_order: attrTargets.length,
      });
      setNewTarget({ parameter_code: '', parameter_name: '', min_value: '', max_value: '', target_description: '' });
      loadAttrTargets(selectedSampleForTarget);
    } catch (e) { console.error(e); }
  };

  const handleDeleteTarget = async (targetId: string) => {
    if (!selectedSampleForTarget) return;
    try {
      await api.qafReport?.attributeTargets.delete(targetId);
      loadAttrTargets(selectedSampleForTarget);
    } catch (e) { console.error(e); }
  };

  const startEditTarget = (t: QAFAttributeTarget) => {
    setEditingTargetId(t.id);
    setEditingTargetData({
      min_value: t.min_value !== null && t.min_value !== undefined ? String(t.min_value) : '',
      max_value: t.max_value !== null && t.max_value !== undefined ? String(t.max_value) : '',
      target_description: t.target_description || '',
    });
  };

  const handleUpdateTarget = async () => {
    if (!editingTargetId || !selectedSampleForTarget) return;
    const target = attrTargets.find(t => t.id === editingTargetId);
    if (!target) return;
    try {
      await api.qafReport?.attributeTargets.upsert({
        id: editingTargetId,
        sample_definition_id: selectedSampleForTarget,
        parameter_code: target.parameter_code,
        parameter_name: target.parameter_name,
        min_value: editingTargetData.min_value === '' ? null : Number(editingTargetData.min_value),
        max_value: editingTargetData.max_value === '' ? null : Number(editingTargetData.max_value),
        target_description: editingTargetData.target_description,
        display_order: target.display_order,
      });
      setEditingTargetId(null);
      loadAttrTargets(selectedSampleForTarget);
    } catch (e) { console.error(e); }
  };

  // ── Tonnage ──
  const loadTonnageData = async () => {
    try {
      const bus = await api.qafReport?.businessUnits.getAll(plantId) || [];
      const allUnitSamples: { id: string; name: string }[] = [];
      for (const bu of bus) {
        const usSamples = await api.qafReport?.unitSamples.getByUnit(bu.id) || [];
        for (const us of usSamples) {
          if (!allUnitSamples.find(s => s.id === us.sample_definition_id)) {
            allUnitSamples.push({ id: us.sample_definition_id, name: us.sample_name });
          }
        }
      }
      setTonnageSamples(allUnitSamples);

      const tonData = await api.qafReport?.tonnage.getByYear(tonnageYear) || [];
      const map: Record<string, number[]> = {};
      for (const s of allUnitSamples) {
        map[s.id] = Array(12).fill(0);
      }
      for (const td of tonData) {
        if (map[td.sample_definition_id]) {
          map[td.sample_definition_id][td.month - 1] = Number(td.tonnage) || 0;
        }
      }
      setTonnageData(map);
    } catch (e) { console.error(e); }
  };

  useEffect(() => {
    if (tab === 'tonnage' && isOpen) loadTonnageData();
  }, [tab, tonnageYear, isOpen]);

  const handleTonnageChange = (sampleId: string, monthIdx: number, value: string) => {
    setTonnageData(prev => {
      const updated = { ...prev };
      updated[sampleId] = [...(updated[sampleId] || Array(12).fill(0))];
      updated[sampleId][monthIdx] = Number(value) || 0;
      return updated;
    });
  };

  const handleSaveTonnage = async () => {
    const upsertItems: any[] = [];
    const deleteItems: { sampleId: string; month: number }[] = [];
    for (const [sampleId, months] of Object.entries(tonnageData) as [string, number[]][]) {
      for (let m = 0; m < 12; m++) {
        if (months[m] > 0) {
          upsertItems.push({ sample_definition_id: sampleId, year: tonnageYear, month: m + 1, tonnage: months[m] });
        } else {
          // Tonnage cleared/set to 0 — delete from DB if it exists
          deleteItems.push({ sampleId, month: m + 1 });
        }
      }
    }
    try {
      // Upsert non-zero tonnage
      if (upsertItems.length > 0) {
        await api.qafReport?.tonnage.bulkUpsert(upsertItems);
      }
      // Delete zero tonnage entries
      for (const d of deleteItems) {
        await api.qafReport?.tonnage.deleteByYearSampleMonth?.(tonnageYear, d.sampleId, d.month);
      }
      onSaved();
    } catch (e) { console.error(e); }
  };

  // Params for the selected sample (for target picker)
  const sampleParams = useMemo(() => {
    if (!selectedSampleForTarget) return [];
    return allParams.filter(p => p.sample_definition_id === selectedSampleForTarget);
  }, [selectedSampleForTarget, allParams]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-[90vw] max-w-5xl max-h-[85vh] flex flex-col overflow-hidden border border-slate-200 dark:border-slate-700">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-700 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-slate-800 dark:to-slate-800">
          <div className="flex items-center gap-3">
            <Settings size={20} className="text-blue-600 dark:text-blue-400" />
            <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">Konfigurasi QAF Report</h2>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white/50 dark:hover:bg-slate-700 rounded-xl transition-colors">
            <X size={18} className="text-slate-500" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 dark:border-slate-700 px-6 bg-slate-50 dark:bg-slate-800/50">
          {[
            { key: 'units' as const, label: 'Unit Kerja' },
            { key: 'targets' as const, label: 'Attribute Target' },
            { key: 'tonnage' as const, label: 'Tonase Produksi' },
          ].map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${tab === t.key
                ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >{t.label}</button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-6">
          {/* ── Tab: Unit Kerja ──────── */}
          {tab === 'units' && (
            <div className="space-y-4">
              <div className="flex gap-2 items-end">
                <div className="flex-1">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1 block">Nama Unit Kerja</label>
                  <input value={newUnitName} onChange={e => setNewUnitName(e.target.value)} placeholder="e.g. RKC 4" className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-sm bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400" />
                </div>
                <div className="w-32">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1 block">Target QAF (%)</label>
                  <input type="number" value={newUnitTarget} onChange={e => setNewUnitTarget(Number(e.target.value))} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-sm bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400" />
                </div>
                <button onClick={handleAddUnit} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 flex items-center gap-1.5 shadow-sm">
                  <Plus size={14} /> Tambah
                </button>
              </div>

              <div className="space-y-2">
                {businessUnits.map(bu => (
                  <div key={bu.id} className="border border-slate-200 dark:border-slate-600 rounded-xl p-3 bg-white dark:bg-slate-700/50">
                    <div className="flex items-center justify-between">
                      {editingUnit === bu.id ? (
                        <div className="flex gap-2 flex-1 mr-2">
                          <input value={editName} onChange={e => setEditName(e.target.value)} className="flex-1 px-2 py-1 border rounded text-sm dark:bg-slate-700 dark:border-slate-600 dark:text-slate-200" />
                          <input type="number" value={editTarget} onChange={e => setEditTarget(Number(e.target.value))} className="w-24 px-2 py-1 border rounded text-sm dark:bg-slate-700 dark:border-slate-600 dark:text-slate-200" />
                          <button onClick={() => handleUpdateUnit(bu.id)} className="text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 p-1 rounded"><Save size={14} /></button>
                          <button onClick={() => setEditingUnit(null)} className="text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-600 p-1 rounded"><X size={14} /></button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-slate-800 dark:text-slate-100">{bu.name}</span>
                            <span className="text-xs bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 px-2 py-0.5 rounded-full">Target: {bu.target_qaf}%</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button onClick={() => { setEditingUnit(bu.id); setEditName(bu.name); setEditTarget(bu.target_qaf); }} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg" title="Edit"><Edit3 size={13} /></button>
                            <button onClick={() => setMovingUnit(movingUnit === bu.id ? null : bu.id)} className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/20 rounded-lg" title="Pindahkan ke Plant lain"><ArrowRightLeft size={13} /></button>
                            <button onClick={() => loadUnitSamples(bu.id)} className="px-2 py-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 rounded-lg">Assign Sampel</button>
                            <button onClick={() => handleDeleteUnit(bu.id)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg" title="Hapus"><Trash2 size={13} /></button>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Plant Transfer */}
                    {movingUnit === bu.id && (
                      <div className="mt-3 pt-3 border-t border-amber-200 dark:border-amber-800/40 bg-amber-50/50 dark:bg-amber-900/10 -mx-3 -mb-3 px-3 pb-3 rounded-b-xl">
                        <p className="text-xs font-medium text-amber-700 dark:text-amber-400 mb-2 flex items-center gap-1.5">
                          <ArrowRightLeft size={12} /> Pindahkan "{bu.name}" ke Plant lain:
                        </p>
                        <div className="flex gap-2 flex-wrap">
                          {plants.filter(p => p.id !== plantId).map(p => (
                            <button
                              key={p.id}
                              onClick={() => handleMoveUnit(bu.id, p.id)}
                              className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-700 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/30 transition-colors flex items-center gap-1.5"
                            >
                              <Factory size={12} /> {p.name}
                            </button>
                          ))}
                          {plants.filter(p => p.id !== plantId).length === 0 && (
                            <span className="text-xs text-slate-400">Tidak ada plant lain tersedia.</span>
                          )}
                          <button onClick={() => setMovingUnit(null)} className="px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-600 rounded-lg">Batal</button>
                        </div>
                      </div>
                    )}

                    {/* Sample Assignment */}
                    {selectedUnit === bu.id && (
                      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-600">
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Pilih sampel untuk unit kerja ini:</p>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 mb-3 max-h-40 overflow-y-auto">
                          {allSamples.map(s => (
                            <label key={s.id} className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${unitSampleIds.includes(s.id) ? 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800' : 'bg-slate-50 dark:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-600'}`}>
                              <input type="checkbox" checked={unitSampleIds.includes(s.id)} onChange={() => toggleSample(s.id)} className="w-3 h-3 rounded" />
                              <span className="truncate">{s.name}</span>
                            </label>
                          ))}
                        </div>
                        <div className="flex gap-2">
                          <button onClick={handleSaveSampleMapping} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium hover:bg-blue-700 flex items-center gap-1"><Save size={12} /> Simpan</button>
                          <button onClick={() => setSelectedUnit(null)} className="px-3 py-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-600 rounded-lg text-xs">Tutup</button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                {businessUnits.length === 0 && (
                  <p className="text-sm text-slate-400 text-center py-8">Belum ada unit kerja. Tambahkan unit kerja di atas.</p>
                )}
              </div>
            </div>
          )}

          {/* ── Tab: Attribute Target ──────── */}
          {tab === 'targets' && (
            <div className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1 block">Pilih Sampel</label>
                <select value={selectedSampleForTarget || ''} onChange={e => { if (e.target.value) loadAttrTargets(e.target.value); else setSelectedSampleForTarget(null); }} className="w-full max-w-md px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-sm bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20">
                  <option value="">-- Pilih Sampel --</option>
                  {allSamples.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>

              {selectedSampleForTarget && (
                <>
                  <div className="flex gap-2 items-end flex-wrap">
                    <div className="w-40">
                      <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1 block">Parameter</label>
                      <select value={newTarget.parameter_code} onChange={e => {
                        const p = sampleParams.find(sp => sp.code === e.target.value);
                        setNewTarget(prev => ({ ...prev, parameter_code: e.target.value, parameter_name: p?.name || e.target.value }));
                      }} className="w-full px-2 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-sm bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 outline-none">
                        <option value="">Pilih...</option>
                        {sampleParams.map(p => <option key={p.code} value={p.code}>{p.name || p.code}</option>)}
                      </select>
                    </div>
                    <div className="w-24">
                      <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1 block">Min</label>
                      <input type="number" step="any" value={newTarget.min_value} onChange={e => setNewTarget(prev => ({ ...prev, min_value: e.target.value }))} placeholder="-" className="w-full px-2 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-sm bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 outline-none" />
                    </div>
                    <div className="w-24">
                      <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1 block">Max</label>
                      <input type="number" step="any" value={newTarget.max_value} onChange={e => setNewTarget(prev => ({ ...prev, max_value: e.target.value }))} placeholder="-" className="w-full px-2 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-sm bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 outline-none" />
                    </div>
                    <div className="w-32">
                      <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1 block">Deskripsi</label>
                      <input value={newTarget.target_description} onChange={e => setNewTarget(prev => ({ ...prev, target_description: e.target.value }))} placeholder="e.g. ≥ 58" className="w-full px-2 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-sm bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 outline-none" />
                    </div>
                    <button onClick={handleAddTarget} className="px-3 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 flex items-center gap-1"><Plus size={14} /> Tambah</button>
                  </div>

                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-600">
                        <th className="text-left py-2 px-2 font-medium text-slate-500 dark:text-slate-400">Parameter</th>
                        <th className="text-right py-2 px-2 font-medium text-slate-500 dark:text-slate-400 w-24">Min</th>
                        <th className="text-right py-2 px-2 font-medium text-slate-500 dark:text-slate-400 w-24">Max</th>
                        <th className="text-left py-2 px-2 font-medium text-slate-500 dark:text-slate-400">Deskripsi</th>
                        <th className="w-16"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {attrTargets.map(t => (
                        <tr key={t.id} className={`border-b border-slate-100 dark:border-slate-700 transition-colors ${
                          editingTargetId === t.id ? 'bg-blue-50/60 dark:bg-blue-900/10' : 'hover:bg-slate-50 dark:hover:bg-slate-700/50'
                        }`}>
                          {/* Parameter name — never editable */}
                          <td className="py-1.5 px-2 font-medium text-slate-800 dark:text-slate-200">
                            {t.parameter_name || t.parameter_code}
                          </td>

                          {editingTargetId === t.id ? (
                            /* ── EDIT MODE ── */
                            <>
                              <td className="py-1 px-1">
                                <input
                                  type="number" step="any"
                                  value={editingTargetData.min_value}
                                  onChange={e => setEditingTargetData(p => ({ ...p, min_value: e.target.value }))}
                                  placeholder="-"
                                  className="w-full px-2 py-1 text-right border border-blue-300 dark:border-blue-600 rounded text-sm bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 outline-none focus:ring-1 focus:ring-blue-500/30"
                                />
                              </td>
                              <td className="py-1 px-1">
                                <input
                                  type="number" step="any"
                                  value={editingTargetData.max_value}
                                  onChange={e => setEditingTargetData(p => ({ ...p, max_value: e.target.value }))}
                                  placeholder="-"
                                  className="w-full px-2 py-1 text-right border border-blue-300 dark:border-blue-600 rounded text-sm bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 outline-none focus:ring-1 focus:ring-blue-500/30"
                                />
                              </td>
                              <td className="py-1 px-1">
                                <input
                                  type="text"
                                  value={editingTargetData.target_description}
                                  onChange={e => setEditingTargetData(p => ({ ...p, target_description: e.target.value }))}
                                  placeholder="e.g. ≥ 58"
                                  className="w-full px-2 py-1 border border-blue-300 dark:border-blue-600 rounded text-sm bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 outline-none focus:ring-1 focus:ring-blue-500/30"
                                />
                              </td>
                              <td className="py-1 px-1">
                                <div className="flex items-center gap-1 justify-end">
                                  <button
                                    onClick={handleUpdateTarget}
                                    className="p-1.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 rounded"
                                    title="Simpan"
                                  >
                                    <Save size={13} />
                                  </button>
                                  <button
                                    onClick={() => setEditingTargetId(null)}
                                    className="p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-600 rounded"
                                    title="Batal"
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                              </td>
                            </>
                          ) : (
                            /* ── VIEW MODE ── */
                            <>
                              <td className="py-1.5 px-2 text-right text-slate-600 dark:text-slate-300">{t.min_value ?? '-'}</td>
                              <td className="py-1.5 px-2 text-right text-slate-600 dark:text-slate-300">{t.max_value ?? '-'}</td>
                              <td className="py-1.5 px-2 text-slate-600 dark:text-slate-300">{t.target_description || '-'}</td>
                              <td className="py-1.5 px-1">
                                <div className="flex items-center gap-0.5 justify-end">
                                  <button
                                    onClick={() => startEditTarget(t)}
                                    className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded"
                                    title="Edit"
                                  >
                                    <Edit3 size={13} />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteTarget(t.id)}
                                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded"
                                    title="Hapus"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                      {attrTargets.length === 0 && (
                        <tr><td colSpan={5} className="text-center py-6 text-slate-400">Belum ada target. Tambahkan di atas.</td></tr>
                      )}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          )}

          {/* ── Tab: Tonase Produksi ──────── */}
          {tab === 'tonnage' && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-lg px-2 py-1.5">
                  <Calendar size={14} className="text-slate-400" />
                  <select value={tonnageYear} onChange={e => setTonnageYear(Number(e.target.value))} className="bg-transparent text-sm font-bold text-slate-700 dark:text-slate-200 outline-none">
                    {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - 2 + i).map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
                <button onClick={handleSaveTonnage} className="px-4 py-1.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 flex items-center gap-1.5 shadow-sm">
                  <Save size={14} /> Simpan Tonase
                </button>
              </div>

              {tonnageSamples.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-8">Belum ada sampel yang di-assign ke unit kerja. Konfigurasi di tab "Unit Kerja" terlebih dahulu.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-700/50">
                        <th className="text-left py-2 px-3 font-medium text-slate-600 dark:text-slate-300 sticky left-0 bg-slate-50 dark:bg-slate-700/50 min-w-[140px]">Sampel</th>
                        {MONTHS.map(m => <th key={m} className="text-center py-2 px-2 font-medium text-slate-600 dark:text-slate-300 min-w-[80px]">{m}</th>)}
                        <th className="text-center py-2 px-3 font-medium text-slate-600 dark:text-slate-300">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tonnageSamples.map(s => (
                        <tr key={s.id} className="border-b border-slate-100 dark:border-slate-700">
                          <td className="py-1 px-3 font-medium text-slate-700 dark:text-slate-200 sticky left-0 bg-white dark:bg-slate-800">{s.name}</td>
                          {(tonnageData[s.id] || Array(12).fill(0)).map((val, mi) => (
                            <td key={mi} className="py-1 px-1">
                              <input type="number" value={val || ''} onChange={e => handleTonnageChange(s.id, mi, e.target.value)} className="w-full px-1.5 py-1 border border-slate-200 dark:border-slate-600 rounded text-xs text-right bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-200 outline-none focus:ring-1 focus:ring-blue-500/30 focus:border-blue-400" placeholder="-" />
                            </td>
                          ))}
                          <td className="py-1 px-3 text-right font-semibold text-slate-700 dark:text-slate-200 text-xs">{fmtTon((tonnageData[s.id] || []).reduce((a, b) => a + b, 0))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════
// MAIN QAF REPORT TAB COMPONENT
// ═══════════════════════════════════════════════════════════════════════

export const QAFReportTab: React.FC = () => {
  const [plants, setPlants] = useState<Plant[]>([]);
  const [selectedPlantId, setSelectedPlantId] = useState<string>('');
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [reportData, setReportData] = useState<QAFReportData | null>(null);
  const [allPlantsData, setAllPlantsData] = useState<QAFReportData[]>([]);
  const [showAllPlants, setShowAllPlants] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMenuOpen, setRefreshMenuOpen] = useState(false);
  const [expandedUnits, setExpandedUnits] = useState<Set<string>>(new Set());
  const [showConfig, setShowConfig] = useState(false);

  // Load plants
  useEffect(() => {
    (async () => {
      try {
        const p = await api.plants.getAll();
        setPlants(p);
        if (p.length > 0) setSelectedPlantId(p[0].id);
      } catch (e) { console.error(e); }
    })();
  }, []);

  // Fetch report from cache (fast — no recalculation)
  const fetchReport = useCallback(async () => {
    if (!selectedPlantId && !showAllPlants) return;
    setLoading(true);
    try {
      if (showAllPlants) {
        // Fetch reports for ALL plants
        const allData: QAFReportData[] = [];
        const allBuIds: string[] = [];
        for (const plant of plants) {
          const data = await api.qafReport?.getReport(selectedYear, plant.id);
          if (data && data.business_units && data.business_units.length > 0) {
            allData.push({ ...data, plant_name: plant.name });
            for (const bu of data.business_units) {
              allBuIds.push(bu.business_unit_id);
            }
          }
        }
        setAllPlantsData(allData);
        setExpandedUnits(new Set(allBuIds));
        setReportData(null);
      } else {
        const data = await api.qafReport?.getReport(selectedYear, selectedPlantId);
        if (data) {
          setReportData({ ...data, plant_name: plants.find(p => p.id === selectedPlantId)?.name || '' });
          if (data.business_units) {
            setExpandedUnits(new Set(data.business_units.map((bu: any) => bu.business_unit_id)));
          }
        }
        setAllPlantsData([]);
      }
    } catch (e) {
      console.error('QAF Report fetch failed:', e);
    }
    setLoading(false);
  }, [selectedPlantId, selectedYear, plants, showAllPlants]);

  // Refresh: recalculate specific months, then reload from cache
  const handleRefresh = useCallback(async (months: number[]) => {
    setRefreshing(true);
    setRefreshMenuOpen(false);
    try {
      if (showAllPlants) {
        for (const plant of plants) {
          await api.qafReport?.recalculateMonths(selectedYear, plant.id, months);
        }
      } else {
        if (!selectedPlantId) return;
        await api.qafReport?.recalculateMonths(selectedYear, selectedPlantId, months);
      }
      await fetchReport();
    } catch (e) {
      console.error('QAF recalculation failed:', e);
    }
    setRefreshing(false);
  }, [selectedPlantId, selectedYear, fetchReport, showAllPlants, plants]);

  useEffect(() => {
    if (selectedPlantId || showAllPlants) fetchReport();
  }, [selectedPlantId, selectedYear, showAllPlants]);

  const toggleUnit = (unitId: string) => {
    setExpandedUnits(prev => {
      const next = new Set(prev);
      if (next.has(unitId)) next.delete(unitId); else next.add(unitId);
      return next;
    });
  };

  // ── Export to Excel ──
  const handleExport = useCallback(async () => {
    // Build list of report data blocks to export
    const dataBlocks: QAFReportData[] = showAllPlants
      ? allPlantsData
      : (reportData && reportData.business_units.length ? [reportData] : []);
    if (dataBlocks.length === 0) return;

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('QAF Report');

    // Headers
    const headers = ['Plant', 'Unit Kerja', 'Sampel', 'Attribute', 'Target', ...MONTHS, 'YTD'];
    ws.addRow(headers);
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };

    for (const rd of dataBlocks) {
      for (const bu of rd.business_units) {
        // Section 1: Attribute QAF
        ws.addRow([rd.plant_name, bu.business_unit_name, '', '', '', ...Array(13).fill('')]).font = { bold: true, color: { argb: 'FF1E40AF' } };
        for (const sample of bu.samples) {
          for (const attr of sample.attributes) {
            ws.addRow(['', '', sample.sample_name, attr.parameter_name, attr.target_description, ...attr.monthly_values.map(v => v ?? ''), attr.ytd_value ?? '']);
          }
          ws.addRow(['', '', sample.sample_name, 'Sub-total', '', ...sample.monthly_subtotal.map(v => v ?? ''), sample.ytd_subtotal ?? '']).font = { bold: true };
        }

        // Section 2: Tonnage
        ws.addRow([]);
        ws.addRow(['', bu.business_unit_name + ' — Tonase', '', '', '', ...Array(13).fill('')]).font = { bold: true, color: { argb: 'FF047857' } };
        for (const ton of bu.tonnage) {
          ws.addRow(['', '', ton.sample_name, '', '', ...ton.monthly_tonnage, ton.total_tonnage]);
        }

        // Section 3: QAF Prop & Fulfillment
        ws.addRow([]);
        ws.addRow(['', 'QAF Proporsional', '', '', '', ...bu.monthly_qaf_prop.map(v => v ?? ''), bu.ytd_qaf_prop ?? '']).font = { bold: true };
        ws.addRow(['', 'Fulfillment', '', '', `Target: 100%`, ...bu.monthly_fulfillment.map(v => v ?? ''), bu.ytd_fulfillment ?? '']).font = { bold: true };
        ws.addRow([]);
      }
    }

    // Auto-width columns
    ws.columns.forEach(col => { col.width = 14; });
    ws.getColumn(1).width = 16;
    ws.getColumn(2).width = 20;
    ws.getColumn(3).width = 18;
    ws.getColumn(4).width = 16;

    const fileName = showAllPlants
      ? `QAF_Report_AllPlants_${selectedYear}.xlsx`
      : `QAF_Report_${reportData?.plant_name || ''}_${selectedYear}.xlsx`;
    const buf = await wb.xlsx.writeBuffer();
    saveAs(new Blob([buf]), fileName);
  }, [reportData, allPlantsData, showAllPlants, selectedYear]);

  return (
    <>
      {/* Toolbar */}
      <div className="qc-special-toolbar relative z-50 bg-white/60 dark:bg-slate-800/60 backdrop-blur-sm rounded-3xl border border-white/40 dark:border-slate-700/40 shadow-xl shadow-slate-200/50 dark:shadow-black/20 p-4 flex flex-row items-center justify-between gap-4 flex-wrap">
        <div className="flex flex-wrap gap-2 items-center">
          <div className={`qc-special-control flex items-center gap-1 bg-white dark:bg-slate-700 px-2 py-1.5 rounded-lg border shadow-sm transition-opacity ${showAllPlants ? 'border-slate-100 dark:border-slate-700 opacity-40 pointer-events-none' : 'border-slate-200 dark:border-slate-600'}`}>
            <Factory size={14} className="text-slate-400" />
            <select aria-label="Plant" value={selectedPlantId} onChange={e => setSelectedPlantId(e.target.value)} disabled={showAllPlants} className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none w-28 disabled:cursor-not-allowed">
              {plants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>

          <div className="qc-special-control flex items-center gap-1 bg-white dark:bg-slate-700 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 shadow-sm">
            <Calendar size={14} className="text-slate-400" />
            <select aria-label="Tahun" value={selectedYear} onChange={e => setSelectedYear(Number(e.target.value))} className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none w-16">
              {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - 2 + i).map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>

          <label className="qc-special-toggle flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 shadow-sm cursor-pointer hover:border-blue-300 dark:hover:border-blue-500 transition-colors select-none">
            <input
              type="checkbox"
              checked={showAllPlants}
              onChange={e => setShowAllPlants(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500/30"
            />
            <span className={`text-xs font-medium ${showAllPlants ? 'text-blue-600 dark:text-blue-400' : 'text-slate-600 dark:text-slate-300'}`}>Semua Plant</span>
          </label>
        </div>

        <div className="qc-special-actions flex gap-2 items-center">
          {/* Timestamp */}
          {reportData?.last_calculated_at && (
            <div className="hidden sm:flex items-center gap-1 text-[10px] text-slate-400 dark:text-slate-500 mr-1" title="Waktu kalkulasi terakhir">
              <Clock size={11} />
              <span>{new Date(reportData.last_calculated_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}, {new Date(reportData.last_calculated_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
          )}

          <button onClick={() => setShowConfig(true)} className="qc-report-button flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium hover:border-blue-300 dark:hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all shadow-sm">
            <Settings size={14} className="text-slate-400" /> Konfigurasi
          </button>

          {/* Refresh Dropdown */}
          <div className="relative">
            <button
              aria-expanded={refreshMenuOpen} onClick={() => setRefreshMenuOpen(prev => !prev)}
              disabled={loading || refreshing}
              className="qc-report-button flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 text-xs font-medium hover:border-blue-300 dark:hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all shadow-sm disabled:opacity-50"
            >
              <RefreshCw size={14} className={(loading || refreshing) ? 'animate-spin' : ''} />
              {refreshing ? 'Memproses...' : 'Refresh'}
              <ChevronDown size={12} />
            </button>
            {refreshMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setRefreshMenuOpen(false)} />
                <div className="qc-special-menu absolute right-0 top-full mt-1 z-50 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg shadow-xl py-1 min-w-[200px]">
                  <button
                    onClick={() => handleRefresh([new Date().getMonth() + 1])}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-900/20 flex items-center gap-2"
                  >
                    <RefreshCw size={12} className="text-blue-500" />
                    Refresh Bulan Ini ({MONTHS[new Date().getMonth()]})
                  </button>
                  <button
                    onClick={() => {
                      const cur = new Date().getMonth() + 1;
                      const prev = cur > 1 ? cur - 1 : 12;
                      handleRefresh([prev, cur]);
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-900/20 flex items-center gap-2"
                  >
                    <RefreshCw size={12} className="text-amber-500" />
                    Refresh 2 Bulan Terakhir
                  </button>
                  <div className="border-t border-slate-100 dark:border-slate-600 my-1" />
                  <button
                    onClick={() => handleRefresh([1,2,3,4,5,6,7,8,9,10,11,12])}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-900/20 flex items-center gap-2"
                  >
                    <RefreshCw size={12} className="text-red-500" />
                    Refresh Semua (12 Bulan)
                  </button>
                </div>
              </>
            )}
          </div>

          <button type="button" onClick={handleExport} disabled={showAllPlants ? allPlantsData.length === 0 : !reportData} className="qc-report-button qc-report-primary flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-slate-500 transition-all shadow-sm disabled:opacity-50">
            <FileDown size={14} /> Ekspor XLSX
          </button>
        </div>
      </div>

      {/* Report Content */}
      <div className="qc-special-panel qc-special-scroll flex-1 min-h-0 overflow-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-lg">
        {loading ? (
          <div className="flex items-center justify-center h-full py-20">
            <div className="flex flex-col items-center gap-3">
              <RefreshCw size={32} className="text-blue-400 animate-spin" />
              <span className="text-sm text-slate-400">Menghitung QAF Report...</span>
            </div>
          </div>
        ) : showAllPlants ? (
          // ── All Plants Mode ──
          allPlantsData.length === 0 ? (
            <div className="flex items-center justify-center h-full py-20">
              <div className="flex flex-col items-center gap-2 text-slate-400">
                <Factory size={48} className="opacity-20" />
                <p className="text-sm">Belum ada data QAF untuk semua plant.</p>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-300 dark:divide-slate-600">
              {allPlantsData.map(pd => (
                <div key={pd.plant_id}>
                  {/* Plant Header */}
                  <div className="qc-special-band px-5 py-2.5 bg-gradient-to-r from-slate-100 to-slate-50 dark:from-slate-700 dark:to-slate-700/60 border-b border-slate-200 dark:border-slate-600">
                    <div className="flex items-center gap-2">
                      <Factory size={15} className="text-blue-500" />
                      <span className="font-bold text-sm text-slate-800 dark:text-slate-100">{pd.plant_name}</span>
                      <span className="text-[10px] text-slate-400">({pd.business_units.length} unit)</span>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-200 dark:divide-slate-700">
                    {pd.business_units.map(bu => (
                      <BusinessUnitSection
                        key={bu.business_unit_id}
                        bu={bu}
                        isExpanded={expandedUnits.has(bu.business_unit_id)}
                        onToggle={() => toggleUnit(bu.business_unit_id)}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : !reportData || reportData.business_units.length === 0 ? (
          <div className="flex items-center justify-center h-full py-20">
            <div className="flex flex-col items-center gap-2 text-slate-400">
              <Settings size={48} className="opacity-20" />
              <p className="text-sm">Belum ada data. Konfigurasi Unit Kerja dan Attribute Target terlebih dahulu.</p>
              <button onClick={() => setShowConfig(true)} className="mt-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 flex items-center gap-1.5">
                <Settings size={14} /> Buka Konfigurasi
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-700">
            {reportData.business_units.map(bu => (
              <BusinessUnitSection
                key={bu.business_unit_id}
                bu={bu}
                isExpanded={expandedUnits.has(bu.business_unit_id)}
                onToggle={() => toggleUnit(bu.business_unit_id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Config Modal */}
      <QAFConfigModal
        isOpen={showConfig}
        onClose={() => setShowConfig(false)}
        plantId={selectedPlantId}
        plants={plants}
        onSaved={() => { setShowConfig(false); fetchReport(); }}
      />
    </>
  );
};

// ─── Business Unit Section ────────────────────────────────────────────

interface BUSectionProps {
  bu: QAFBusinessUnitResult;
  isExpanded: boolean;
  onToggle: () => void;
}

const BusinessUnitSection: React.FC<BUSectionProps> = ({ bu, isExpanded, onToggle }) => {
  return (
    <div>
      {/* Unit Header */}
      <button type="button" aria-expanded={isExpanded} onClick={onToggle} className="qc-special-band qc-special-accordion w-full flex items-center gap-3 px-5 py-3 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-slate-700/60 dark:to-slate-700/30 hover:from-blue-100 hover:to-indigo-100 dark:hover:from-slate-700 dark:hover:to-slate-700/50 transition-colors">
        {isExpanded ? <ChevronDown size={16} className="text-blue-500" /> : <ChevronRight size={16} className="text-blue-500" />}
        <span className="font-bold text-sm text-slate-800 dark:text-slate-100">{bu.business_unit_name}</span>
        <span className="text-xs bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 px-2 py-0.5 rounded-full">Target: {bu.target_qaf}%</span>
        {bu.ytd_qaf_prop !== null && (
          <span className={`text-xs font-bold ml-auto ${getQafColor(bu.ytd_qaf_prop, bu.target_qaf)}`}>
            YTD QAF: {fmtPct(bu.ytd_qaf_prop)}
          </span>
        )}
        {bu.ytd_fulfillment !== null && (
          <span className={`text-xs font-bold ${getFulfillmentColor(bu.ytd_fulfillment)}`}>
            Fulfillment: {fmtPct(bu.ytd_fulfillment)}
          </span>
        )}
      </button>

      {isExpanded && (
        <div className="qc-special-scroll overflow-x-auto">
          {/* Section 1: Komponen QAF */}
          <div className="px-4 pt-3 pb-1">
            <h4 className="text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider mb-2">Komponen QAF — Attribute Performance</h4>
          </div>
          <table className="qc-special-table w-full text-xs border-collapse min-w-[900px]">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-700/50 border-b border-slate-200 dark:border-slate-600">
                <th className="text-left py-2 px-3 font-semibold text-slate-600 dark:text-slate-300 sticky left-0 bg-slate-50 dark:bg-slate-700/50 min-w-[120px]">Sampel</th>
                <th className="text-left py-2 px-2 font-semibold text-slate-600 dark:text-slate-300 min-w-[80px]">Attribute</th>
                <th className="text-left py-2 px-2 font-semibold text-slate-600 dark:text-slate-300 min-w-[80px]">Target</th>
                {MONTHS.map(m => <th key={m} className="text-center py-2 px-1.5 font-semibold text-slate-600 dark:text-slate-300 min-w-[55px]">{m}</th>)}
                <th className="text-center py-2 px-2 font-semibold text-blue-600 dark:text-blue-400 min-w-[60px] bg-blue-50/50 dark:bg-blue-900/10">YTD</th>
              </tr>
            </thead>
            <tbody>
              {bu.samples.map((sample, si) => (
                <React.Fragment key={sample.sample_id}>
                  {sample.attributes.map((attr, ai) => (
                    <tr key={`${sample.sample_id}-${attr.parameter_code}`} className="border-b border-slate-100 dark:border-slate-700/50 hover:bg-slate-50/50 dark:hover:bg-slate-700/20">
                      {ai === 0 && (
                        <td rowSpan={sample.attributes.length + 1} className="py-1.5 px-3 font-semibold text-slate-700 dark:text-slate-200 border-r border-slate-100 dark:border-slate-700 sticky left-0 bg-white dark:bg-slate-800 align-top">{sample.sample_name}</td>
                      )}
                      <td className="py-1.5 px-2 text-slate-600 dark:text-slate-300">{attr.parameter_name}</td>
                      <td className="py-1.5 px-2 text-slate-400 dark:text-slate-500 italic">{attr.target_description || '-'}</td>
                      {attr.monthly_values.map((v, mi) => (
                        <td key={mi} className={`py-1.5 px-1.5 text-center font-medium ${getQafColor(v, bu.target_qaf)}`}>{fmtPct(v)}</td>
                      ))}
                      <td className={`py-1.5 px-2 text-center font-bold bg-blue-50/30 dark:bg-blue-900/10 ${getQafColor(attr.ytd_value, bu.target_qaf)}`}>{fmtPct(attr.ytd_value)}</td>
                    </tr>
                  ))}
                  {/* Sub-total row */}
                  <tr className="border-b-2 border-slate-200 dark:border-slate-600 bg-slate-50/80 dark:bg-slate-700/30">
                    <td className="py-1.5 px-2 font-bold text-slate-700 dark:text-slate-200" colSpan={2}>Sub-total</td>
                    {sample.monthly_subtotal.map((v, mi) => (
                      <td key={mi} className={`py-1.5 px-1.5 text-center font-bold ${getQafColor(v, bu.target_qaf)}`}>{fmtPct(v)}</td>
                    ))}
                    <td className={`py-1.5 px-2 text-center font-bold bg-blue-50/30 dark:bg-blue-900/10 ${getQafColor(sample.ytd_subtotal, bu.target_qaf)}`}>{fmtPct(sample.ytd_subtotal)}</td>
                  </tr>
                </React.Fragment>
              ))}
            </tbody>
          </table>

          {/* Section 2: Tonnage */}
          <div className="px-4 pt-4 pb-1">
            <h4 className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider mb-2">Produksi (Ton)</h4>
          </div>
          <table className="qc-special-table w-full text-xs border-collapse min-w-[900px]">
            <thead>
              <tr className="bg-emerald-50/50 dark:bg-emerald-900/10 border-b border-slate-200 dark:border-slate-600">
                <th className="text-left py-2 px-3 font-semibold text-slate-600 dark:text-slate-300 sticky left-0 bg-emerald-50/50 dark:bg-emerald-900/10 min-w-[120px]">Sampel</th>
                <th className="min-w-[80px]"></th>
                <th className="min-w-[80px]"></th>
                {MONTHS.map(m => <th key={m} className="text-center py-2 px-1.5 font-semibold text-slate-600 dark:text-slate-300 min-w-[55px]">{m}</th>)}
                <th className="text-center py-2 px-2 font-semibold text-emerald-600 dark:text-emerald-400 min-w-[60px]">Total</th>
              </tr>
            </thead>
            <tbody>
              {bu.tonnage.map(ton => (
                <tr key={ton.sample_id} className="border-b border-slate-100 dark:border-slate-700/50 hover:bg-slate-50/50 dark:hover:bg-slate-700/20">
                  <td className="py-1.5 px-3 font-medium text-slate-700 dark:text-slate-200 sticky left-0 bg-white dark:bg-slate-800">{ton.sample_name}</td>
                  <td></td><td></td>
                  {ton.monthly_tonnage.map((v, mi) => (
                    <td key={mi} className="py-1.5 px-1.5 text-center text-slate-600 dark:text-slate-300">{fmtTon(v)}</td>
                  ))}
                  <td className="py-1.5 px-2 text-center font-bold text-emerald-700 dark:text-emerald-400">{fmtTon(ton.total_tonnage)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Section 3: QAF Proporsional & Fulfillment */}
          <div className="px-4 pt-4 pb-1">
            <h4 className="text-xs font-bold text-purple-600 dark:text-purple-400 uppercase tracking-wider mb-2">QAF Proporsional & Fulfillment</h4>
          </div>
          <table className="qc-special-table w-full text-xs border-collapse min-w-[900px] mb-4">
            <thead>
              <tr className="bg-purple-50/50 dark:bg-purple-900/10 border-b border-slate-200 dark:border-slate-600">
                <th className="text-left py-2 px-3 font-semibold text-slate-600 dark:text-slate-300 sticky left-0 bg-purple-50/50 dark:bg-purple-900/10 min-w-[120px]">Metrik</th>
                <th className="min-w-[80px]"></th>
                <th className="min-w-[80px]"></th>
                {MONTHS.map(m => <th key={m} className="text-center py-2 px-1.5 font-semibold text-slate-600 dark:text-slate-300 min-w-[55px]">{m}</th>)}
                <th className="text-center py-2 px-2 font-semibold text-purple-600 dark:text-purple-400 min-w-[60px]">YTD</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-slate-200 dark:border-slate-600 qc-special-emphasis">
                <td className="py-2 px-3 font-bold text-slate-700 dark:text-slate-200 sticky left-0 qc-special-emphasis" colSpan={3}>QAF Proporsional</td>
                {bu.monthly_qaf_prop.map((v, mi) => (
                  <td key={mi} className={`py-2 px-1.5 text-center font-bold ${getQafColor(v, bu.target_qaf)}`}>{fmtPct(v)}</td>
                ))}
                <td className={`py-2 px-2 text-center font-extrabold text-sm ${getQafColor(bu.ytd_qaf_prop, bu.target_qaf)}`}>{fmtPct(bu.ytd_qaf_prop)}</td>
              </tr>
              <tr className="border-b-2 border-slate-300 dark:border-slate-500 qc-special-emphasis">
                <td className="py-2 px-3 font-bold text-slate-700 dark:text-slate-200 sticky left-0" colSpan={3}>
                  Fulfillment <span className="text-slate-400 font-normal">(Target: 100%)</span>
                </td>
                {bu.monthly_fulfillment.map((v, mi) => (
                  <td key={mi} className={`py-2 px-1.5 text-center font-bold ${getFulfillmentColor(v)}`}>{fmtPct(v)}</td>
                ))}
                <td className={`py-2 px-2 text-center font-extrabold text-sm ${getFulfillmentColor(bu.ytd_fulfillment)}`}>{fmtPct(bu.ytd_fulfillment)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
