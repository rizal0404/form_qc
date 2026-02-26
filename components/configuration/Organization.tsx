
import React, { useState } from 'react';
import { Clock, Users, Plus, Trash2, Tag, Box, Edit2, X, Lock } from 'lucide-react';
import { api } from '../../services/apiProvider';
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
  dataEntryActive?: boolean;
  onToggleDataEntry?: (status: boolean) => void;
}

const ManagementList: React.FC<{
  title: string;
  icon: React.ElementType;
  items: { id: string, name: string }[];
  onAdd: (name: string) => Promise<any>;
  onEdit: (item: { id: string, name: string }) => void;
  onDeleteRequest: (id: string) => void;
}> = ({ title, icon: Icon, items, onAdd, onEdit, onDeleteRequest }) => {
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
      <h3 className="text-lg font-bold text-gray-800 dark:text-white mb-3 flex items-center gap-2 transition-colors">
        <Icon size={20} className="text-cement-600 dark:text-cement-400" /> {title}
      </h3>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-lg overflow-hidden transition-colors shadow-sm">
        <div className="p-3 bg-gray-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-white/10 flex gap-2 transition-colors">
          <input className="border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-sm flex-1 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-1 focus:ring-blue-500 transition-colors" placeholder={`New ${title.slice(0, -1)}...`} value={name} onChange={e => setName(e.target.value)} />
          <button onClick={handleAdd} className="bg-cement-800 dark:bg-cement-700 text-white px-3 py-1 rounded text-sm hover:bg-cement-700 dark:hover:bg-cement-600 transition-colors"><Plus size={16} /></button>
        </div>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
          {items.map(item => (
            <li key={item.id} className="p-3 flex justify-between items-center text-sm hover:bg-gray-50 dark:hover:bg-white/5 transition-colors group">
              <span className="text-slate-700 dark:text-slate-200">{item.name}</span>
              <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-all">
                <button onClick={() => onEdit(item)} className="text-gray-400 hover:text-blue-500 dark:hover:text-blue-400 transition-colors"><Edit2 size={16} /></button>
                <button onClick={() => onDeleteRequest(item.id)} className="text-gray-400 hover:text-red-500 dark:hover:text-red-400 transition-colors"><Trash2 size={16} /></button>
              </div>
            </li>
          ))}
          {items.length === 0 && <li className="p-4 text-center text-gray-400 dark:text-slate-500 text-xs italic">No items defined.</li>}
        </ul>
      </div>
    </div>
  );
};


