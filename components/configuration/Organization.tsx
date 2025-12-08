import React, { useState } from 'react';
import { Clock, Users, Plus, Trash2, Tag, Box } from 'lucide-react';
import { api } from '../../services/api';
import { Shift, Operator, SampleCategoryDefinition, ProductType } from '../../types';

interface Props {
  shifts: Shift[];
  operators: Operator[];
  sampleCategories: SampleCategoryDefinition[];
  setSampleCategories: React.Dispatch<React.SetStateAction<SampleCategoryDefinition[]>>;
  productTypes: ProductType[];
  setProductTypes: React.Dispatch<React.SetStateAction<ProductType[]>>;
  onRefresh: () => void;
  showMessage: (type: 'success' | 'error', text: string) => void;
}

const ManagementList: React.FC<{
    title: string;
    icon: React.ElementType;
    items: { id: string, name: string }[];
    onAdd: (name: string) => Promise<any>;
    onDelete: (id: string) => Promise<void>;
}> = ({ title, icon: Icon, items, onAdd, onDelete }) => {
    const [name, setName] = useState('');

    const handleAdd = async () => {
        if (!name) return;
        try {
            await onAdd(name);
            setName('');
        } catch (e) {
            // Error message is handled by parent
        }
    };

    return (
        <div>
            <h3 className="text-lg font-bold text-gray-800 mb-3 flex items-center gap-2">
                <Icon size={20} className="text-cement-600" /> {title}
            </h3>
            <div className="bg-white border rounded-lg overflow-hidden">
                <div className="p-3 bg-gray-50 border-b flex gap-2">
                    <input className="border rounded px-2 py-1 text-sm flex-1" placeholder={`New ${title.slice(0, -1)}...`} value={name} onChange={e => setName(e.target.value)} />
                    <button onClick={handleAdd} className="bg-cement-800 text-white px-3 py-1 rounded text-sm"><Plus size={16} /></button>
                </div>
                <ul className="divide-y max-h-48 overflow-y-auto">
                    {items.map(item => (
                        <li key={item.id} className="p-3 flex justify-between items-center text-sm hover:bg-gray-50">
                            <span>{item.name}</span>
                            <button onClick={() => onDelete(item.id)} className="text-gray-400 hover:text-red-500"><Trash2 size={16} /></button>
                        </li>
                    ))}
                    {items.length === 0 && <li className="p-4 text-center text-gray-400 text-xs italic">No items defined.</li>}
                </ul>
            </div>
        </div>
    );
};


