
import React, { useEffect, useState, useMemo } from 'react';
import { ClipboardCheck, Check, X, AlertTriangle, Clock, User, Factory, Filter, Bell } from 'lucide-react';
import { api } from '../../services/apiProvider';
import { AnalysisRecord, UserProfile, Plant, SampleDefinition, Shift } from '../../types';

interface Props {
    currentUser: UserProfile;
    plants: Plant[];
    samples: SampleDefinition[];
    shifts: Shift[];
    showMessage: (type: 'success' | 'error', text: string) => void;
    onValidationComplete?: () => void;
}

interface PendingRecord extends AnalysisRecord {
    sample_name?: string;
    plant_name?: string;
    entered_by_name?: string;
}

export const ValidationQueue: React.FC<Props> = ({
    currentUser, plants, samples, shifts, showMessage, onValidationComplete
}) => {
    const [pendingRecords, setPendingRecords] = useState<PendingRecord[]>([]);
    const [loading, setLoading] = useState(false);
    const [selectedPlant, setSelectedPlant] = useState<string>('all');
    const [validatingId, setValidatingId] = useState<string | null>(null);
    const [validationNotes, setValidationNotes] = useState('');
    const [showNotesModal, setShowNotesModal] = useState<{ id: string; action: 'approve' | 'reject' } | null>(null);

    // Get plants that current user has access to
    const accessiblePlants = useMemo(() => {
        const userPlants = currentUser.access_rules?.plants || [];
        if (userPlants.includes('*')) return plants;
        return plants.filter(p => userPlants.includes(p.id));
    }, [currentUser, plants]);

    const fetchPendingRecords = async () => {
        setLoading(true);
        try {
            // This would be a new API endpoint to get pending validations
            const records = await api.validations.getPending(currentUser.id);

            // Enrich with sample names and entered_by names
            const enriched = records.map((r: AnalysisRecord) => {
                const sample = samples.find(s => s.id === r.sample_definition_id);
                return {
                    ...r,
                    sample_name: sample?.name || 'Unknown Sample',
                    // plant_name would need to be derived from sample -> sub_unit -> unit -> plant
                };
            });

            setPendingRecords(enriched);
        } catch (e: any) {
            console.error('Failed to fetch pending records:', e);
            // For now, just show empty if API doesn't exist yet
            setPendingRecords([]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchPendingRecords();
    }, [currentUser.id]);

    const handleValidation = async (recordId: string, approved: boolean, notes?: string) => {
        setValidatingId(recordId);
        try {
            await api.validations.validate(recordId, approved, currentUser.id, notes);
            showMessage('success', approved ? 'Record validated successfully!' : 'Record rejected.');
            setPendingRecords(prev => prev.filter(r => r.id !== recordId));
            setShowNotesModal(null);
            setValidationNotes('');
            onValidationComplete?.();
        } catch (e: any) {
            showMessage('error', 'Validation failed: ' + e.message);
        } finally {
            setValidatingId(null);
        }
    };

    const filteredRecords = useMemo(() => {
        if (selectedPlant === 'all') return pendingRecords;
        return pendingRecords.filter(r => r.plant_name === selectedPlant);
    }, [pendingRecords, selectedPlant]);

    const formatTime = (isoString: string) => {
        const date = new Date(isoString);
        return date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false });
    };

    const formatDate = (isoString: string) => {
        const date = new Date(isoString);
        return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
    };

    return (
        <div className="space-y-6 animate-fade-in-up">
            <div className="flex justify-between items-start mb-6">
                <div>
                    <h3 className="text-lg font-bold text-gray-800 dark:text-slate-100 mb-2 flex items-center gap-2 transition-colors">
                        <ClipboardCheck size={20} className="text-amber-600 dark:text-amber-400" /> Validation Queue
                    </h3>
                    <p className="text-sm text-gray-500 dark:text-slate-500 transition-colors">
                        Review and validate data entries from analysts in your assigned plants.
                    </p>
                </div>

                {/* Filter */}
                <div className="flex items-center gap-2">
                    <Filter size={14} className="text-gray-400 dark:text-slate-500 transition-colors" />
                    <select
                        value={selectedPlant}
                        onChange={(e) => setSelectedPlant(e.target.value)}
                        className="border border-gray-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm bg-white dark:bg-slate-900 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 outline-none transition-colors"
                    >
                        <option value="all">All Plants</option>
                        {accessiblePlants.map(p => (
                            <option key={p.id} value={p.name}>{p.name}</option>
                        ))}
                    </select>
                </div>
            </div>

            {/* Pending Count Badge */}
            {pendingRecords.length > 0 && (
                <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/30 rounded-lg p-4 flex items-center gap-3 transition-colors">
                    <Bell size={20} className="text-amber-600 dark:text-amber-400" />
                    <div>
                        <span className="font-bold text-amber-700 dark:text-amber-300 transition-colors">{pendingRecords.length} record(s)</span>
                        <span className="text-amber-600 dark:text-amber-500 text-sm ml-2 transition-colors">awaiting your validation</span>
                    </div>
                </div>
            )}

            {/* Records List */}
            <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-lg overflow-hidden shadow-sm transition-colors">
                {loading ? (
                    <div className="p-8 text-center text-gray-400 dark:text-slate-500 transition-colors">Loading pending validations...</div>
                ) : filteredRecords.length === 0 ? (
                    <div className="p-8 text-center text-gray-400 dark:text-slate-500 flex flex-col items-center gap-2 transition-colors">
                        <Check size={32} className="text-emerald-400 dark:text-emerald-500" />
                        <span>No pending validations</span>
                        <span className="text-xs">All analyst entries have been reviewed</span>
                    </div>
                ) : (
                    <table className="w-full text-sm text-left">
                        <thead className="bg-gray-50 dark:bg-slate-800/50 border-b border-gray-100 dark:border-slate-800 transition-colors">
                            <tr>
                                <th className="p-4 font-bold text-gray-600 dark:text-slate-400">Sample</th>
                                <th className="p-4 font-bold text-gray-600 dark:text-slate-400">Time</th>
                                <th className="p-4 font-bold text-gray-600 dark:text-slate-400">Entered By</th>
                                <th className="p-4 font-bold text-gray-600 dark:text-slate-400">Status</th>
                                <th className="p-4 font-bold text-gray-600 dark:text-slate-400 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-slate-800 transition-colors">
                            {filteredRecords.map(record => (
                                <tr key={record.id} className="hover:bg-gray-50 dark:hover:bg-slate-800/30 transition-colors">
                                    <td className="p-4">
                                        <div className="font-bold text-gray-800 dark:text-slate-200 transition-colors">{record.sample_name}</div>
                                        <div className="text-xs text-gray-400 dark:text-slate-500 transition-colors">{record.shift}</div>
                                    </td>
                                    <td className="p-4">
                                        <div className="text-gray-700 dark:text-slate-300 transition-colors">{formatTime(record.scheduled_time)}</div>
                                        <div className="text-xs text-gray-400 dark:text-slate-500 transition-colors">{formatDate(record.scheduled_time)}</div>
                                    </td>
                                    <td className="p-4">
                                        <div className="flex items-center gap-2">
                                            <User size={14} className="text-gray-400 dark:text-slate-500" />
                                            <span className="text-gray-700 dark:text-slate-300 transition-colors">{record.entered_by_name || record.operator || 'Unknown'}</span>
                                        </div>
                                    </td>
                                    <td className="p-4">
                                        <span className="px-2 py-1 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-900/30 transition-colors">
                                            Pending Validation
                                        </span>
                                    </td>
                                    <td className="p-4 text-right">
                                        <div className="flex justify-end gap-2">
                                            <button
                                                onClick={() => setShowNotesModal({ id: record.id, action: 'reject' })}
                                                disabled={validatingId === record.id}
                                                className="px-3 py-1.5 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/30 rounded-lg text-xs font-bold flex items-center gap-1 border border-red-200 dark:border-red-900/30 disabled:opacity-50 transition-all"
                                            >
                                                <X size={14} /> Reject
                                            </button>
                                            <button
                                                onClick={() => handleValidation(record.id, true)}
                                                disabled={validatingId === record.id}
                                                className="px-3 py-1.5 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 hover:bg-emerald-100 dark:hover:bg-emerald-900/30 rounded-lg text-xs font-bold flex items-center gap-1 border border-emerald-200 dark:border-emerald-900/30 disabled:opacity-50 transition-all"
                                            >
                                                <Check size={14} /> Approve
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            {/* Validation Notes Modal (for rejection) */}
            {showNotesModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm transition-all">
                    <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl w-full max-w-md p-6 border border-gray-200 dark:border-slate-700 animate-zoom-in transition-all">
                        <h3 className="text-lg font-bold text-gray-800 dark:text-slate-100 mb-4 flex items-center gap-2 transition-colors">
                            <AlertTriangle size={18} className="text-amber-500 dark:text-amber-400" />
                            {showNotesModal.action === 'reject' ? 'Rejection Reason' : 'Validation Notes'}
                        </h3>
                        <p className="text-sm text-gray-500 dark:text-slate-400 mb-4 transition-colors">
                            {showNotesModal.action === 'reject'
                                ? 'Please provide a reason for rejecting this entry. The analyst will see this feedback.'
                                : 'Add optional notes for this validation.'}
                        </p>

                        <textarea
                            value={validationNotes}
                            onChange={(e) => setValidationNotes(e.target.value)}
                            placeholder="Enter reason or notes..."
                            className="w-full bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl p-4 text-sm text-gray-600 dark:text-slate-300 focus:ring-2 focus:ring-blue-500/20 outline-none resize-none h-24 mb-4 transition-colors"
                        />

                        <div className="flex justify-end gap-3 transition-colors">
                            <button
                                onClick={() => { setShowNotesModal(null); setValidationNotes(''); }}
                                className="px-4 py-2 text-gray-500 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg text-sm font-medium transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={() => handleValidation(showNotesModal.id, showNotesModal.action === 'approve', validationNotes)}
                                disabled={showNotesModal.action === 'reject' && !validationNotes.trim()}
                                className={`px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50 transition-all ${showNotesModal.action === 'reject'
                                    ? 'bg-red-600 dark:bg-red-700 text-white hover:bg-red-700 dark:hover:bg-red-600'
                                    : 'bg-emerald-600 dark:bg-emerald-700 text-white hover:bg-emerald-700 dark:hover:bg-emerald-600'
                                    }`}
                            >
                                {showNotesModal.action === 'reject' ? 'Reject Entry' : 'Approve Entry'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
