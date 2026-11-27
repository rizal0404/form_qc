
import React, { useState, useEffect, useMemo } from 'react';
import {
    Plus, Trash2, Edit2, Library, Save, ChevronRight, ChevronDown,
    Search, Folder, FolderOpen, FlaskConical, Atom, Calculator, FileText,
    Activity, Layers, Sparkles
} from 'lucide-react';
import { api } from '../../services/apiProvider';
import { ParameterTemplate } from '../../types';

interface Props {
    templates: ParameterTemplate[];
    onRefresh: () => void;
    showMessage: (type: 'success' | 'error', text: string) => void;
}

const MAIN_CATEGORIES = ['QC', 'QA', 'RawMaterial', 'Production', 'Fuel', 'Other'];
const SUB_CATEGORIES = ['XRF', 'XRD', 'WetAnalysis', 'Physics', 'Calculated', 'Manual', 'Visual', 'Other'];

// Icon helper
const getCategoryIcon = (subCat: string) => {
    switch (subCat) {
        case 'XRF': return <Atom size={14} className="text-purple-500" />;
        case 'XRD': return <Sparkles size={14} className="text-emerald-500" />;
        case 'WetAnalysis': return <FlaskConical size={14} className="text-cyan-500" />;
        case 'Physics': return <Activity size={14} className="text-orange-500" />;
        case 'Calculated': return <Calculator size={14} className="text-blue-500" />;
        default: return <FileText size={14} className="text-slate-400" />;
    }
};