export const Organization: React.FC<Props> = ({ 
    shifts, operators, sampleCategories, setSampleCategories, productTypes, setProductTypes, onRefresh, showMessage 
}) => {
  const [newShift, setNewShift] = useState<Partial<Shift>>({ name: '', code: '', start_time: '07:00', end_time: '15:00' });
  const [newOperator, setNewOperator] = useState<Partial<Operator>>({ name: '', employee_code: '', is_active: true });
  const [deleteId, setDeleteId] = useState<{ type: 'shifts' | 'operators', id: string } | null>(null);

  const handleAddShift = async () => {
    if (!newShift.name || !newShift.code) return;
    try {
        const data = await api.org.createShift(newShift);
        if (data) {
            onRefresh(); // Keep full refresh for shifts for simplicity
            setNewShift({ name: '', code: '', start_time: '07:00', end_time: '15:00' });
        }
    } catch (error: any) {
        showMessage('error', error.message);
    }
  };

  const handleAddOperator = async () => {
    if (!newOperator.name) return;
    try {
        const data = await api.org.createOperator(newOperator);
        if (data) {
            onRefresh();
            setNewOperator({ name: '', employee_code: '', is_active: true });
        }
    } catch (error: any) {
        showMessage('error', error.message);
    }
  };

  // FIX: Replaced incorrect error handling with a try-catch block
  // The API service throws an error on failure, so we must catch it.
  const handleUpdateOperator = async (id: string, updates: Partial<Operator>) => {
    try {
      await api.org.updateOperator(id, updates);
      onRefresh();
    } catch (error: any) {
      showMessage('error', error.message);
    }
  };

  // FIX: Replaced incorrect error handling with a try-catch block.
  // The API service returns void on success and throws an error on failure.
  const confirmDelete = async () => {
    if (!deleteId) return;
    try {
      await (deleteId.type === 'shifts' ? api.org.deleteShift(deleteId.id) : api.org.deleteOperator(deleteId.id));
      showMessage('success', 'Item deleted');
      onRefresh();
    } catch (error: any) {
      showMessage('error', error.message);
    }
    setDeleteId(null);
  };
  
  // Handlers for new sections
  const handleAddCategory = async (name: string) => {
    try {
        const data = await api.org.createSampleCategory(name);
        if (data) setSampleCategories(prev => [...prev, data].sort((a,b) => a.name.localeCompare(b.name)));
    } catch (e: any) { showMessage('error', e.message); }
  };
  
  const handleDeleteCategory = async (id: string) => {
    setSampleCategories(prev => prev.filter(c => c.id !== id));
    try {
      await api.org.deleteSampleCategory(id);
    } catch (e: any) { showMessage('error', e.message); onRefresh(); }
  };
  
  const handleAddProductType = async (name: string) => {
    try {
        const data = await api.org.createProductType(name);
        if (data) setProductTypes(prev => [...prev, data].sort((a,b) => a.name.localeCompare(b.name)));
    } catch (e: any) { showMessage('error', e.message); }
  };

  const handleDeleteProductType = async (id: string) => {
    setProductTypes(prev => prev.filter(pt => pt.id !== id));
    try {
      await api.org.deleteProductType(id);
    } catch (e: any) { showMessage('error', e.message); onRefresh(); }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
      <div className="space-y-8">
          {/* Shifts Section */}
          <div>
            <h3 className="text-lg font-bold text-gray-800 mb-3 flex items-center gap-2">
              <Clock size={20} className="text-cement-600" /> Shifts
            </h3>
            <div className="bg-white border rounded-lg overflow-hidden">
              <div className="p-3 bg-gray-50 border-b flex gap-2">
                <input className="border rounded px-2 py-1 text-sm w-20" placeholder="Code (1)" value={newShift.code} onChange={e => setNewShift({ ...newShift, code: e.target.value })} />
                <input className="border rounded px-2 py-1 text-sm flex-1" placeholder="Name (Morning)" value={newShift.name} onChange={e => setNewShift({ ...newShift, name: e.target.value })} />
                <input className="border rounded px-2 py-1 text-sm w-24" type="time" value={newShift.start_time} onChange={e => setNewShift({ ...newShift, start_time: e.target.value })} />
                <input className="border rounded px-2 py-1 text-sm w-24" type="time" value={newShift.end_time} onChange={e => setNewShift({ ...newShift, end_time: e.target.value })} />
                <button onClick={handleAddShift} className="bg-cement-800 text-white px-3 py-1 rounded text-sm"><Plus size={16} /></button>
              </div>
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 border-b">
                  <tr>
                    <th className="p-3">Code</th>
                    <th className="p-3">Name</th>
                    <th className="p-3">Time</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {shifts.map(s => (
                    <tr key={s.id} className="hover:bg-gray-50">
                      <td className="p-3 font-mono text-xs">{s.code}</td>
                      <td className="p-3 font-medium">{s.name}</td>
                      <td className="p-3 text-gray-500">{s.start_time} - {s.end_time}</td>
                      <td className="p-3 text-right">
                        <button onClick={() => setDeleteId({ type: 'shifts', id: s.id })} className="text-gray-400 hover:text-red-500"><Trash2 size={16} /></button>
                      </td>
                    </tr>
                  ))}
                  {shifts.length === 0 && <tr><td colSpan={4} className="p-4 text-center text-gray-400">No shifts defined.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          {/* Operators Section */}
          <div>
            <h3 className="text-lg font-bold text-gray-800 mb-3 flex items-center gap-2">
              <Users size={20} className="text-cement-600" /> Operators
            </h3>
            <div className="bg-white border rounded-lg overflow-hidden">
              <div className="p-3 bg-gray-50 border-b flex gap-2">
                <input className="border rounded px-2 py-1 text-sm w-32" placeholder="Emp ID" value={newOperator.employee_code} onChange={e => setNewOperator({ ...newOperator, employee_code: e.target.value })} />
                <input className="border rounded px-2 py-1 text-sm flex-1" placeholder="Full Name" value={newOperator.name} onChange={e => setNewOperator({ ...newOperator, name: e.target.value })} />
                <button onClick={handleAddOperator} className="bg-cement-800 text-white px-3 py-1 rounded text-sm"><Plus size={16} /></button>
              </div>
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 border-b">
                  <tr>
                    <th className="p-3">ID</th>
                    <th className="p-3">Name</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {operators.map(op => (
                    <tr key={op.id} className="hover:bg-gray-50">
                      <td className="p-3 font-mono text-xs">{op.employee_code}</td>
                      <td className="p-3 font-medium">{op.name}</td>
                      <td className="p-3">
                        <button
                          onClick={() => handleUpdateOperator(op.id, { is_active: !op.is_active })}
                          className={`text-xs px-2 py-1 rounded-full border ${op.is_active ? 'bg-green-50 border-green-200 text-green-700' : 'bg-gray-100 border-gray-200 text-gray-500'}`}
                        >
                          {op.is_active ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="p-3 text-right">
                        <button onClick={() => setDeleteId({ type: 'operators', id: op.id })} className="text-gray-400 hover:text-red-500"><Trash2 size={16} /></button>
                      </td>
                    </tr>
                  ))}
                  {operators.length === 0 && <tr><td colSpan={4} className="p-4 text-center text-gray-400">No operators defined.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
      </div>
      <div className="space-y-8">
          <ManagementList title="Sample Categories" icon={Tag} items={sampleCategories} onAdd={handleAddCategory} onDelete={handleDeleteCategory} />
          <ManagementList title="Cement Product Types" icon={Box} items={productTypes} onAdd={handleAddProductType} onDelete={handleDeleteProductType} />
      </div>

      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
          <div className="bg-white rounded-lg shadow-xl p-6 w-96 border border-gray-200">
            <h3 className="text-lg font-bold text-red-600 mb-2">Confirm Deletion</h3>
            <p className="text-gray-600 text-sm mb-6">Are you sure you want to delete this item? This action cannot be undone.</p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setDeleteId(null)} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-md text-sm font-medium">Cancel</button>
              <button onClick={confirmDelete} className="px-4 py-2 bg-red-600 text-white hover:bg-red-700 rounded-md text-sm font-medium">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};