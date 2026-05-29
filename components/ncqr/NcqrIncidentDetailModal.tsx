import React, { useState, useEffect } from 'react';
import { Modal } from '../ui/Modal';
import { useAuthStore } from '../../stores/authStore';
import { ncqrService } from '../../services/api/ncqr';
import { NcqrIncident, NcqrUserAssignment } from '../../types/ncqr';
import { NcqrStatusBadge } from './NcqrStatusBadge';

interface DetailModalProps {
    open: boolean;
    onClose: () => void;
    incidentId: string | null;
    onSuccess?: () => void;
}

export const NcqrIncidentDetailModal: React.FC<DetailModalProps> = ({
    open,
    onClose,
    incidentId,
    onSuccess
}) => {
    const { userProfile } = useAuthStore();
    const [incident, setIncident] = useState<NcqrIncident | null>(null);
    const [userAssignments, setUserAssignments] = useState<NcqrUserAssignment[]>([]);
    const [loading, setLoading] = useState(true);

    // Response states
    const [analisa, setAnalisa] = useState('');
    const [tindakan, setTindakan] = useState('');
    const [pencegahan, setPencegahan] = useState('');
    
    // Verification state
    const [verifikasi, setVerifikasi] = useState('');

    useEffect(() => {
        if (open && incidentId) {
            loadIncidentDetails(incidentId);
        }
    }, [open, incidentId]);

    const loadIncidentDetails = async (id: string) => {
        setLoading(true);
        try {
            const data = await ncqrService.getIncidentById(id);
            setIncident(data);
            setAnalisa(data.analisa || '');
            setTindakan(data.tindakan || '');
            setPencegahan(data.pencegahan || '');
            setVerifikasi(data.verifikasi || '');

            // Load user assignments for this plant to determine roles
            const assignments = await ncqrService.getUserAssignments(data.plant_id);
            setUserAssignments(assignments);
        } catch (err) {
            console.error('Error loading incident details:', err);
        } finally {
            setLoading(false);
        }
    };

    // Determine user roles for this incident
    const isAdminOrManager = userProfile?.role === 'admin' || userProfile?.role === 'manager';
    
    const userRoleAssignments = userAssignments.filter(a => a.user_id === userProfile?.id);
    
    const isIssuer = isAdminOrManager || userRoleAssignments.some(a => a.role === 'issuer');
    
    const isReceiver = isAdminOrManager || userRoleAssignments.some(a => 
        a.role === 'receiver' && (a.unit_id === null || a.unit_id === incident?.unit_id)
    );

    const isIncidentClosed = incident?.status === 'closed';
    const isIncidentResolved = incident?.status === 'resolved';

    // Editable states
    const canEditResponse = isReceiver && !isIncidentClosed && !isIncidentResolved;
    const canEditVerification = isIssuer && !isIncidentClosed && isIncidentResolved;

    const handleSaveResponse = async () => {
        if (!incidentId || !userProfile) return;
        try {
            await ncqrService.updateResponse(incidentId, {
                analisa,
                tindakan,
                pencegahan,
                response_by: userProfile.id
            });
            if (onSuccess) onSuccess();
            onClose();
        } catch (err) {
            console.error('Error updating response:', err);
        }
    };

    const handleVerifyAndClose = async () => {
        if (!incidentId || !userProfile) return;
        try {
            await ncqrService.verifyAndClose(incidentId, {
                verifikasi,
                verified_by: userProfile.id
            });
            if (onSuccess) onSuccess();
            onClose();
        } catch (err) {
            console.error('Error closing incident:', err);
        }
    };

    const formatDateString = (isoString?: string) => {
        if (!isoString) return '-';
        return new Date(isoString).toLocaleString('id-ID', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
    };

    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Detail Incident"
            size="full"
            className="font-sans"
        >
            {loading || !incident ? (
                <div className="flex flex-col items-center justify-center py-20 gap-3">
                    <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                    <div className="text-slate-400 text-xs font-bold uppercase tracking-widest">Loading details...</div>
                </div>
            ) : (
                <div className="space-y-6 text-slate-800 dark:text-slate-200">
                    
                    {/* Header Info Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-50 dark:bg-slate-800/40 p-6 rounded-2xl border border-slate-200 dark:border-slate-850">
                        <div className="space-y-1">
                            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Date Incident</label>
                            <div className="font-bold text-sm text-slate-700 dark:text-slate-200">{formatDateString(incident.first_outspec_time)}</div>
                        </div>

                        <div className="space-y-1">
                            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Incident Area</label>
                            <div className="font-bold text-sm text-slate-700 dark:text-slate-200">{incident.sub_unit_name || incident.sub_unit_id}</div>
                        </div>

                        <div className="space-y-1">
                            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Unit Kerja</label>
                            <div className="font-bold text-sm text-slate-700 dark:text-slate-200">{incident.unit_name || incident.unit_id}</div>
                        </div>

                        <div className="space-y-1">
                            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Product</label>
                            <div className="font-bold text-sm text-slate-700 dark:text-slate-200">{incident.product_name || incident.sub_unit_name}</div>
                        </div>

                        <div className="space-y-1">
                            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Reference</label>
                            <div className="font-bold text-sm text-slate-700 dark:text-slate-200">ISO 9001-2015</div>
                        </div>

                        <div className="space-y-1">
                            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Clause</label>
                            <div className="font-bold text-sm text-slate-700 dark:text-slate-200">8.7.1</div>
                        </div>
                    </div>

                    {/* Level / Status summary row */}
                    <div className="flex items-center gap-3">
                        <NcqrStatusBadge type={incident.ncqr_type} />
                        <NcqrStatusBadge status={incident.status} />
                        <div className="text-xs text-slate-400 font-bold uppercase tracking-tight ml-auto">
                            No: <span className="text-slate-700 dark:text-slate-200">{incident.incident_number}</span>
                        </div>
                    </div>

                    {/* Incident Details Parameters Table */}
                    <div className="space-y-3">
                        <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">Incident Detail</h3>
                        <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                            <table className="w-full text-left text-xs border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-400 border-b border-slate-200 dark:border-slate-800 font-black uppercase tracking-wider">
                                        <th className="px-4 py-3">Component</th>
                                        <th className="px-4 py-3">Time</th>
                                        <th className="px-4 py-3">Analize</th>
                                        <th className="px-4 py-3">Standard</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-150 dark:divide-slate-800/80 font-medium">
                                    {incident.details?.map((d) => (
                                        <tr key={d.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                                            <td className="px-4 py-3 font-bold">{d.parameter_name}</td>
                                            <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{formatDateString(d.scheduled_time)}</td>
                                            <td className="px-4 py-3 text-red-500 font-bold">{d.actual_value !== null ? Number(d.actual_value).toFixed(2) : '-'}</td>
                                            <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                                                {d.target_min !== null && d.target_max !== null 
                                                    ? `${Number(d.target_min).toFixed(2)} - ${Number(d.target_max).toFixed(2)}` 
                                                    : d.target_min !== null 
                                                        ? `>= ${Number(d.target_min).toFixed(2)}` 
                                                        : d.target_max !== null 
                                                            ? `<= ${Number(d.target_max).toFixed(2)}` 
                                                            : 'No Standard'}
                                            </td>
                                        </tr>
                                    ))}
                                    {!incident.details || incident.details.length === 0 && (
                                        <tr>
                                            <td colSpan={4} className="px-4 py-6 text-center text-slate-400">No incident details records found.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Workflow Fields */}
                    <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-850">
                        
                        {/* 1. ANALISA */}
                        <div className="space-y-2">
                            <label className="text-xs font-black uppercase tracking-wider text-slate-400">Analisa</label>
                            {canEditResponse ? (
                                <textarea
                                    value={analisa}
                                    onChange={(e) => setAnalisa(e.target.value)}
                                    placeholder="Tulis analisa penyebab kualitas out-of-spec..."
                                    rows={3}
                                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-750 rounded-2xl px-4 py-3 text-xs outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all"
                                />
                            ) : (
                                <div className="p-4 bg-slate-50 dark:bg-slate-850 rounded-2xl border border-slate-200/60 dark:border-slate-800 text-xs italic text-slate-500 min-h-[50px]">
                                    {incident.analisa || '(Belum diisi oleh unit produksi)'}
                                </div>
                            )}
                        </div>

                        {/* 2. TINDAKAN */}
                        <div className="space-y-2">
                            <label className="text-xs font-black uppercase tracking-wider text-slate-400">Tindakan</label>
                            {canEditResponse ? (
                                <textarea
                                    value={tindakan}
                                    onChange={(e) => setTindakan(e.target.value)}
                                    placeholder="Tulis tindakan perbaikan koreksi..."
                                    rows={3}
                                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-750 rounded-2xl px-4 py-3 text-xs outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all"
                                />
                            ) : (
                                <div className="p-4 bg-slate-50 dark:bg-slate-850 rounded-2xl border border-slate-200/60 dark:border-slate-800 text-xs italic text-slate-500 min-h-[50px]">
                                    {incident.tindakan || '(Belum diisi)'}
                                </div>
                            )}
                        </div>

                        {/* 3. PENCEGAHAN */}
                        <div className="space-y-2">
                            <label className="text-xs font-black uppercase tracking-wider text-slate-400">Pencegahan</label>
                            {canEditResponse ? (
                                <textarea
                                    value={pencegahan}
                                    onChange={(e) => setPencegahan(e.target.value)}
                                    placeholder="Tulis langkah pencegahan agar tidak terulang..."
                                    rows={3}
                                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-750 rounded-2xl px-4 py-3 text-xs outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all"
                                />
                            ) : (
                                <div className="p-4 bg-slate-50 dark:bg-slate-850 rounded-2xl border border-slate-200/60 dark:border-slate-800 text-xs italic text-slate-500 min-h-[50px]">
                                    {incident.pencegahan || '(Belum diisi)'}
                                </div>
                            )}
                        </div>

                        {/* Action buttons for Receiver */}
                        {canEditResponse && (
                            <div className="flex justify-end pt-2">
                                <button
                                    onClick={handleSaveResponse}
                                    className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs shadow-lg shadow-blue-500/15 transition-all"
                                >
                                    Submit Response
                                </button>
                            </div>
                        )}

                        {/* 4. VERIFIKASI */}
                        <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-850">
                            <label className="text-xs font-black uppercase tracking-wider text-slate-400">Verifikasi</label>
                            {canEditVerification ? (
                                <textarea
                                    value={verifikasi}
                                    onChange={(e) => setVerifikasi(e.target.value)}
                                    placeholder="Tulis hasil verifikasi perbaikan kualitas..."
                                    rows={3}
                                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-750 rounded-2xl px-4 py-3 text-xs outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all"
                                />
                            ) : (
                                <div className="p-4 bg-slate-50 dark:bg-slate-850 rounded-2xl border border-slate-200/60 dark:border-slate-800 text-xs italic text-slate-500 min-h-[50px]">
                                    {incident.verifikasi || '(Belum di-verifikasi oleh pemberi NCQR)'}
                                </div>
                            )}
                        </div>

                        {/* Action buttons for Issuer */}
                        {canEditVerification && (
                            <div className="flex justify-end pt-2">
                                <button
                                    onClick={handleVerifyAndClose}
                                    className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-lg shadow-emerald-500/15 transition-all"
                                >
                                    Verify & Close
                                </button>
                            </div>
                        )}

                    </div>

                    {/* Main Actions / Navigation Bottom */}
                    <div className="flex justify-end gap-3 pt-6 border-t border-slate-100 dark:border-slate-850">
                        <button
                            onClick={onClose}
                            className="px-6 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-750 rounded-xl font-bold text-xs transition-all"
                        >
                            Back
                        </button>
                    </div>

                </div>
            )}
        </Modal>
    );
};
