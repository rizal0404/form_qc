
import React, { useEffect, useState } from 'react';
import { UserCog, Shield, AlertTriangle, User, Plus, X, Loader2, Factory, CheckSquare, Square, FlaskConical, Clock, History, Key, Search, Trash2 } from 'lucide-react';
import { api } from '../../services/apiProvider';
import { UserProfile, UserRole, Plant, ParameterCategory, UserLoginRecord, ProductionUnit, SubUnit, GranularPermissions } from '../../types';
import { PermissionConfigModal } from './PermissionConfigModal';

interface Props {
    onRefresh: () => void;
    showMessage: (type: 'success' | 'error', text: string) => void;
    currentUserProfile?: { id: string };
    onCurrentUserPermissionsUpdate?: () => Promise<void>;
}

export const UserManagement: React.FC<Props> = ({ onRefresh, showMessage, currentUserProfile, onCurrentUserPermissionsUpdate }) => {
    const [users, setUsers] = useState<UserProfile[]>([]);
    const [plants, setPlants] = useState<Plant[]>([]);
    const [units, setUnits] = useState<ProductionUnit[]>([]);
    const [subUnits, setSubUnits] = useState<SubUnit[]>([]);
    const [loading, setLoading] = useState(false);
    const [currentUserId, setCurrentUserId] = useState<string>('');

    // Granular Permission Modal
    const [permissionUser, setPermissionUser] = useState<UserProfile | null>(null);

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

    // Filter & Search State
    const [searchTerm, setSearchTerm] = useState('');
    const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all');

    // Login History Modal
    const [historyUser, setHistoryUser] = useState<UserProfile | null>(null);
    const [loginHistory, setLoginHistory] = useState<UserLoginRecord[]>([]);
    const [loadingHistory, setLoadingHistory] = useState(false);

    useEffect(() => {
        fetchUsersAndPlants();
        api.auth.getSession().then(({ data }) => {
            if (data.session?.user) setCurrentUserId(data.session.user.id);
        }).catch(() => {
            // In REST mode, try from localStorage
            try {
                const sessionStr = localStorage.getItem('cemlab_auth_session');
                if (sessionStr) {
                    const session = JSON.parse(sessionStr);
                    if (session?.user?.id) setCurrentUserId(session.user.id);
                }
            } catch { /* ignore */ }
        });
    }, []);

    const fetchUsersAndPlants = async () => {
        setLoading(true);
        try {
            const [u, p, un, su] = await Promise.all([
                api.users.getAll(),
                api.plants.getAll(),
                api.units.getAll(),
                api.subUnits.getAll()
            ]);
            setUsers(u || []);
            setPlants(p || []);
            setUnits(un || []);
            setSubUnits(su || []);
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
            const result = await api.auth.signUp(newUser.email, newUser.password, {
                data: { full_name: newUser.full_name }
            });

            if (result.error) throw new Error(typeof result.error === 'string' ? result.error : (result.error as any).message || 'Sign up failed');

            const userId = result.session?.user?.id;
            if (userId) {
                if (newUser.role !== 'guest') {
                    await api.users.updateRole(userId, newUser.role);
                }
                // Initialize with empty plants access if not admin
                if (newUser.role !== 'admin') {
                    await api.users.updateAccess(userId, { plants: [] });
                }

                showMessage('success', 'User created successfully!');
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
            case 'admin': return 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800';
            case 'manager': return 'bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800';
            case 'operator': return 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
            case 'analyst': return 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800';
            default: return 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-400 border-gray-200 dark:border-slate-700';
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
        const currentCategories = (user.access_rules?.permissions?.scope?.categories ?? user.access_rules?.allowed_categories ?? []) as ParameterCategory[];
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
            const existingRules = editingCategoryUser.access_rules;
            const permissions = existingRules?.permissions;
            const scope = permissions?.scope;
            const rules = {
                ...existingRules,
                allowed_categories: selectedCategories,
                ...(scope?.categories !== undefined && {
                    permissions: { ...permissions, scope: { ...scope, categories: selectedCategories } }
                })
            };
            await api.users.updateAccess(editingCategoryUser.id, rules);

            setUsers(prev => prev.map(u => u.id === editingCategoryUser.id ? { ...u, access_rules: rules } : u));
            showMessage('success', 'Category access updated.');
            setEditingCategoryUser(null);
        } catch (e: any) {
            showMessage('error', e.message);
        }
    };

    // Save granular permissions
    const saveGranularPermissions = async (userId: string, permissions: GranularPermissions) => {
        const user = users.find(u => u.id === userId);
        if (!user) return;

        try {
            const rules = {
                ...user.access_rules,
                // Update scope.plants to also update legacy plants for backward compatibility
                plants: permissions.scope?.plants ?? user.access_rules?.plants,
                permissions
            };
            await api.users.updateAccess(userId, rules);

            setUsers(prev => prev.map(u => u.id === userId ? { ...u, access_rules: rules } : u));

            // If updating current user's permissions, refresh their profile
            if (userId === currentUserProfile?.id && onCurrentUserPermissionsUpdate) {
                await onCurrentUserPermissionsUpdate();
            }

            showMessage('success', 'Granular permissions updated successfully.');
        } catch (e: any) {
            showMessage('error', 'Failed to save permissions: ' + e.message);
            throw e;
        }
    };

    const handleDeleteUser = async (user: UserProfile) => {
        if (!window.confirm(`Are you sure you want to delete user "${user.full_name}"? This action cannot be undone.`)) {
            return;
        }

        if (user.id === currentUserId) {
            showMessage('error', 'You cannot delete your own account.');
            return;
        }

        try {
            await api.users.delete(user.id);
            setUsers(prev => prev.filter(u => u.id !== user.id));
            showMessage('success', 'User deleted successfully.');
        } catch (e: any) {
            showMessage('error', 'Failed to delete user: ' + e.message);
        }
    };

    const filteredUsers = users.filter(user => {
        const matchesSearch = (user.full_name?.toLowerCase() || '').includes(searchTerm.toLowerCase()) ||
            (user.email?.toLowerCase() || '').includes(searchTerm.toLowerCase());
        const matchesRole = roleFilter === 'all' || user.role === roleFilter;
        return matchesSearch && matchesRole;
    });

    return (
        <div className="space-y-6 animate-fade-in-up transition-colors">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
                <div>
                    <h3 className="text-lg font-bold text-gray-800 dark:text-slate-100 mb-1 flex items-center gap-2 transition-colors">
                        <UserCog size={20} className="text-cement-600 dark:text-cement-400" /> User Management
                    </h3>
                    <p className="text-sm text-gray-500 dark:text-slate-400 transition-colors">
                        Manage system access, roles, and permissions.
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <button
                        onClick={() => setIsAddUserOpen(true)}
                        className="bg-cement-800 dark:bg-cement-700 text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-cement-900 dark:hover:bg-cement-600 transition-all shadow-sm"
                    >
                        <Plus size={16} /> Add New User
                    </button>
                </div>
            </div>

            {/* Filters & Search */}
            <div className="bg-white dark:bg-slate-900 p-4 rounded-lg border dark:border-slate-800 flex flex-col md:flex-row justify-between items-center gap-4 shadow-sm transition-colors">
                <div className="qc-config-section-switch flex flex-wrap items-center bg-gray-100 dark:bg-slate-800 rounded-lg p-1">
                    {['all', 'admin', 'manager', 'operator', 'analyst', 'guest'].map((role) => (
                        <button
                            key={role}
                            type="button"
                            aria-pressed={roleFilter === role}
                            onClick={() => setRoleFilter(role as UserRole | 'all')}
                            className={`px-3 py-1.5 rounded-md text-xs font-bold capitalize transition-all ${roleFilter === role
                                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                                : 'text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-300'
                                }`}
                        >
                            {role}
                        </button>
                    ))}
                </div>

                <div className="relative w-full md:w-64">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500" />
                    <input
                        type="text"
                        placeholder="Search users..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full pl-9 pr-4 py-2 bg-gray-50 dark:bg-slate-800 border-none rounded-lg text-sm text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/50 outline-none transition-colors"
                    />
                </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border dark:border-slate-800 rounded-lg overflow-hidden shadow-sm transition-colors">
                <table className="w-full text-sm text-left">
                    <thead className="bg-gray-50 dark:bg-slate-800/50 border-b dark:border-slate-800 transition-colors">
                        <tr>
                            <th className="p-4 font-bold text-gray-600 dark:text-slate-400">Full Name / Identifier</th>
                            <th className="p-4 font-bold text-gray-600 dark:text-slate-400">Role</th>
                            <th className="p-4 font-bold text-gray-600 dark:text-slate-400">Last Login</th>
                            <th className="p-4 font-bold text-gray-600 dark:text-slate-400">Scope Access</th>
                            <th className="p-4 font-bold text-gray-600 dark:text-slate-400 text-right">Action</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                        {loading ? (
                            <tr><td colSpan={5} className="p-8 text-center text-gray-400">Loading users...</td></tr>
                        ) : filteredUsers.length === 0 ? (
                            <tr><td colSpan={5} className="p-8 text-center text-gray-400 dark:text-slate-500">No users found matching your criteria.</td></tr>
                        ) : (
                            filteredUsers.map(user => (
                                <tr key={user.id} className={`hover:bg-gray-50 dark:hover:bg-slate-800/50 transition-colors ${user.id === currentUserId ? 'bg-blue-50/30 dark:bg-blue-900/10' : ''}`}>
                                    <td className="p-4">
                                        <div className="flex items-center gap-3">
                                            <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 transition-colors">
                                                <User size={18} />
                                            </div>
                                            <div>
                                                <div className="font-bold text-gray-800 dark:text-slate-200 flex items-center gap-2 transition-colors">
                                                    {user.full_name || 'Unnamed User'}
                                                    {user.id === currentUserId && <span className="text-[10px] bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-400 px-1.5 py-0.5 rounded font-bold transition-colors">YOU</span>}
                                                </div>
                                                <div className="text-xs text-gray-400 dark:text-slate-500 font-mono mt-0.5 transition-colors">{user.email || user.id.slice(0, 8)}</div>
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
                                        <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-slate-400 transition-colors">
                                            <Clock size={12} className="text-gray-400 dark:text-slate-500" />
                                            {formatRelativeTime(user.last_sign_in_at)}
                                        </div>
                                    </td>
                                    <td className="p-4">
                                        {user.role === 'admin' ? (
                                            <span className="text-xs text-gray-400 dark:text-slate-500 italic flex items-center gap-1 transition-colors">
                                                <Shield size={12} /> Full System Access
                                            </span>
                                        ) : (
                                            <div className="flex flex-wrap gap-1 max-w-xs">
                                                {(user.access_rules?.plants || []).length === 0 ? (
                                                    <span className="text-xs text-red-500 dark:text-red-400 font-bold bg-red-50 dark:bg-red-900/20 px-2 py-1 rounded transition-colors">No Plants Assigned</span>
                                                ) : (
                                                    user.access_rules?.plants?.includes('*')
                                                        ? <span className="text-xs bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 px-2 py-1 rounded font-bold border border-blue-100 dark:border-blue-900/50 transition-colors">All Plants</span>
                                                        : user.access_rules?.plants?.map(pid => {
                                                            const pName = plants.find(p => p.id === pid)?.name || 'Unknown';
                                                            return <span key={pid} className="text-[10px] bg-gray-100 dark:bg-slate-800 border dark:border-slate-700 px-1.5 py-0.5 rounded text-gray-600 dark:text-slate-300 transition-colors">{pName}</span>
                                                        })
                                                )}
                                                {/* Show category access for analysts */}
                                                {user.role === 'analyst' && (user.access_rules?.allowed_categories || []).length > 0 && (
                                                    <>
                                                        <span className="text-[10px] text-gray-400 dark:text-slate-600 mx-1">|</span>
                                                        {user.access_rules?.allowed_categories?.map(cat => (
                                                            <span key={cat} className="text-[10px] bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400 border border-purple-200 dark:border-purple-800 px-1.5 py-0.5 rounded transition-colors">{cat}</span>
                                                        ))}
                                                    </>
                                                )}
                                            </div>
                                        )}
                                    </td>
                                    <td className="p-4 text-right">
                                        <div className="flex justify-end gap-1.5 items-center">
                                            <select
                                                value={user.role}
                                                onChange={(e) => handleRoleChange(user.id, e.target.value as UserRole)}
                                                className="border border-gray-300 dark:border-slate-700 rounded-md px-2 py-1 text-xs bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 outline-none transition-all mr-2"
                                            >
                                                <option value="guest" className="dark:bg-slate-900">Guest</option>
                                                <option value="analyst" className="dark:bg-slate-900">Analyst</option>
                                                <option value="operator" className="dark:bg-slate-900">Operator</option>
                                                <option value="manager" className="dark:bg-slate-900">Manager</option>
                                                <option value="admin" className="dark:bg-slate-900">Admin</option>
                                            </select>

                                            {user.role !== 'admin' && user.role !== 'guest' && (
                                                <button
                                                    onClick={() => openAccessModal(user)}
                                                    className="p-1.5 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-md border border-blue-200 dark:border-blue-800 transition-colors"
                                                    title="Manage Plant Access"
                                                >
                                                    <Factory size={14} />
                                                </button>
                                            )}

                                            {user.role === 'analyst' && (
                                                <button
                                                    onClick={() => openCategoryModal(user)}
                                                    className="p-1.5 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-900/30 rounded-md border border-purple-200 dark:border-purple-800 transition-colors"
                                                    title="Manage Category Access"
                                                >
                                                    <FlaskConical size={14} />
                                                </button>
                                            )}

                                            <button
                                                onClick={() => openHistoryModal(user)}
                                                className="p-1.5 text-gray-600 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-md border border-gray-200 dark:border-slate-700 transition-colors"
                                                title="View Login History"
                                            >
                                                <History size={14} />
                                            </button>

                                            {user.role !== 'admin' && (
                                                <button
                                                    onClick={() => setPermissionUser(user)}
                                                    className="p-1.5 text-orange-600 dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-900/30 rounded-md border border-orange-200 dark:border-orange-800 transition-colors"
                                                    title="Granular Permissions"
                                                >
                                                    <Key size={14} />
                                                </button>
                                            )}

                                            {user.id !== currentUserId && (
                                                <button
                                                    onClick={() => handleDeleteUser(user)}
                                                    className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md border border-red-200 dark:border-red-800 transition-colors ml-1"
                                                    title="Delete User"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            <div className="mt-6 bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800/50 rounded-lg p-4 flex gap-3 transition-colors">
                <AlertTriangle className="text-blue-500 dark:text-blue-400 flex-shrink-0" size={20} />
                <div className="text-sm text-blue-800 dark:text-blue-200 transition-colors">
                    <strong>Role Definitions:</strong>
                    <ul className="list-disc ml-4 mt-1 space-y-1 text-blue-700 dark:text-blue-300/80">
                        <li><strong>Guest:</strong> Can only view the Dashboard and Reports for assigned plants.</li>
                        <li><strong>Analyst:</strong> Can enter data for assigned categories. Data requires validation by Operator.</li>
                        <li><strong>Operator:</strong> Can view Dashboard, enter/edit Data, and validate Analyst entries for assigned plants.</li>
                        <li><strong>Manager:</strong> Full read-only access like Admin (view all menus, download, export). Assigned to specific plants.</li>
                        <li><strong>Admin:</strong> Full access to Configuration, User Management, and all Data features.</li>
                    </ul>
                </div>
            </div>

            {/* Access Rules Modal */}
            {editingAccessUser && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 dark:bg-black/60 backdrop-blur-[2px]">
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl w-full max-w-sm p-6 animate-zoom-in transition-colors border dark:border-slate-800">
                        <h3 className="text-lg font-bold text-gray-800 dark:text-slate-100 mb-4 flex items-center gap-2 transition-colors">
                            <Factory size={18} className="text-blue-500 dark:text-blue-400" /> Plant Access
                        </h3>
                        <p className="text-sm text-gray-500 dark:text-slate-400 mb-4 transition-colors">
                            Select which plants <strong>{editingAccessUser.full_name}</strong> can access.
                        </p>

                        <div className="space-y-2 mb-6 max-h-60 overflow-y-auto">
                            <label className="flex items-center gap-3 p-3 rounded-lg border dark:border-slate-800 cursor-pointer transition-colors hover:bg-gray-50 dark:hover:bg-slate-800/50">
                                {selectedPlants.includes('*') ? <CheckSquare size={18} className="text-blue-600 dark:text-blue-400" /> : <Square size={18} className="text-gray-300 dark:text-slate-700" />}
                                <input type="checkbox" className="hidden" checked={selectedPlants.includes('*')} onChange={() => setSelectedPlants(selectedPlants.includes('*') ? [] : ['*'])} />
                                <span className="text-sm font-bold text-gray-700 dark:text-slate-200 transition-colors">All Plants (Global)</span>
                            </label>
                            {!selectedPlants.includes('*') && plants.map(plant => (
                                <label key={plant.id} className="flex items-center gap-3 p-3 rounded-lg border dark:border-slate-800 cursor-pointer transition-colors hover:bg-gray-50 dark:hover:bg-slate-800/50">
                                    {selectedPlants.includes(plant.id) ? <CheckSquare size={18} className="text-blue-600 dark:text-blue-400" /> : <Square size={18} className="text-gray-300 dark:text-slate-700" />}
                                    <input type="checkbox" className="hidden" checked={selectedPlants.includes(plant.id)} onChange={() => togglePlantSelection(plant.id)} />
                                    <span className="text-sm font-medium text-gray-700 dark:text-slate-300 transition-colors">{plant.name}</span>
                                </label>
                            ))}
                            {plants.length === 0 && <div className="text-center text-xs text-gray-400 italic">No plants defined in system.</div>}
                        </div>

                        <div className="flex justify-end gap-3">
                            <button onClick={() => setEditingAccessUser(null)} className="px-4 py-2 text-gray-500 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-lg text-sm font-medium transition-colors">Cancel</button>
                            <button onClick={saveAccessRules} className="px-4 py-2 bg-blue-600 dark:bg-blue-700 text-white hover:bg-blue-700 dark:hover:bg-blue-600 rounded-lg text-sm font-medium transition-colors">Save Access</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Add User Modal */}
            {isAddUserOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 dark:bg-black/60 backdrop-blur-[2px] animate-fade-in-up">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-slate-800 overflow-hidden transform transition-all scale-100">
                        <div className="bg-slate-50 dark:bg-slate-800/50 px-6 py-4 border-b border-gray-200 dark:border-slate-800 flex justify-between items-center transition-colors">
                            <h3 className="text-lg font-bold text-gray-800 dark:text-slate-100 transition-colors">Add New User</h3>
                            <button onClick={() => setIsAddUserOpen(false)} className="text-gray-400 dark:text-slate-500 hover:text-gray-600 dark:hover:text-slate-300 transition-colors">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-gray-500 dark:text-slate-500 mb-1.5 uppercase transition-colors">Full Name</label>
                                <input
                                    type="text"
                                    className="w-full border border-gray-300 dark:border-slate-700 rounded-xl px-4 py-2.5 bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-100 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                                    placeholder="e.g. John Doe"
                                    value={newUser.full_name}
                                    onChange={e => setNewUser({ ...newUser, full_name: e.target.value })}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-gray-500 dark:text-slate-500 mb-1.5 uppercase transition-colors">Email Address</label>
                                <input
                                    type="email"
                                    className="w-full border border-gray-300 dark:border-slate-700 rounded-xl px-4 py-2.5 bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-100 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                                    placeholder="e.g. john@cemlab.com"
                                    value={newUser.email}
                                    onChange={e => setNewUser({ ...newUser, email: e.target.value })}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-gray-500 dark:text-slate-500 mb-1.5 uppercase transition-colors">Password</label>
                                <input
                                    type="password"
                                    className="w-full border border-gray-300 dark:border-slate-700 rounded-xl px-4 py-2.5 bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-100 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                                    placeholder="Min. 6 characters"
                                    value={newUser.password}
                                    onChange={e => setNewUser({ ...newUser, password: e.target.value })}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-gray-500 dark:text-slate-500 mb-1.5 uppercase transition-colors">Initial Role</label>
                                <select
                                    className="w-full border border-gray-300 dark:border-slate-700 rounded-xl px-4 py-2.5 bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-100 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                                    value={newUser.role}
                                    onChange={e => setNewUser({ ...newUser, role: e.target.value as UserRole })}
                                >
                                    <option value="guest" className="dark:bg-slate-900">Guest</option>
                                    <option value="analyst" className="dark:bg-slate-900">Analyst</option>
                                    <option value="operator" className="dark:bg-slate-900">Operator</option>
                                    <option value="manager" className="dark:bg-slate-900">Manager</option>
                                    <option value="admin" className="dark:bg-slate-900">Admin</option>
                                </select>
                            </div>
                        </div>

                        <div className="px-6 py-4 bg-gray-50 dark:bg-slate-900 border-t border-gray-100 dark:border-slate-800 flex justify-end gap-3 transition-colors">
                            <button
                                onClick={() => setIsAddUserOpen(false)}
                                className="px-4 py-2 text-gray-600 dark:text-slate-400 font-semibold hover:bg-gray-200 dark:hover:bg-slate-800 rounded-lg transition-colors text-sm"
                                disabled={isCreating}
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleAddUser}
                                disabled={isCreating}
                                className="bg-cement-800 dark:bg-cement-700 text-white px-6 py-2 rounded-lg font-semibold hover:bg-cement-900 dark:hover:bg-cement-600 transition-all shadow-lg shadow-gray-200 dark:shadow-none text-sm flex items-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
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
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 dark:bg-black/60 backdrop-blur-[2px]">
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl w-full max-w-sm p-6 animate-zoom-in transition-colors border dark:border-slate-800">
                        <h3 className="text-lg font-bold text-gray-800 dark:text-slate-100 mb-4 flex items-center gap-2 transition-colors">
                            <FlaskConical size={18} className="text-purple-500 dark:text-purple-400" /> Category Access
                        </h3>
                        <p className="text-sm text-gray-500 dark:text-slate-400 mb-4 transition-colors">
                            Select which parameter categories <strong>{editingCategoryUser.full_name}</strong> can enter data for.
                        </p>

                        <div className="space-y-2 mb-6">
                            {availableCategories.map(category => (
                                <label key={category} className="flex items-center gap-3 p-3 rounded-lg border dark:border-slate-800 cursor-pointer transition-colors hover:bg-gray-50 dark:hover:bg-slate-800/50">
                                    {selectedCategories.includes(category) ? <CheckSquare size={18} className="text-purple-600 dark:text-purple-400" /> : <Square size={18} className="text-gray-300 dark:text-slate-700" />}
                                    <input type="checkbox" className="hidden" checked={selectedCategories.includes(category)} onChange={() => toggleCategorySelection(category)} />
                                    <span className="text-sm font-medium text-gray-700 dark:text-slate-300 transition-colors">{category}</span>
                                </label>
                            ))}
                        </div>

                        {selectedCategories.length === 0 && (
                            <div className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50 rounded-lg p-3 mb-4 transition-colors">
                                ⚠️ No categories selected. Analyst won't be able to enter any data.
                            </div>
                        )}

                        <div className="flex justify-end gap-3">
                            <button onClick={() => setEditingCategoryUser(null)} className="px-4 py-2 text-gray-500 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-lg text-sm font-medium transition-colors">Cancel</button>
                            <button onClick={saveCategoryAccess} className="px-4 py-2 bg-purple-600 dark:bg-purple-700 text-white hover:bg-purple-700 dark:hover:bg-purple-600 rounded-lg text-sm font-medium transition-colors">Save Categories</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Login History Modal */}
            {historyUser && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 dark:bg-black/60 backdrop-blur-[2px]">
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl w-full max-w-lg p-6 animate-zoom-in transition-colors border dark:border-slate-800">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2 transition-colors">
                                <History size={18} className="text-gray-600 dark:text-slate-400" /> Login History
                            </h3>
                            <button onClick={() => setHistoryUser(null)} className="text-gray-400 dark:text-slate-500 hover:text-gray-600 dark:hover:text-slate-300 transition-colors">
                                <X size={20} />
                            </button>
                        </div>
                        <p className="text-sm text-gray-500 dark:text-slate-400 mb-4 transition-colors">
                            Recent login activity for <strong>{historyUser.full_name}</strong>
                        </p>

                        {loadingHistory ? (
                            <div className="flex items-center justify-center py-8 text-gray-400 dark:text-slate-500 transition-colors">
                                <Loader2 size={24} className="animate-spin mr-2" /> Loading...
                            </div>
                        ) : loginHistory.length === 0 ? (
                            <div className="text-center py-8 text-gray-400 dark:text-slate-500 text-sm transition-colors">
                                No login history available yet.
                            </div>
                        ) : (
                            <div className="max-h-80 overflow-y-auto space-y-2">
                                {loginHistory.map(record => (
                                    <div key={record.id} className="p-3 border dark:border-slate-800 rounded-lg bg-gray-50 dark:bg-slate-800/50 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors">
                                        <div className="flex items-center justify-between mb-1">
                                            <span className="text-sm font-bold text-gray-700 dark:text-slate-200 transition-colors">
                                                {new Date(record.signed_in_at).toLocaleString('id-ID', {
                                                    day: 'numeric',
                                                    month: 'short',
                                                    year: 'numeric',
                                                    hour: '2-digit',
                                                    minute: '2-digit'
                                                })}
                                            </span>
                                            <span className="text-[10px] bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-400 px-2 py-0.5 rounded-full font-medium transition-colors">
                                                {record.provider || 'email'}
                                            </span>
                                        </div>
                                        <div className="text-xs text-gray-500 dark:text-slate-400 space-y-0.5 transition-colors">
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
                            <button onClick={() => setHistoryUser(null)} className="px-4 py-2 bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700 rounded-lg text-sm font-medium transition-colors">
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Granular Permission Config Modal */}
            {permissionUser && (
                <PermissionConfigModal
                    user={permissionUser}
                    plants={plants}
                    units={units}
                    subUnits={subUnits}
                    onClose={() => setPermissionUser(null)}
                    onSave={saveGranularPermissions}
                />
            )}
        </div>
    );
};