export const ParameterLibrary: React.FC<Props> = ({ templates, onRefresh, showMessage }) => {
    const [form, setForm] = useState<Partial<ParameterTemplate>>({
        name: '', code: '', unit: '',
        main_category: 'QC', category: 'Manual',
        is_calculated: false, formula: ''
    });
    const [editingTemplate, setEditingTemplate] = useState<Partial<ParameterTemplate> | null>(null);

    // UI State
    const [searchTerm, setSearchTerm] = useState('');
    const [expandedMain, setExpandedMain] = useState<Set<string>>(new Set(['QC']));
    const [expandedSub, setExpandedSub] = useState<Set<string>>(new Set());

    // Initialization & Auto-expand on search
    useEffect(() => {
        if (searchTerm) {
            // Expand all if searching
            setExpandedMain(new Set(MAIN_CATEGORIES));
            setExpandedSub(new Set(templates.map(t => `${t.main_category || 'QC'}-${t.category || 'Manual'}`)));
        }
    }, [searchTerm, templates]);

    useEffect(() => {
        if (editingTemplate) {
            setForm(editingTemplate);
        } else {
            resetForm();
        }
    }, [editingTemplate]);

    useEffect(() => {
        // Auto-set category to 'Calculated' if is_calculated is checked
        if (form.is_calculated && form.category !== 'Calculated') {
            setForm(f => ({ ...f, category: 'Calculated' }));
        }
    }, [form.is_calculated]);

    const resetForm = () => {
        setForm({
            name: '', code: '', unit: '',
            main_category: 'QC', category: 'Manual',
            is_calculated: false, formula: ''
        });
        setEditingTemplate(null);
    };

    const handleSave = async () => {
        if (!form.name || !form.code) {
            showMessage('error', 'Name and Code are required.');
            return;
        }

        try {
            if (form.id) { // Update
                await api.templates.update(form.id, form);
                showMessage('success', 'Template updated');
            } else { // Create
                await api.templates.create(form);
                showMessage('success', 'Template created');
            }
            onRefresh();
            resetForm();
        } catch (e: any) {
            showMessage('error', `Save failed: ${e.message}`);
        }
    };

    const handleDelete = async (id: string) => {
        if (!window.confirm("Are you sure you want to delete this template?")) return;
        try {
            await api.templates.delete(id);
            showMessage('success', 'Template deleted');
            onRefresh();
            if (editingTemplate?.id === id) {
                resetForm();
            }
        } catch (e: any) {
            showMessage('error', e.message);
        }
    };

    // Grouping Logic
    const groupedData = useMemo(() => {
        const filtered = templates.filter(t =>
            t.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            t.code.toLowerCase().includes(searchTerm.toLowerCase())
        );

        const map = new Map<string, Map<string, ParameterTemplate[]>>();

        filtered.forEach(t => {
            const main = t.main_category || 'QC';
            const sub = t.category || 'Manual';

            if (!map.has(main)) map.set(main, new Map());
            if (!map.get(main)!.has(sub)) map.get(main)!.set(sub, []);

            map.get(main)!.get(sub)!.push(t);
        });

        return map;
    }, [templates, searchTerm]);

    const toggleMain = (cat: string) => {
        const next = new Set(expandedMain);
        if (next.has(cat)) next.delete(cat);
        else next.add(cat);
        setExpandedMain(next);
    };

    const toggleSub = (key: string) => {
        const next = new Set(expandedSub);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        setExpandedSub(next);
    };

    return (
        <div className="qc-config-library flex h-full gap-6 transition-colors">
            {/* LEFT: Tree Navigation */}
            <div className="qc-config-library-list w-1/3 flex flex-col gap-4 min-w-[300px]">
                {/* Search Bar */}
                <div className="relative">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                    <input
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 pl-9 pr-4 py-2.5 rounded-xl text-sm text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none shadow-sm transition-all"
                        placeholder="Search parameter..."
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                    />
                </div>

                {/* Tree View */}
                <div className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-y-auto shadow-sm p-2 transition-colors">
                    {groupedData.size === 0 && (
                        <div className="p-8 text-center text-slate-400 dark:text-slate-600 italic text-sm transition-colors">
                            No parameters found. <br /> Create a new one to start.
                        </div>
                    )}

                    {Array.from(groupedData.keys()).sort().map((mainCat: string) => {
                        const isMainOpen = expandedMain.has(mainCat);
                        const subCategories = groupedData.get(mainCat)!;

                        return (
                            <div key={mainCat} className="mb-1">
                                <button
                                    onClick={() => toggleMain(mainCat)}
                                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-slate-700 dark:text-slate-200 font-bold text-sm"
                                >
                                    {isMainOpen ? <ChevronDown size={16} className="text-slate-400 dark:text-slate-500" /> : <ChevronRight size={16} className="text-slate-400 dark:text-slate-500" />}
                                    <Layers size={16} className="text-blue-600 dark:text-blue-400" />
                                    {mainCat}
                                    <span className="ml-auto text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-2 py-0.5 rounded-full transition-colors">
                                        {Array.from(subCategories.values()).reduce((a: number, b: any) => a + b.length, 0)}
                                    </span>
                                </button>

                                {isMainOpen && (
                                    <div className="ml-4 pl-2 border-l border-slate-100 dark:border-slate-800 mt-1 space-y-1 transition-colors">
                                        {Array.from(subCategories.keys()).sort().map((subCat: string) => {
                                            const key = `${mainCat}-${subCat}`;
                                            const isSubOpen = expandedSub.has(key);
                                            const items = subCategories.get(subCat)!;

                                            return (
                                                <div key={key}>
                                                    <button
                                                        onClick={() => toggleSub(key)}
                                                        className="w-full flex items-center gap-2 px-3 py-1.5 rounded-md hover:bg-slate-50 transition-colors text-slate-600 text-xs font-medium"
                                                    >
                                                        {isSubOpen ? <FolderOpen size={14} className="text-amber-400" /> : <Folder size={14} className="text-amber-400" />}
                                                        {subCat}
                                                        <span className="ml-auto text-[10px] text-slate-400">{items.length}</span>
                                                    </button>

                                                    {isSubOpen && (
                                                        <div className="ml-5 mt-1 space-y-0.5">
                                                            {items.map(t => (
                                                                <div
                                                                    key={t.id}
                                                                    onClick={() => setEditingTemplate(t)}
                                                                    className={`
                                                                  group flex items-center gap-2 px-3 py-2 rounded-md cursor-pointer transition-all border
                                                                  ${editingTemplate?.id === t.id
                                                                            ? 'bg-blue-50 border-blue-200 shadow-sm'
                                                                            : 'bg-transparent border-transparent hover:bg-slate-50 hover:border-slate-100'}
                                                              `}
                                                                >
                                                                    {getCategoryIcon(subCat)}
                                                                    <div className="flex-1 min-w-0">
                                                                        <div className={`text-xs font-semibold truncate ${editingTemplate?.id === t.id ? 'text-blue-700' : 'text-slate-700'}`}>{t.name}</div>
                                                                        <div className="text-[10px] text-slate-400 font-mono truncate">{t.code}</div>
                                                                    </div>
                                                                    <button
                                                                        onClick={(e) => { e.stopPropagation(); handleDelete(t.id); }}
                                                                        className="opacity-0 group-hover:opacity-100 p-1 hover:bg-white hover:text-red-500 rounded transition-all text-slate-400"
                                                                    >
                                                                        <Trash2 size={12} />
                                                                    </button>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* RIGHT: Editor Panel */}
            <div className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden flex flex-col transition-colors">
                <div className="p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex flex-wrap gap-2 justify-between items-center transition-colors">
                    <div>
                        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2 transition-colors">
                            <Library size={20} className="text-cement-600 dark:text-cement-400" />
                            {editingTemplate ? 'Edit Parameter' : 'New Parameter'}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 transition-colors">Define standardization logic for analysis parameters.</p>
                    </div>
                    {editingTemplate && (
                        <button onClick={resetForm} className="text-xs bg-white dark:bg-slate-800 border dark:border-slate-700 px-3 py-1.5 rounded hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-medium transition-all">
                            Cancel / Create New
                        </button>
                    )}
                </div>

                <div className="p-4 min-w-0 flex-1 overflow-y-auto space-y-4">
                    {/* Classification */}
                    <section>
                        <h4 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-4 border-b dark:border-slate-800 pb-2 transition-colors">Classification</h4>
                        <div className="grid grid-cols-2 gap-6">
                            <div>
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 transition-colors">Department (Main Category)</label>
                                <select
                                    className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none text-sm transition-all"
                                    value={form.main_category || 'QC'}
                                    onChange={e => setForm({ ...form, main_category: e.target.value })}
                                >
                                    {MAIN_CATEGORIES.map(c => <option key={c} value={c} className="dark:bg-slate-900">{c}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 transition-colors">Method (Sub Category)</label>
                                <select
                                    className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none text-sm transition-all disabled:bg-slate-50 dark:disabled:bg-slate-900/50 disabled:text-slate-400 dark:disabled:text-slate-600 transition-all"
                                    value={form.category || 'Manual'}
                                    onChange={e => setForm({ ...form, category: e.target.value })}
                                    disabled={!!form.is_calculated}
                                >
                                    {SUB_CATEGORIES.map(c => <option key={c} value={c} className="dark:bg-slate-900">{c}</option>)}
                                </select>
                            </div>
                        </div>
                    </section>

                    {/* Basic Info */}
                    <section>
                        <h4 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-4 border-b dark:border-slate-800 pb-2 transition-colors">Identification</h4>
                        <div className="grid grid-cols-2 gap-6">
                            <div className="col-span-2">
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 transition-colors">Parameter Name</label>
                                <input
                                    className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none text-sm transition-all"
                                    placeholder="e.g. Silicon Dioxide"
                                    value={form.name || ''}
                                    onChange={e => setForm({ ...form, name: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 transition-colors">Unique Code</label>
                                <input
                                    className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-mono bg-slate-50 dark:bg-slate-900/50 text-slate-700 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-500/20 outline-none text-sm transition-all"
                                    placeholder="e.g. SiO2"
                                    value={form.code || ''}
                                    onChange={e => setForm({ ...form, code: e.target.value })}
                                />
                                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 transition-colors">Used in formulas. No spaces.</p>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 transition-colors">Unit</label>
                                <input
                                    className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none text-sm transition-all"
                                    placeholder="e.g. % or kg/L"
                                    value={form.unit || ''}
                                    onChange={e => setForm({ ...form, unit: e.target.value })}
                                />
                            </div>
                        </div>
                    </section>

                    {/* Logic */}
                    <section>
                        <h4 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-4 border-b dark:border-slate-800 pb-2 transition-colors">Logic & Calculation</h4>

                        <label className="flex items-center gap-3 p-3 border border-slate-200 dark:border-slate-800 rounded-lg cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors mb-4">
                            <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${form.is_calculated ? 'bg-blue-600 dark:bg-blue-700 border-blue-600 dark:border-blue-700 text-white' : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700'}`}>
                                {form.is_calculated && <CheckIcon size={12} strokeWidth={4} />}
                            </div>
                            <input
                                type="checkbox"
                                className="hidden"
                                checked={!!form.is_calculated}
                                onChange={e => setForm({ ...form, is_calculated: e.target.checked })}
                            />
                            <div>
                                <span className="block text-sm font-bold text-slate-700 dark:text-slate-200 transition-colors">Calculated Parameter</span>
                                <span className="block text-xs text-slate-500 dark:text-slate-400 transition-colors">Value is derived from other parameters via formula.</span>
                            </div>
                        </label>

                        {form.is_calculated && (
                            <div className="animate-fade-in-up">
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 transition-colors">JavaScript Formula</label>
                                <textarea
                                    className="w-full border border-blue-200 dark:border-blue-800/50 bg-blue-50/30 dark:bg-blue-900/20 rounded-lg px-3 py-3 font-mono text-sm text-slate-700 dark:text-blue-100 focus:ring-2 focus:ring-blue-500/20 outline-none resize-none transition-colors"
                                    rows={3}
                                    placeholder="e.g. (CaO * 100) / (2.8 * SiO2 + 1.2 * Al2O3 + 0.65 * Fe2O3)"
                                    value={form.formula || ''}
                                    onChange={e => setForm({ ...form, formula: e.target.value })}
                                />
                                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-2 flex items-center gap-1 transition-colors">
                                    <Activity size={10} /> Use parameter <strong>Codes</strong> as variables. Math functions supported.
                                </p>
                            </div>
                        )}
                    </section>
                </div>

                <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-gray-50 dark:bg-slate-900 flex justify-end transition-colors">
                    <button
                        onClick={handleSave}
                        className="bg-cement-800 dark:bg-cement-700 text-white px-6 py-2.5 rounded-lg font-bold shadow-lg shadow-slate-200 dark:shadow-none hover:bg-cement-900 dark:hover:bg-cement-600 transition-all active:scale-95 flex items-center gap-2"
                    >
                        <Save size={18} />
                        {editingTemplate ? 'Update Parameter' : 'Create Parameter'}
                    </button>
                </div>
            </div>
        </div>
    );
};

// Helper Icon
const CheckIcon = ({ size, strokeWidth }: any) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
        <polyline points="20 6 9 17 4 12"></polyline>
    </svg>
);
