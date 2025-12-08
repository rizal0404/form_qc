import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Trash2, Edit2, Library, Save } from 'lucide-react';
import { api } from '../../services/api';
import { ParameterTemplate, ParameterTemplateCategory } from '../../types';

interface Props {
  templates: ParameterTemplate[];
  onRefresh: () => void;
  showMessage: (type: 'success' | 'error', text: string) => void;
}

const TEMPLATE_CATEGORIES: ParameterTemplateCategory[] = ['XRF', 'Manual', 'Production', 'Calculated'];

export const ParameterLibrary: React.FC<Props> = ({ templates, onRefresh, showMessage }) => {
  const [form, setForm] = useState<Partial<ParameterTemplate>>({ name: '', code: '', unit: '', category: 'Manual', is_calculated: false });
  const [editingTemplate, setEditingTemplate] = useState<Partial<ParameterTemplate> | null>(null);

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
    setForm({ name: '', code: '', unit: '', category: 'Manual', is_calculated: false, formula: '' });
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
    if (!window.confirm("Are you sure you want to delete this template from the library?")) return;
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

  const groupedTemplates = useMemo(() => {
    const groups: Record<ParameterTemplateCategory, ParameterTemplate[]> = { 'XRF': [], 'Manual': [], 'Production': [], 'Calculated': [] };
    templates.forEach(t => {
      const category = t.category || 'Manual';
      if (!groups[category]) {
        groups[category] = [];
      }
      groups[category].push(t);
    });
    return groups;
  }, [templates]);

  return (
    <div className="flex h-full gap-8 animate-fade-in-up">
      {/* List Panel */}
      <div className="w-2/3 border rounded-lg bg-white overflow-y-auto">
        <div className="p-4 space-y-4">
          {TEMPLATE_CATEGORIES.map(cat => (
            <div key={cat}>
              <h4 className="font-bold text-sm text-gray-500 uppercase tracking-wider mb-2 px-2">{cat}</h4>
              <div className="space-y-1">
                {groupedTemplates[cat]?.map(t => (
                  <div key={t.id} className={`flex items-center p-2 rounded-md hover:bg-gray-100 ${editingTemplate?.id === t.id && 'bg-blue-50 ring-1 ring-blue-200'}`}>
                    <div className="flex-1 font-medium">{t.name} <span className="text-xs font-mono text-gray-400 ml-1">({t.code})</span></div>
                    <div className="w-16 text-xs text-center text-gray-500">{t.unit}</div>
                    <div className="flex gap-2 ml-4">
                      <button onClick={() => setEditingTemplate(t)} className="text-gray-400 hover:text-blue-600"><Edit2 size={14} /></button>
                      <button onClick={() => handleDelete(t.id)} className="text-gray-400 hover:text-red-600"><Trash2 size={14} /></button>
                    </div>
                  </div>
                ))}
                {(!groupedTemplates[cat] || groupedTemplates[cat].length === 0) && <div className="text-xs text-gray-400 italic px-2 py-2">No templates in this category.</div>}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Form Panel */}
      <div className="w-1/3 flex-shrink-0">
        <div className="p-6 bg-white border rounded-lg sticky top-8">
            <h4 className="font-bold text-gray-800 mb-4 text-lg">{editingTemplate ? 'Edit Template' : 'Add New Template'}</h4>
            <div className="space-y-4">
                <div>
                    <label className="text-xs font-medium text-gray-600">Name</label>
                    <input className="w-full border p-2 rounded mt-1" placeholder="e.g. Silicon Dioxide" value={form.name || ''} onChange={e => setForm({...form, name: e.target.value})} />
                </div>
                <div>
                    <label className="text-xs font-medium text-gray-600">Code (Unique Variable)</label>
                    <input className="w-full border p-2 rounded mt-1 font-mono" placeholder="e.g. SiO2" value={form.code || ''} onChange={e => setForm({...form, code: e.target.value})} />
                </div>
                <div>
                    <label className="text-xs font-medium text-gray-600">Unit</label>
                    <input className="w-full border p-2 rounded mt-1" placeholder="e.g. %" value={form.unit || ''} onChange={e => setForm({...form, unit: e.target.value})} />
                </div>
                <div>
                    <label className="text-xs font-medium text-gray-600">Category</label>
                    <select className="w-full border p-2 rounded mt-1 bg-white" value={form.category} disabled={!!form.is_calculated} onChange={e => setForm({...form, category: e.target.value as any})}>
                        {TEMPLATE_CATEGORIES.filter(c => c !== 'Calculated').map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                </div>
                <div className="flex items-center pt-2">
                    <input type="checkbox" id="is_calc_lib" className="mr-2 h-4 w-4" checked={!!form.is_calculated} onChange={e => setForm({...form, is_calculated: e.target.checked})} />
                    <label htmlFor="is_calc_lib" className="text-sm font-medium">Is Calculated?</label>
                </div>
                {form.is_calculated && (
                    <div>
                        <label className="text-xs font-medium text-gray-600">Formula</label>
                        <textarea className="w-full border p-2 rounded mt-1 font-mono text-xs" rows={3} placeholder="e.g. (CaO * 100) / (2.8*SiO2)" value={form.formula || ''} onChange={e => setForm({...form, formula: e.target.value})} />
                    </div>
                )}
            </div>
             <div className="flex gap-2 mt-6 border-t pt-4">
                {editingTemplate && <button onClick={resetForm} className="flex-1 py-2 text-sm rounded hover:bg-gray-100 font-medium">Cancel Edit</button>}
                <button onClick={handleSave} className="flex-1 bg-cement-800 text-white py-2 rounded hover:bg-cement-900 font-medium flex items-center justify-center gap-2">
                    <Save size={16}/> {editingTemplate ? 'Update Template' : 'Add to Library'}
                </button>
            </div>
        </div>
      </div>
    </div>
  );
};
