/**
 * SHIFT SETUP MODAL
 *
 * Purpose:
 *   Blocks operator/analyst access until they choose a shift and team context.
 * Caller:
 *   pages/Login.tsx and pages/mobile/MobileLogin.tsx.
 * Dependencies:
 *   services/apiProvider, shared Modal, auth store types.
 * Main exports:
 *   ShiftSetupModal.
 * Side effects:
 *   Reads shift setup options from API and creates a shift session record.
 */

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { Loader2, Users, CalendarDays } from 'lucide-react';
import { api } from '../../services/apiProvider';
import { Modal } from '../ui';
import type { ShiftSession, ShiftSetupOptions, UserProfile } from '../../types';
import type { EffectiveTeamMember } from '../../types/shiftCrew';

type Props = {
    open: boolean;
    userProfile: UserProfile | null;
    onComplete: (shiftSession: ShiftSession) => void;
    onCancel: () => void;
};

const ROLE_LABELS: Record<'operator' | 'analyst', string> = {
    operator: 'Operator Login',
    analyst: 'Analyst Login',
};

export function ShiftSetupModal({ open, userProfile, onComplete, onCancel }: Props) {
    const [options, setOptions] = useState<ShiftSetupOptions | null>(null);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [selectionMode, setSelectionMode] = useState<'auto' | 'manual'>('manual');
    const [shiftId, setShiftId] = useState('');
    const [analyst1, setAnalyst1] = useState('');
    const [analyst2, setAnalyst2] = useState('');
    const [otherTeamMember, setOtherTeamMember] = useState('');
    // Pre-fill state dari regu efektif
    const [prefillLoading, setPrefillLoading] = useState(false);
    const [prefillApplied, setPrefillApplied] = useState(false);
    const [effectiveMembers, setEffectiveMembers] = useState<EffectiveTeamMember[]>([]);

    /** Load effective team ketika shift dipilih */
    const loadEffectiveTeam = useCallback(async (selectedShiftId: string) => {
        if (!selectedShiftId) return;
        setPrefillLoading(true);
        setPrefillApplied(false);
        try {
            const today = new Date().toISOString().slice(0, 10);
            const result = await api.shiftCrew.getEffectiveTeam(today, selectedShiftId);
            if (!result) return;
            const members: EffectiveTeamMember[] = result.members;
            if (members.length === 0) return;
            
            setEffectiveMembers(members);
            // Pre-fill analyst_1
            const a1 = members.find(m => m.role_in_crew === 'analyst_1');
            if (a1?.user_id) setAnalyst1(a1.user_id); else if (a1?.display_name) setOtherTeamMember(prev => prev || a1.display_name);
            // Pre-fill analyst_2
            const a2 = members.find(m => m.role_in_crew === 'analyst_2');
            if (a2?.user_id) setAnalyst2(a2.user_id); else if (a2?.display_name) setOtherTeamMember(prev => prev || a2.display_name);
            // Pre-fill other (gabungkan non-analyst member)
            const others = members.filter(m => m.role_in_crew === 'other').map(m => m.display_name).filter(Boolean);
            if (others.length) setOtherTeamMember(others.join(', '));
            setPrefillApplied(true);
        } catch {
            // Silent fail — tetap bisa isi manual
        } finally {
            setPrefillLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!open) return;

        let cancelled = false;

        const loadOptions = async () => {
            setLoading(true);
            setError('');
            setPrefillApplied(false);
            setEffectiveMembers([]);

            try {
                const result = await api.auth.getShiftSetupOptions();
                if (cancelled) return;

                setOptions(result);
                const nextSelectionMode = result.assigned_shift_id ? 'auto' : 'manual';
                setSelectionMode(nextSelectionMode);
                const nextShiftId = result.assigned_shift_id || result.shifts[0]?.id || '';
                setShiftId(nextShiftId);
                setAnalyst1('');
                setAnalyst2('');
                setOtherTeamMember('');
                
                if (nextShiftId) {
                    loadEffectiveTeam(nextShiftId);
                }
            } catch (err: any) {
                if (!cancelled) {
                    setError(err.message || 'Failed to load shift setup options');
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        loadOptions();

        return () => {
            cancelled = true;
        };
    }, [open, loadEffectiveTeam]);

    const roleLabel = useMemo(() => {
        if (userProfile?.role === 'operator' || userProfile?.role === 'analyst') {
            return ROLE_LABELS[userProfile.role];
        }
        return 'User Login';
    }, [userProfile]);

    const handleSave = async () => {
        setError('');

        const effectiveShiftId =
            selectionMode === 'auto' && options?.assigned_shift_id
                ? options.assigned_shift_id
                : shiftId;

        if (!effectiveShiftId) {
            setError('Shift wajib dipilih sebelum melanjutkan.');
            return;
        }

        if (analyst1 && analyst2 && analyst1 === analyst2) {
            setError('Analis 1 dan Analis 2 tidak boleh sama.');
            return;
        }

        setSaving(true);

        try {
            const session = await api.auth.createShiftSession({
                shift_id: effectiveShiftId,
                selection_mode: selectionMode,
                analyst_1_user_id: analyst1 || null,
                analyst_2_user_id: analyst2 || null,
                other_team_member: otherTeamMember.trim() || null,
            });
            onComplete(session);
        } catch (err: any) {
            setError(err.message || 'Failed to create shift session');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            open={open}
            onClose={onCancel}
            title="Setup Shift Login"
            description="Pilih shift aktif dan personel tim sebelum masuk ke aplikasi."
            size="lg"
            closeOnBackdrop={false}
            closeOnEscape={false}
            showCloseButton={false}
        >
            {loading ? (
                <div className="flex min-h-[220px] items-center justify-center gap-3 text-sm text-slate-500 dark:text-slate-400">
                    <Loader2 size={18} className="animate-spin" />
                    Memuat konfigurasi shift...
                </div>
            ) : (
                <div className="space-y-5">
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                        <div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
                            <Users size={14} />
                            Personel Login
                        </div>
                        <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                            {roleLabel}: {userProfile?.full_name || '-'}
                        </div>
                    </div>

                    <div className="space-y-3 rounded-2xl border border-slate-200 px-4 py-4 dark:border-slate-800">
                        <div className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
                            Pilihan Shift
                        </div>

                        {options?.assigned_shift_id && (
                            <label className="flex items-start gap-3 rounded-xl border border-slate-200 px-3 py-3 text-sm dark:border-slate-800">
                                <input
                                    type="radio"
                                    name="selection-mode"
                                    className="mt-1"
                                    checked={selectionMode === 'auto'}
                                    onChange={() => {
                                        setSelectionMode('auto');
                                        setShiftId(options.assigned_shift_id || '');
                                    }}
                                />
                                <span>
                                    Gunakan shift default dari database
                                </span>
                            </label>
                        )}

                        <label className="flex items-start gap-3 rounded-xl border border-slate-200 px-3 py-3 text-sm dark:border-slate-800">
                            <input
                                type="radio"
                                name="selection-mode"
                                className="mt-1"
                                checked={selectionMode === 'manual'}
                                onChange={() => setSelectionMode('manual')}
                            />
                            <span>Pilih shift secara manual</span>
                        </label>

                        <div>
                            <label className="mb-1 block text-xs font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
                                Shift
                            </label>
                            <div className="flex gap-2 items-center">
                                <select
                                    value={
                                        selectionMode === 'auto' && options?.assigned_shift_id
                                            ? options.assigned_shift_id
                                            : shiftId
                                    }
                                    disabled={selectionMode === 'auto' && !!options?.assigned_shift_id}
                                    onChange={(e) => {
                                        setShiftId(e.target.value);
                                        loadEffectiveTeam(e.target.value);
                                    }}
                                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                                >
                                    <option value="">Pilih shift</option>
                                    {options?.shifts.map((shift) => (
                                        <option key={shift.id} value={shift.id}>
                                            {shift.name} ({shift.start_time} - {shift.end_time})
                                        </option>
                                    ))}
                                </select>
                                {prefillLoading && <Loader2 size={16} className="animate-spin text-slate-400 flex-shrink-0" />}
                            </div>
                            {prefillApplied && (
                                <div className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                                    <CalendarDays size={12} />
                                    Data tim pre-filled dari jadwal regu hari ini
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                        <div>
                            <label className="mb-1 block text-xs font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
                                Analis 1
                            </label>
                            <select
                                value={analyst1}
                                onChange={(e) => setAnalyst1(e.target.value)}
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                            >
                                <option value="">Tidak dipilih</option>
                                {options?.analysts.map((analyst) => (
                                    <option key={analyst.id} value={analyst.id}>
                                        {analyst.full_name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="mb-1 block text-xs font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
                                Analis 2
                            </label>
                            <select
                                value={analyst2}
                                onChange={(e) => setAnalyst2(e.target.value)}
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                            >
                                <option value="">Tidak dipilih</option>
                                {options?.analysts.map((analyst) => (
                                    <option key={analyst.id} value={analyst.id}>
                                        {analyst.full_name}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div>
                        <label className="mb-1 block text-xs font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
                            Lainnya
                        </label>
                        <input
                            type="text"
                            value={otherTeamMember}
                            onChange={(e) => setOtherTeamMember(e.target.value)}
                            placeholder="Isi manual jika ada personel tambahan"
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                        />
                    </div>

                    {error && (
                        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/40 dark:bg-red-950/40 dark:text-red-300">
                            {error}
                        </div>
                    )}

                    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                        <button
                            type="button"
                            onClick={onCancel}
                            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                            Batalkan Login
                        </button>
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={saving || loading}
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-cement-800 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-cement-900 disabled:cursor-not-allowed disabled:opacity-70"
                        >
                            {saving && <Loader2 size={16} className="animate-spin" />}
                            Lanjut Masuk
                        </button>
                    </div>
                </div>
            )}
        </Modal>
    );
}