export const Organization: React.FC<Props> = ({
  shifts, operators, sampleCategories, setSampleCategories, productTypes, setProductTypes, onRefresh, showMessage,
  dataEntryActive = true, onToggleDataEntry
}) => {
  const [newShift, setNewShift] = useState<Partial<Shift>>({ name: '', code: '', start_time: '07:00', end_time: '15:00' });
  const [newOperator, setNewOperator] = useState<Partial<Operator>>({ name: '', employee_code: '', is_active: true });

  // State for Delete Confirmation
  const [deleteData, setDeleteData] = useState<{ type: 'shifts' | 'operators' | 'categories' | 'product_types', id: string } | null>(null);

  // State for Editing
  const [editModal, setEditModal] = useState<{
    isOpen: boolean;
    type: 'shift' | 'operator' | 'category' | 'product_type';
    data: any;
  }>({ isOpen: false, type: 'shift', data: null });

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

  const handleToggleOperatorStatus = async (id: string, currentStatus: boolean) => {
    try {
      await api.org.updateOperator(id, { is_active: !currentStatus });
      onRefresh();
    } catch (error: any) {
      showMessage('error', error.message);
    }
  };

  const confirmDelete = async () => {
    if (!deleteData) return;
    try {
      if (deleteData.type === 'shifts') await api.org.deleteShift(deleteData.id);
      if (deleteData.type === 'operators') await api.org.deleteOperator(deleteData.id);
      if (deleteData.type === 'categories') await api.org.deleteSampleCategory(deleteData.id);
      if (deleteData.type === 'product_types') await api.org.deleteProductType(deleteData.id);

      showMessage('success', 'Item deleted');

      // Update local state for simpler lists to feel snappier, then refresh all
      if (deleteData.type === 'categories') setSampleCategories(prev => prev.filter(c => c.id !== deleteData.id));
      if (deleteData.type === 'product_types') setProductTypes(prev => prev.filter(p => p.id !== deleteData.id));

      onRefresh();
    } catch (error: any) {
      showMessage('error', error.message);
    }
    setDeleteData(null);
  };

  const handleSaveEdit = async () => {
    const { type, data } = editModal;
    try {
      if (type === 'shift') await api.org.updateShift(data.id, data);
      if (type === 'operator') await api.org.updateOperator(data.id, data);
      if (type === 'category') await api.org.updateSampleCategory(data.id, data.name);
      if (type === 'product_type') await api.org.updateProductType(data.id, data.name);

      showMessage('success', 'Item updated successfully');
      onRefresh();
      setEditModal({ ...editModal, isOpen: false });
    } catch (e: any) {
      showMessage('error', `Update failed: ${e.message}`);
    }
  };

  const openEdit = (type: 'shift' | 'operator' | 'category' | 'product_type', item: any) => {
    setEditModal({ isOpen: true, type, data: { ...item } });
  };

  // Handlers for ManagementList Add
  const handleAddCategory = async (name: string) => {
    const data = await api.org.createSampleCategory(name);
    if (data) setSampleCategories(prev => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)));
    return data;
  };

  const handleAddProductType = async (name: string) => {
    const data = await api.org.createProductType(name);
    if (data) setProductTypes(prev => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)));
    return data;
  };

  return (
    <div className="space-y-6">
      {onToggleDataEntry && (
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-white/10 shadow-sm flex items-center justify-between transition-colors">
          <div>
            <h3 className="text-lg font-bold text-gray-800 dark:text-white flex items-center gap-2 transition-colors">
              <Lock size={20} className={dataEntryActive ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"} />
              Data Entry Control
            </h3>
            <p className="text-sm text-gray-500 dark:text-slate-400 transition-colors">
              {dataEntryActive
                ? "Active: Users can edit and save data in the Spreadsheet View."
                : "Inactive: Data entry is disabled. Spreadsheet View is read-only for everyone."}
            </p>
          </div>
          <div className="relative inline-block w-12 mr-2 align-middle select-none transition duration-200 ease-in">
            <input
              type="checkbox"
              name="toggle"
              id="toggle"
              className="toggle-checkbox absolute block w-6 h-6 rounded-full bg-white border-4 appearance-none cursor-pointer transition-all duration-300 ease-in-out"
              style={{ right: dataEntryActive ? '0' : '50%', borderColor: dataEntryActive ? '#10B981' : '#E5E7EB' }}
              checked={dataEntryActive}
              onChange={(e) => onToggleDataEntry(e.target.checked)}
            />
            <label
              htmlFor="toggle"
              className={`toggle-label block overflow-hidden h-6 rounded-full cursor-pointer transition-colors ${dataEntryActive ? 'bg-green-400' : 'bg-gray-300 dark:bg-slate-700'}`}
            ></label>
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 relative">
        <div className="space-y-8">
          {/* Shifts Section */}
          <div>
            <h3 className="text-lg font-bold text-gray-800 dark:text-white mb-3 flex items-center gap-2 transition-colors">
              <Clock size={20} className="text-cement-600 dark:text-cement-400" /> Shifts
            </h3>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-lg overflow-hidden transition-colors shadow-sm">
              <div className="p-3 bg-gray-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-white/10 flex gap-2 transition-colors">
                <input className="border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-sm w-20 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none transition-colors" placeholder="Code (1)" value={newShift.code} onChange={e => setNewShift({ ...newShift, code: e.target.value })} />
                <input className="border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-sm flex-1 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none transition-colors" placeholder="Name (Morning)" value={newShift.name} onChange={e => setNewShift({ ...newShift, name: e.target.value })} />
                <input className="border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-sm w-24 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none transition-colors" type="time" value={newShift.start_time} onChange={e => setNewShift({ ...newShift, start_time: e.target.value })} />
                <input className="border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-sm w-24 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none transition-colors" type="time" value={newShift.end_time} onChange={e => setNewShift({ ...newShift, end_time: e.target.value })} />
                <button onClick={handleAddShift} className="bg-cement-800 dark:bg-cement-700 text-white px-3 py-1 rounded text-sm hover:bg-cement-700 dark:hover:bg-cement-600 transition-colors"><Plus size={16} /></button>
              </div>
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 transition-colors">
                  <tr>
                    <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs">Code</th>
                    <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs">Name</th>
                    <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs">Time</th>
                    <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {shifts.map(s => (
                    <tr key={s.id} className="hover:bg-gray-50 dark:hover:bg-white/5 group transition-colors">
                      <td className="p-3 font-mono text-xs text-slate-600 dark:text-slate-400">{s.code}</td>
                      <td className="p-3 font-medium text-slate-800 dark:text-slate-200">{s.name}</td>
                      <td className="p-3 text-gray-500 dark:text-slate-400">{s.start_time} - {s.end_time}</td>
                      <td className="p-3 text-right">
                        <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-all">
                          <button onClick={() => openEdit('shift', s)} className="text-gray-400 hover:text-blue-500 dark:hover:text-blue-400 transition-colors"><Edit2 size={16} /></button>
                          <button onClick={() => setDeleteData({ type: 'shifts', id: s.id })} className="text-gray-400 hover:text-red-500 dark:hover:text-red-400 transition-colors"><Trash2 size={16} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {shifts.length === 0 && <tr><td colSpan={4} className="p-4 text-center text-gray-400 dark:text-slate-500 text-xs italic">No shifts defined.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          {/* Operators Section */}
          <div>
            <h3 className="text-lg font-bold text-gray-800 dark:text-white mb-3 flex items-center gap-2 transition-colors">
              <Users size={20} className="text-cement-600 dark:text-cement-400" /> Operators
            </h3>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-lg overflow-hidden transition-colors shadow-sm">
              <div className="p-3 bg-gray-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-white/10 flex gap-2 transition-colors">
                <input className="border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-sm w-32 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none transition-colors" placeholder="Emp ID" value={newOperator.employee_code} onChange={e => setNewOperator({ ...newOperator, employee_code: e.target.value })} />
                <input className="border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-sm flex-1 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none transition-colors" placeholder="Full Name" value={newOperator.name} onChange={e => setNewOperator({ ...newOperator, name: e.target.value })} />
                <button onClick={handleAddOperator} className="bg-cement-800 dark:bg-cement-700 text-white px-3 py-1 rounded text-sm hover:bg-cement-700 dark:hover:bg-cement-600 transition-colors"><Plus size={16} /></button>
              </div>
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 transition-colors">
                  <tr>
                    <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs">ID</th>
                    <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs">Name</th>
                    <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs">Status</th>
                    <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {operators.map(op => (
                    <tr key={op.id} className="hover:bg-gray-50 dark:hover:bg-white/5 group transition-colors">
                      <td className="p-3 font-mono text-xs text-slate-600 dark:text-slate-400">{op.employee_code}</td>
                      <td className="p-3 font-medium text-slate-800 dark:text-slate-200">{op.name}</td>
                      <td className="p-3">
                        <button
                          onClick={() => handleToggleOperatorStatus(op.id, op.is_active)}
                          className={`text-xs px-2 py-1 rounded-full border transition-colors ${op.is_active ? 'bg-green-50 dark:bg-green-900/30 border-green-200 dark:border-green-800 text-green-700 dark:text-green-400' : 'bg-gray-100 dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-500 dark:text-slate-400'}`}
                        >
                          {op.is_active ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-all">
                          <button onClick={() => openEdit('operator', op)} className="text-gray-400 hover:text-blue-500 dark:hover:text-blue-400 transition-colors"><Edit2 size={16} /></button>
                          <button onClick={() => setDeleteData({ type: 'operators', id: op.id })} className="text-gray-400 hover:text-red-500 dark:hover:text-red-400 transition-colors"><Trash2 size={16} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {operators.length === 0 && <tr><td colSpan={4} className="p-4 text-center text-gray-400 dark:text-slate-500 text-xs italic">No operators defined.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <div className="space-y-8">
          <ManagementList
            title="Sample Categories"
            icon={Tag}
            items={sampleCategories}
            onAdd={handleAddCategory}
            onEdit={(item) => openEdit('category', item)}
            onDeleteRequest={(id) => setDeleteData({ type: 'categories', id })}
          />
          <ManagementList
            title="Cement Product Types"
            icon={Box}
            items={productTypes}
            onAdd={handleAddProductType}
            onEdit={(item) => openEdit('product_type', item)}
            onDeleteRequest={(id) => setDeleteData({ type: 'product_types', id })}
          />
        </div>

        {/* Delete Confirmation Modal */}
        {deleteData && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 dark:bg-black/60 backdrop-blur-[2px] transition-all">
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl p-6 w-96 border border-slate-200 dark:border-white/10 animate-zoom-in transition-colors">
              <h3 className="text-lg font-bold text-red-600 dark:text-red-400 mb-2 transition-colors">Confirm Deletion</h3>
              <p className="text-gray-600 dark:text-slate-400 text-sm mb-6 transition-colors">Are you sure you want to delete this item? This action cannot be undone.</p>
              <div className="flex justify-end gap-3">
                <button onClick={() => setDeleteData(null)} className="px-4 py-2 text-gray-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-sm font-bold transition-colors">Cancel</button>
                <button onClick={confirmDelete} className="px-4 py-2 bg-red-600 text-white hover:bg-red-700 rounded-xl text-sm font-bold transition-colors shadow-lg shadow-red-200/20">Delete</button>
              </div>
            </div>
          </div>
        )}

        {/* Edit Modal */}
        {editModal.isOpen && editModal.data && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 dark:bg-black/60 backdrop-blur-[2px] transition-all">
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl p-6 w-96 border border-slate-200 dark:border-white/10 animate-zoom-in transition-colors">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-bold text-gray-800 dark:text-white transition-colors">Edit Item</h3>
                <button onClick={() => setEditModal({ ...editModal, isOpen: false })} className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"><X size={18} className="text-gray-400 dark:text-slate-500" /></button>
              </div>

              <div className="space-y-4 mb-6">
                {editModal.type === 'shift' && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 dark:text-slate-400 mb-1 uppercase tracking-wider">Code</label>
                      <input className="w-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white p-2 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/50 transition-colors" value={editModal.data.code} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, code: e.target.value } })} />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 dark:text-slate-400 mb-1 uppercase tracking-wider">Shift Name</label>
                      <input className="w-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white p-2 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/50 transition-colors" value={editModal.data.name} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, name: e.target.value } })} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-gray-500 dark:text-slate-400 mb-1 uppercase tracking-wider">Start Time</label>
                        <input type="time" className="w-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white p-2 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/50 transition-colors" value={editModal.data.start_time} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, start_time: e.target.value } })} />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-500 dark:text-slate-400 mb-1 uppercase tracking-wider">End Time</label>
                        <input type="time" className="w-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white p-2 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/50 transition-colors" value={editModal.data.end_time} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, end_time: e.target.value } })} />
                      </div>
                    </div>
                  </>
                )}

                {editModal.type === 'operator' && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 dark:text-slate-400 mb-1 uppercase tracking-wider">Employee ID</label>
                      <input className="w-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white p-2 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/50 transition-colors" value={editModal.data.employee_code || ''} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, employee_code: e.target.value } })} />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 dark:text-slate-400 mb-1 uppercase tracking-wider">Full Name</label>
                      <input className="w-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white p-2 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/50 transition-colors" value={editModal.data.name} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, name: e.target.value } })} />
                    </div>
                  </>
                )}

                {(editModal.type === 'category' || editModal.type === 'product_type') && (
                  <div>
                    <label className="block text-xs font-bold text-gray-500 dark:text-slate-400 mb-1 uppercase tracking-wider">Name</label>
                    <input className="w-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white p-2 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/50 transition-colors" value={editModal.data.name} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, name: e.target.value } })} autoFocus />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3">
                <button onClick={() => setEditModal({ ...editModal, isOpen: false })} className="px-4 py-2 text-gray-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-sm font-bold transition-colors">Cancel</button>
                <button onClick={handleSaveEdit} className="px-5 py-2 bg-blue-600 text-white hover:bg-blue-500 rounded-xl text-sm font-bold transition-colors shadow-lg shadow-blue-200/20 dark:shadow-blue-900/40">Save Changes</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
