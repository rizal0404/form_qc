
import React, { useEffect, useState } from 'react';
import { UserCog, Shield, AlertTriangle, User, Plus, X, Loader2, Factory, CheckSquare, Square, FlaskConical, Clock, History } from 'lucide-react';
import { api } from '../../services/api';
import { UserProfile, UserRole, Plant, ParameterCategory, UserLoginRecord } from '../../types';

interface Props {
    onRefresh: () => void;
    showMessage: (type: 'success' | 'error', text: string) => void;
}

export const UserManagement: React.FC<Props> = ({ onRefresh, showMessage }) => {
    const [users, setUsers] = useState<UserProfile[]>([]);
    const [plants, setPlants] = useState<Plant[]>([]);
    const [loading, setLoading] = useState(false);
    const [currentUserId, setCurrentUserId] = useState<string>('');

    // Add User Modal State
    const [isAddUserOpen, setIsAddUserOpen] = useState(false);
    const [newUser, setNewUser] = useState({ email: '', password: '', full_name: '', role: 'operator' as UserRole });
    const [isCreating, setIsCreating] = useState(false);

    // Access Management Modal
    const [editingAccessUser, setEditingAccessUser] = useState<UserProfile | null>(null);
    const [selectedPlants, setSelectedPlants] = useState<string[]>([]);

    // Category Access Modal (for analysts)
    const [editingCategoryUser, setEditingCategoryUser] = useState<UserProfile | null>(null);
    const [selectedCategories, setSelectedCategories] = useState<ParameterCategory[]>([]);
    const availableCategories: ParameterCategory[] = ['XRF', 'Manual', 'Production', 'Calculated'];

    // Login History Modal
    const [historyUser, setHistoryUser] = useState<UserProfile | null>(null);
    const [loginHistory, setLoginHistory] = useState<UserLoginRecord[]>([]);
    const [loadingHistory, setLoadingHistory] = useState(false);

    useEffect(() => {
        fetchUsersAndPlants();
        api.auth.getSession().then(({ data }) => {
            if (data.session?.user) setCurrentUserId(data.session.user.id);
        });
    }, []);

    const fetchUsersAndPlants = async () => {
        setLoading(true);
        try {
            const [u, p] = await Promise.all([
                api.users.getAll(),
                api.plants.getAll()
            ]);
            setUsers(u || []);
            setPlants(p || []);
        } catch (e: any) {
            if (e.message?.includes('infinite recursion')) {
                console.error("DATABASE CONFIG ERROR: Infinite recursion detected in RLS policies.");
                showMessage('error', 'Database Error: Infinite recursion in policies. Please run the fixed SQL script from README.md.');
            } else {
                showMessage('error', 'Failed to load users: ' + e.message);
            }
        } finally {
            setLoading(false);
        }
    };

    const handleRoleChange = async (userId: string, newRole: UserRole) => {
        if (userId === currentUserId && newRole !== 'admin') {
            if (!window.confirm("Warning: You are about to remove your own Admin privileges. You will lose access to this page immediately. Continue?")) {
                return;
            }
        }

        try {
            await api.users.updateRole(userId, newRole);
            setUsers(prev => prev.map(u => u.id === userId ? { ...u, role: newRole } : u));
            showMessage('success', 'User role updated successfully');
        } catch (e: any) {
            showMessage('error', 'Failed to update role: ' + e.message);
            fetchUsersAndPlants();
        }
    };

    const handleAddUser = async () => {
        if (!newUser.email || !newUser.password || !newUser.full_name) {
            showMessage('error', 'Please fill in all required fields');
            return;
        }

        setIsCreating(true);
        try {
            const { data, error } = await api.auth.signUp(newUser.email, newUser.password, {
                data: { full_name: newUser.full_name }
            });

            if (error) throw error;

            if (data.user) {
                if (newUser.role !== 'guest') {
                    await api.users.updateRole(data.user.id, newUser.role);
                }
                // Initialize with empty plants access if not admin
                if (newUser.role !== 'admin') {
                    await api.users.updateAccess(data.user.id, { plants: [] });
                }

                showMessage('success', 'User created successfully! (Verification email sent)');
                setNewUser({ email: '', password: '', full_name: '', role: 'operator' });
                setIsAddUserOpen(false);
                fetchUsersAndPlants();
            }
        } catch (e: any) {
            showMessage('error', e.message);
        } finally {
            setIsCreating(false);
        }
    };

    const openAccessModal = (user: UserProfile) => {
        setEditingAccessUser(user);
        const currentPlants = user.access_rules?.plants || [];
        setSelectedPlants(currentPlants);
    };

    const togglePlantSelection = (plantId: string) => {
        if (selectedPlants.includes(plantId)) {
            setSelectedPlants(prev => prev.filter(id => id !== plantId));
        } else {
            setSelectedPlants(prev => [...prev, plantId]);
        }
    };

    const saveAccessRules = async () => {
        if (!editingAccessUser) return;
        try {
            const rules = { ...editingAccessUser.access_rules, plants: selectedPlants };
            await api.users.updateAccess(editingAccessUser.id, rules);

            setUsers(prev => prev.map(u => u.id === editingAccessUser.id ? { ...u, access_rules: rules } : u));
            showMessage('success', 'Access rules updated.');
            setEditingAccessUser(null);
        } catch (e: any) {
            showMessage('error', e.message);
        }
    };

    const getRoleBadgeColor = (role: UserRole) => {
        switch (role) {
            case 'admin': return 'bg-purple-100 text-purple-700 border-purple-200';
            case 'operator': return 'bg-emerald-100 text-emerald-700 border-emerald-200';
            case 'analyst': return 'bg-blue-100 text-blue-700 border-blue-200';
            default: return 'bg-gray-100 text-gray-600 border-gray-200';
        }
    };

    // Format relative time (e.g., "2 hours ago")
    const formatRelativeTime = (dateString?: string) => {
        if (!dateString) return 'Never';
        const date = new Date(dateString);
        const now = new Date();
        const diffMs = now.getTime() - date.getTime();
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMs / 3600000);
        const diffDays = Math.floor(diffMs / 86400000);

        if (diffMins < 1) return 'Just now';
        if (diffMins < 60) return `${diffMins}m ago`;
        if (diffHours < 24) return `${diffHours}h ago`;
        if (diffDays < 7) return `${diffDays}d ago`;
        return date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    };

    // Open login history modal
    const openHistoryModal = async (user: UserProfile) => {
        setHistoryUser(user);
        setLoadingHistory(true);
        try {
            const history = await api.users.getLoginHistory(user.id);
            setLoginHistory(history || []);
        } catch (e: any) {
            showMessage('error', 'Failed to load login history: ' + e.message);
            setLoginHistory([]);
        } finally {
            setLoadingHistory(false);
        }
    };

    const openCategoryModal = (user: UserProfile) => {
        setEditingCategoryUser(user);
        const currentCategories = (user.access_rules?.allowed_categories || []) as ParameterCategory[];
        setSelectedCategories(currentCategories);
    };

    const toggleCategorySelection = (category: ParameterCategory) => {
        if (selectedCategories.includes(category)) {
            setSelectedCategories(prev => prev.filter(c => c !== category));
        } else {
            setSelectedCategories(prev => [...prev, category]);
        }
    };

    const saveCategoryAccess = async () => {
        if (!editingCategoryUser) return;
        try {
            const rules = { ...editingCategoryUser.access_rules, allowed_categories: selectedCategories };
            await api.users.updateAccess(editingCategoryUser.id, rules);

            setUsers(prev => prev.map(u => u.id === editingCategoryUser.id ? { ...u, access_rules: rules } : u));
            showMessage('success', 'Category access updated.');
            setEditingCategoryUser(null);
        } catch (e: any) {
            showMessage('error', e.message);
        }
    };

    return (
        <div className="space-y-6 animate-fade-in-up">
            <div className="flex justify-between items-start mb-6">
                <div>
                    <h3 className="text-lg font-bold text-gray-800 mb-2 flex items-center gap-2">
                        <UserCog size={20} className="text-cement-600" /> Registered Users
                    </h3>
                    <p className="text-sm text-gray-500">
                        Manage roles and granular plant access for application users.
                    </p>
                </div>
                <button
                    onClick={() => setIsAddUserOpen(true)}
                    className="bg-cement-800 text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-cement-900 transition-colors shadow-sm"
                >
                    <Plus size={16} /> Add New User
                </button>
            </div>

            <div className="bg-white border rounded-lg overflow-hidden shadow-sm">
                <table className="w-full text-sm text-left">
                    <thead className="bg-gray-50 border-b">
                        <tr>
                            <th className="p-4 font-bold text-gray-600">Full Name / Identifier</th>
                            <th className="p-4 font-bold text-gray-600">Role</th>
                            <th className="p-4 font-bold text-gray-600">Last Login</th>
                            <th className="p-4 font-bold text-gray-600">Scope Access</th>
                            <th className="p-4 font-bold text-gray-600 text-right">Action</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {loading && (
                            <tr><td colSpan={5} className="p-8 text-center text-gray-400">Loading users...</td></tr>
                        )}
                        {!loading && users.map(user => (
                            <tr key={user.id} className={`hover:bg-gray-50 ${user.id === currentUserId ? 'bg-blue-50/50' : ''}`}>
                                <td className="p-4">
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center text-gray-500">
                                            <User size={16} />
                                        </div>
                                        <div>
                                            <div className="font-bold text-gray-800 flex items-center gap-2">
                                                {user.full_name || 'Unnamed User'}
                                                {user.id === currentUserId && <span className="text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded font-bold">YOU</span>}
                                            </div>
                                            <div className="text-xs text-gray-400 font-mono mt-0.5">{user.id.slice(0, 8)}...</div>
                                        </div>
                                    </div>
                                </td>
                                <td className="p-4">
                                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold border uppercase flex items-center w-fit gap-1.5 ${getRoleBadgeColor(user.role)}`}>
                                        {user.role === 'admin' && <Shield size={10} />}
                                        {user.role}
                                    </span>
                                </td>
                                <td className="p-4">
                                    <div className="flex items-center gap-2 text-xs text-gray-500">
                                        <Clock size={12} className="text-gray-400" />
                                        {formatRelativeTime(user.last_sign_in_at)}
                                    </div>
                                </td>
                                <td className="p-4">
                                    {user.role === 'admin' ? (
                                        <span className="text-xs text-gray-400 italic">Full System Access</span>
                                    ) : (
                                        <div className="flex flex-wrap gap-1">
                                            {(user.access_rules?.plants || []).length === 0 ? (
                                                <span className="text-xs text-red-500 font-bold bg-red-50 px-2 py-1 rounded">No Plants Assigned</span>
                                            ) : (
                                                user.access_rules?.plants?.includes('*')
                                                    ? <span className="text-xs bg-blue-50 text-blue-600 px-2 py-1 rounded font-bold">All Plants</span>
                                                    : user.access_rules?.plants?.map(pid => {
                                                        const pName = plants.find(p => p.id === pid)?.name || 'Unknown';
                                                        return <span key={pid} className="text-[10px] bg-gray-100 border px-1.5 py-0.5 rounded">{pName}</span>
                                                    })
                                            )}
                                            {/* Show category access for analysts */}
                                            {user.role === 'analyst' && (user.access_rules?.allowed_categories || []).length > 0 && (
                                                <>
                                                    <span className="text-[10px] text-gray-400 mx-1">|</span>
                                                    {user.access_rules?.allowed_categories?.map(cat => (
                                                        <span key={cat} className="text-[10px] bg-blue-50 text-blue-600 border border-blue-200 px-1.5 py-0.5 rounded">{cat}</span>
                                                    ))}
                                                </>
                                            )}
                                        </div>
                                    )}
                                </td>
                                <td className="p-4 text-right">
                                    <div className="flex justify-end gap-2 items-center">
                                        <select
                                            value={user.role}
                                            onChange={(e) => handleRoleChange(user.id, e.target.value as UserRole)}
                                            className="border border-gray-300 rounded-lg px-2 py-1 text-xs bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                                        >
                                            <option value="guest">Guest</option>
                                            <option value="analyst">Analyst</option>
                                            <option value="operator">Operator</option>
                                            <option value="admin">Admin</option>
                                        </select>
                                        {user.role !== 'admin' && (
                                            <button
                                                onClick={() => openAccessModal(user)}
                                                className="p-1 text-blue-600 hover:bg-blue-50 rounded border border-blue-200"
                                                title="Manage Plant Access"
                                            >
                                                <Factory size={14} />
                                            </button>
                                        )}
                                        {user.role === 'analyst' && (
                                            <button
                                                onClick={() => openCategoryModal(user)}
                                                className="p-1 text-purple-600 hover:bg-purple-50 rounded border border-purple-200"
                                                title="Manage Category Access"
                                            >
                                                <FlaskConical size={14} />
                                            </button>
                                        )}
                                        <button
                                            onClick={() => openHistoryModal(user)}
                                            className="p-1 text-gray-600 hover:bg-gray-100 rounded border border-gray-200"
                                            title="View Login History"
                                        >
                                            <History size={14} />
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <div className="mt-6 bg-blue-50 border border-blue-100 rounded-lg p-4 flex gap-3">
                <AlertTriangle className="text-blue-500 flex-shrink-0" size={20} />
                <div className="text-sm text-blue-800">
                    <strong>Role Definitions:</strong>
                    <ul className="list-disc ml-4 mt-1 space-y-1 text-blue-700">
                        <li><strong>Guest:</strong> Can only view the Dashboard and Reports for assigned plants.</li>
                        <li><strong>Analyst:</strong> Can enter data for assigned categories. Data requires validation by Operator.</li>
                        <li><strong>Operator:</strong> Can view Dashboard, enter/edit Data, and validate Analyst entries for assigned plants.</li>
                        <li><strong>Admin:</strong> Full access to Configuration, User Management, and all Data features.</li>
                    </ul>
                </div>
            </div>

            {/* Access Rules Modal */}
            {editingAccessUser && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px]">
                    <div className="bg-white rounded-xl shadow-xl w-full max-w-sm p-6 animate-zoom-in">
                        <h3 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
                            <Factory size={18} className="text-blue-500" /> Plant Access
                        </h3>
                        <p className="text-sm text-gray-500 mb-4">
                            Select which plants <strong>{editingAccessUser.full_name}</strong> can access.
                        </p>

                        <div className="space-y-2 mb-6 max-h-60 overflow-y-auto">
                            <label className="flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors hover:bg-gray-50">
                                {selectedPlants.includes('*') ? <CheckSquare size={18} className="text-blue-600" /> : <Square size={18} className="text-gray-300" />}
                                <input type="checkbox" className="hidden" checked={selectedPlants.includes('*')} onChange={() => setSelectedPlants(selectedPlants.includes('*') ? [] : ['*'])} />
                                <span className="text-sm font-bold text-gray-700">All Plants (Global)</span>
                            </label>
                            {!selectedPlants.includes('*') && plants.map(plant => (
                                <label key={plant.id} className="flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors hover:bg-gray-50">
                                    {selectedPlants.includes(plant.id) ? <CheckSquare size={18} className="text-blue-600" /> : <Square size={18} className="text-gray-300" />}
                                    <input type="checkbox" className="hidden" checked={selectedPlants.includes(plant.id)} onChange={() => togglePlantSelection(plant.id)} />
                                    <span className="text-sm font-medium text-gray-700">{plant.name}</span>
                                </label>
                            ))}
                            {plants.length === 0 && <div className="text-center text-xs text-gray-400 italic">No plants defined in system.</div>}
                        </div>

                        <div className="flex justify-end gap-3">
                            <button onClick={() => setEditingAccessUser(null)} className="px-4 py-2 text-gray-500 hover:bg-gray-100 rounded-lg text-sm font-medium">Cancel</button>
                            <button onClick={saveAccessRules} className="px-4 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-lg text-sm font-medium">Save Access</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Add User Modal */}
            {isAddUserOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] animate-fade-in-up">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 overflow-hidden transform transition-all scale-100">
                        <div className="bg-slate-50 px-6 py-4 border-b border-gray-200 flex justify-between items-center">
                            <h3 className="text-lg font-bold text-gray-800">Add New User</h3>
                            <button onClick={() => setIsAddUserOpen(false)} className="text-gray-400 hover:text-gray-600 transition-colors">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-gray-500 mb-1.5 uppercase">Full Name</label>
                                <input
                                    type="text"
                                    className="w-full border border-gray-300 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                                    placeholder="e.g. John Doe"
                                    value={newUser.full_name}
                                    onChange={e => setNewUser({ ...newUser, full_name: e.target.value })}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-gray-500 mb-1.5 uppercase">Email Address</label>
                                <input
                                    type="email"
                                    className="w-full border border-gray-300 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                                    placeholder="e.g. john@cemlab.com"
                                    value={newUser.email}
                                    onChange={e => setNewUser({ ...newUser, email: e.target.value })}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-gray-500 mb-1.5 uppercase">Password</label>
                                <input
                                    type="password"
                                    className="w-full border border-gray-300 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                                    placeholder="Min. 6 characters"
                                    value={newUser.password}
                                    onChange={e => setNewUser({ ...newUser, password: e.target.value })}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-gray-500 mb-1.5 uppercase">Initial Role</label>
                                <select
                                    className="w-full border border-gray-300 rounded-xl px-4 py-2.5 bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                                    value={newUser.role}
                                    onChange={e => setNewUser({ ...newUser, role: e.target.value as UserRole })}
                                >
                                    <option value="guest">Guest</option>
                                    <option value="analyst">Analyst</option>
                                    <option value="operator">Operator</option>
                                    <option value="admin">Admin</option>
                                </select>
                            </div>
                        </div>

                        <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex justify-end gap-3">
                            <button
                                onClick={() => setIsAddUserOpen(false)}
                                className="px-4 py-2 text-gray-600 font-semibold hover:bg-gray-200 rounded-lg transition-colors text-sm"
                                disabled={isCreating}
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleAddUser}
                                disabled={isCreating}
                                className="bg-cement-800 text-white px-6 py-2 rounded-lg font-semibold hover:bg-cement-900 transition-colors shadow-lg shadow-gray-200 text-sm flex items-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                            >
                                {isCreating && <Loader2 size={16} className="animate-spin" />}
                                {isCreating ? 'Creating...' : 'Create User'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Category Access Modal (for Analysts) */}
            {editingCategoryUser && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px]">
                    <div className="bg-white rounded-xl shadow-xl w-full max-w-sm p-6 animate-zoom-in">
                        <h3 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
                            <FlaskConical size={18} className="text-purple-500" /> Category Access
                        </h3>
                        <p className="text-sm text-gray-500 mb-4">
                            Select which parameter categories <strong>{editingCategoryUser.full_name}</strong> can enter data for.
                        </p>

                        <div className="space-y-2 mb-6">
                            {availableCategories.map(category => (
                                <label key={category} className="flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors hover:bg-gray-50">
                                    {selectedCategories.includes(category) ? <CheckSquare size={18} className="text-purple-600" /> : <Square size={18} className="text-gray-300" />}
                                    <input type="checkbox" className="hidden" checked={selectedCategories.includes(category)} onChange={() => toggleCategorySelection(category)} />
                                    <span className="text-sm font-medium text-gray-700">{category}</span>
                                </label>
                            ))}
                        </div>

                        {selectedCategories.length === 0 && (
                            <div className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">
                                ⚠️ No categories selected. Analyst won't be able to enter any data.
                            </div>
                        )}

                        <div className="flex justify-end gap-3">
                            <button onClick={() => setEditingCategoryUser(null)} className="px-4 py-2 text-gray-500 hover:bg-gray-100 rounded-lg text-sm font-medium">Cancel</button>
                            <button onClick={saveCategoryAccess} className="px-4 py-2 bg-purple-600 text-white hover:bg-purple-700 rounded-lg text-sm font-medium">Save Categories</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Login History Modal */}
            {historyUser && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px]">
                    <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6 animate-zoom-in">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                                <History size={18} className="text-gray-600" /> Login History
                            </h3>
                            <button onClick={() => setHistoryUser(null)} className="text-gray-400 hover:text-gray-600">
                                <X size={20} />
                            </button>
                        </div>
                        <p className="text-sm text-gray-500 mb-4">
                            Recent login activity for <strong>{historyUser.full_name}</strong>
                        </p>

                        {loadingHistory ? (
                            <div className="flex items-center justify-center py-8 text-gray-400">
                                <Loader2 size={24} className="animate-spin mr-2" /> Loading...
                            </div>
                        ) : loginHistory.length === 0 ? (
                            <div className="text-center py-8 text-gray-400 text-sm">
                                No login history available yet.
                            </div>
                        ) : (
                            <div className="max-h-80 overflow-y-auto space-y-2">
                                {loginHistory.map(record => (
                                    <div key={record.id} className="p-3 border rounded-lg bg-gray-50 hover:bg-gray-100 transition-colors">
                                        <div className="flex items-center justify-between mb-1">
                                            <span className="text-sm font-bold text-gray-700">
                                                {new Date(record.signed_in_at).toLocaleString('id-ID', {
                                                    day: 'numeric',
                                                    month: 'short',
                                                    year: 'numeric',
                                                    hour: '2-digit',
                                                    minute: '2-digit'
                                                })}
                                            </span>
                                            <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-medium">
                                                {record.provider || 'email'}
                                            </span>
                                        </div>
                                        <div className="text-xs text-gray-500 space-y-0.5">
                                            {record.ip_address && record.ip_address !== 'unknown' && (
                                                <div>IP: <span className="font-mono">{record.ip_address}</span></div>
                                            )}
                                            {record.user_agent && record.user_agent !== 'unknown' && (
                                                <div className="truncate" title={record.user_agent}>
                                                    {record.user_agent.length > 60 ? record.user_agent.slice(0, 60) + '...' : record.user_agent}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        <div className="flex justify-end mt-4">
                            <button onClick={() => setHistoryUser(null)} className="px-4 py-2 bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg text-sm font-medium">
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
