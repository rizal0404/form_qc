/**
 * SHIFT CREW CONFIG
 * Admin UI untuk manajemen regu shift: CRUD regu, anggota default,
 * jadwal harian (kalender), dan substitusi/override personil.
 */
import React, { useState, useEffect, useCallback } from 'react';
import { Users, Calendar, RefreshCw, Plus, Trash2, Edit2, Save, X, ChevronLeft, ChevronRight, ArrowLeftRight } from 'lucide-react';
import { api } from '../../services/apiProvider';
import type { Plant, Shift } from '../../types';
import type { ShiftCrew, ShiftCrewMember, ShiftCrewSchedule, ShiftCrewOverride, CrewRole } from '../../types/shiftCrew';

interface Props {
    plants: Plant[];
    shifts: Shift[];
    showMessage: (type: 'success' | 'error', text: string) => void;
}

const ROLES: { value: CrewRole; label: string }[] = [
    { value: 'operator', label: 'Operator' },
    { value: 'analyst_1', label: 'Analis 1' },
    { value: 'analyst_2', label: 'Analis 2' },
    { value: 'other', label: 'Lainnya' },
];

const TAB_IDS = ['crews', 'schedule', 'overrides'] as const;
type TabId = typeof TAB_IDS[number];

// ─── Format helpers ──────────────────────────────────────────────────────────
const fmt = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
const startOfWeek = (d: Date) => { const r = new Date(d); r.setDate(r.getDate() - r.getDay() + 1); return r; };

// ─── Sub-components ──────────────────────────────────────────────────────────

/** Inline editable crew card */
const CrewCard: React.FC<{
    crew: ShiftCrew;
    members: ShiftCrewMember[];
    allUsers: { id: string; full_name: string }[];
    onSaveMembers: (crewId: string, members: any[]) => Promise<void>;
    onDelete: (id: string) => void;
}> = ({ crew, members, allUsers, onSaveMembers, onDelete }) => {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(members);
    const [saving, setSaving] = useState(false);

    const setRole = (role: CrewRole, field: 'user_id' | 'name_manual', val: string) => {
        setDraft(prev => {
            const idx = prev.findIndex(m => m.role_in_crew === role);
            const entry = idx >= 0 ? { ...prev[idx] } : { id: '', crew_id: crew.id, role_in_crew: role, user_id: null, name_manual: null, display_order: idx, created_at: '', updated_at: '' } as any;
            entry[field] = val || null;
            if (field === 'user_id') entry.name_manual = null;
            if (field === 'name_manual') entry.user_id = null;
            if (idx >= 0) { const next = [...prev]; next[idx] = entry; return next; }
            return [...prev, entry];
        });
    };

    const save = async () => {
        setSaving(true);
        try {
            await onSaveMembers(crew.id, draft.map(m => ({ role_in_crew: m.role_in_crew, user_id: m.user_id || null, name_manual: m.name_manual || null })));
            setEditing(false);
        } finally { setSaving(false); }
    };

    return (
        <div className="border border-border-light dark:border-border-dark rounded-xl p-4 bg-white dark:bg-surface-dark">
            <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center text-sm">{crew.code}</span>
                    <span className="font-semibold text-sm dark:text-white">{crew.name}</span>
                </div>
                <div className="flex gap-2">
                    {editing
                        ? <>
                            <button onClick={save} disabled={saving} className="p-1.5 rounded-lg bg-primary text-white hover:bg-primary/90"><Save size={14} /></button>
                            <button onClick={() => setEditing(false)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"><X size={14} /></button>
                        </>
                        : <>
                            <button onClick={() => { setDraft(members); setEditing(true); }} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"><Edit2 size={14} /></button>
                            <button onClick={() => onDelete(crew.id)} className="p-1.5 rounded-lg text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"><Trash2 size={14} /></button>
                        </>
                    }
                </div>
            </div>

            <div className="space-y-2">
                {ROLES.map(r => {
                    const m = draft.find(x => x.role_in_crew === r.value);
                    const uid = m?.user_id || '';
                    const nm = m?.name_manual || '';
                    if (!editing) {
                        const name = m ? (m as any).full_name || m.name_manual || uid : '—';
                        return (
                            <div key={r.value} className="flex items-center justify-between text-xs py-1">
                                <span className="text-slate-500 dark:text-slate-400 w-20">{r.label}</span>
                                <span className="font-medium text-slate-700 dark:text-slate-300">{name}</span>
                            </div>
                        );
                    }
                    return (
                        <div key={r.value} className="space-y-1">
                            <label className="text-xs text-slate-500 dark:text-slate-400">{r.label}</label>
                            <select
                                value={uid}
                                onChange={e => setRole(r.value, 'user_id', e.target.value)}
                                className="w-full text-xs border border-border-light dark:border-border-dark rounded-lg px-2 py-1 dark:bg-background-dark dark:text-white"
                            >
                                <option value="">-- Pilih user / manual --</option>
                                {allUsers.map(u => <option key={u.id} value={u.id}>{u.full_name}</option>)}
                            </select>
                            {!uid && (
                                <input
                                    placeholder="Nama manual..."
                                    value={nm}
                                    onChange={e => setRole(r.value, 'name_manual', e.target.value)}
                                    className="w-full text-xs border border-border-light dark:border-border-dark rounded-lg px-2 py-1 dark:bg-background-dark dark:text-white"
                                />
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const ShiftCrewConfig: React.FC<Props> = ({ plants, shifts, showMessage }) => {
    const [tab, setTab] = useState<TabId>('crews');
    const [selectedPlant, setSelectedPlant] = useState(plants[0]?.id || '');
    const [crews, setCrews] = useState<ShiftCrew[]>([]);
    const [membersMap, setMembersMap] = useState<Record<string, ShiftCrewMember[]>>({});
    const [allUsers, setAllUsers] = useState<{ id: string; full_name: string }[]>([]);
    const [loading, setLoading] = useState(false);

    // Schedule state
    const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
    const [schedules, setSchedules] = useState<ShiftCrewSchedule[]>([]);

    // Override state
    const [overrideDate, setOverrideDate] = useState(fmt(new Date()));
    const [overrideShift, setOverrideShift] = useState(shifts[0]?.id || '');
    const [overrides, setOverrides] = useState<ShiftCrewOverride[]>([]);

    // New crew form
    const [showNewCrew, setShowNewCrew] = useState(false);
    const [newName, setNewName] = useState('');
    const [newCode, setNewCode] = useState('');

    // ── Load data ──────────────────────────────────────────────────────────
    const loadCrews = useCallback(async () => {
        if (!selectedPlant) return;
        setLoading(true);
        try {
            const data = await api.shiftCrew.getCrews(selectedPlant);
            setCrews(data);
            const map: Record<string, ShiftCrewMember[]> = {};
            await Promise.all(data.map(async c => {
                map[c.id] = await api.shiftCrew.getCrewMembers(c.id);
            }));
            setMembersMap(map);
        } catch (e: any) { showMessage('error', e.message); }
        finally { setLoading(false); }
    }, [selectedPlant]);

    const loadUsers = useCallback(async () => {
        try {
            const users = await api.users.getAll();
            setAllUsers(users.map((u: any) => ({ id: u.id, full_name: u.full_name || u.email })));
        } catch { /* silent */ }
    }, []);

    const loadSchedule = useCallback(async () => {
        const end = addDays(weekStart, 6);
        try {
            const data = await api.shiftCrew.getScheduleRange(fmt(weekStart), fmt(end));
            setSchedules(data);
        } catch (e: any) { showMessage('error', e.message); }
    }, [weekStart]);

    const loadOverrides = useCallback(async () => {
        if (!overrideShift) return;
        try {
            const data = await api.shiftCrew.getOverrides(overrideDate, overrideShift);
            setOverrides(data);
        } catch (e: any) { showMessage('error', e.message); }
    }, [overrideDate, overrideShift]);

    useEffect(() => { loadCrews(); loadUsers(); }, [loadCrews, loadUsers]);
    useEffect(() => { if (tab === 'schedule') loadSchedule(); }, [tab, loadSchedule]);
    useEffect(() => { if (tab === 'overrides') loadOverrides(); }, [tab, loadOverrides]);

    // ── Actions ────────────────────────────────────────────────────────────
    const createCrew = async () => {
        if (!newName || !newCode) return showMessage('error', 'Nama dan kode harus diisi');
        try {
            await api.shiftCrew.createCrew({ plant_id: selectedPlant, name: newName, code: newCode });
            setNewName(''); setNewCode(''); setShowNewCrew(false);
            showMessage('success', 'Regu berhasil dibuat');
            loadCrews();
        } catch (e: any) { showMessage('error', e.message); }
    };

    const deleteCrew = async (id: string) => {
        if (!confirm('Hapus regu ini? Semua jadwal terkait juga akan terhapus.')) return;
        try {
            await api.shiftCrew.deleteCrew(id);
            showMessage('success', 'Regu dihapus');
            loadCrews();
        } catch (e: any) { showMessage('error', e.message); }
    };

    const saveMembers = async (crewId: string, members: any[]) => {
        await api.shiftCrew.setCrewMembers(crewId, members);
        showMessage('success', 'Anggota regu disimpan');
        loadCrews();
    };

    const setScheduleCell = async (date: string, shiftId: string, crewId: string) => {
        try {
            if (!crewId) {
                await api.shiftCrew.deleteSchedule(date, shiftId);
            } else {
                await api.shiftCrew.setSchedule([{ schedule_date: date, shift_id: shiftId, crew_id: crewId }]);
            }
            loadSchedule();
        } catch (e: any) { showMessage('error', e.message); }
    };

    const deleteOverride = async (id: string) => {
        try {
            await api.shiftCrew.deleteOverride(id);
            showMessage('success', 'Substitusi dibatalkan');
            loadOverrides();
        } catch (e: any) { showMessage('error', e.message); }
    };

    // ── Schedule helpers ───────────────────────────────────────────────────
    const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    const getScheduleCell = (date: Date, shiftId: string) => {
        const d = fmt(date);
        return schedules.find(s => s.schedule_date === d && s.shift_id === shiftId);
    };

    // ── Render ─────────────────────────────────────────────────────────────
    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-xl font-bold dark:text-white">Manajemen Regu Shift</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Definisi regu, jadwal harian, dan substitusi personil</p>
                </div>
                <select
                    value={selectedPlant}
                    onChange={e => setSelectedPlant(e.target.value)}
                    className="text-sm border border-border-light dark:border-border-dark rounded-lg px-3 py-1.5 dark:bg-surface-dark dark:text-white"
                >
                    {plants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
            </div>

            {/* Tabs */}
            <div className="qc-config-section-switch flex flex-wrap gap-1 border-b border-border-light dark:border-border-dark">
                {([['crews', 'Regu & Anggota', <Users size={15} />], ['schedule', 'Jadwal Mingguan', <Calendar size={15} />], ['overrides', 'Substitusi', <ArrowLeftRight size={15} />]] as const).map(([id, label, icon]) => (
                    <button
                        key={id}
                        type="button"
                        aria-pressed={tab === id}
                        onClick={() => setTab(id)}
                        className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${tab === id ? 'border-primary text-primary' : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
                    >
                        {icon}{label}
                    </button>
                ))}
            </div>

            {/* ── TAB: Regu & Anggota ── */}
            {tab === 'crews' && (
                <div className="space-y-4">
                    <div className="flex justify-end">
                        <button onClick={() => setShowNewCrew(true)} className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90">
                            <Plus size={16} /> Tambah Regu
                        </button>
                    </div>

                    {showNewCrew && (
                        <div className="border border-primary/30 rounded-xl p-4 bg-primary/5 flex gap-3 items-end">
                            <div className="flex-1">
                                <label className="text-xs text-slate-500 dark:text-slate-400">Nama Regu</label>
                                <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="Regu A" className="w-full mt-1 text-sm border border-border-light dark:border-border-dark rounded-lg px-3 py-2 dark:bg-background-dark dark:text-white" />
                            </div>
                            <div className="w-24">
                                <label className="text-xs text-slate-500 dark:text-slate-400">Kode</label>
                                <input value={newCode} onChange={e => setNewCode(e.target.value.toUpperCase())} placeholder="A" maxLength={4} className="w-full mt-1 text-sm border border-border-light dark:border-border-dark rounded-lg px-3 py-2 dark:bg-background-dark dark:text-white" />
                            </div>
                            <button onClick={createCrew} className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium">Simpan</button>
                            <button onClick={() => setShowNewCrew(false)} className="px-3 py-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-sm">Batal</button>
                        </div>
                    )}

                    {loading ? (
                        <div className="flex justify-center py-12"><RefreshCw size={24} className="animate-spin text-slate-400" /></div>
                    ) : crews.length === 0 ? (
                        <div className="text-center py-12 text-slate-400 dark:text-slate-500">
                            <Users size={40} className="mx-auto mb-3 opacity-30" />
                            <p className="text-sm">Belum ada regu untuk plant ini.</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                            {crews.map(c => (
                                <CrewCard
                                    key={c.id}
                                    crew={c}
                                    members={membersMap[c.id] || []}
                                    allUsers={allUsers}
                                    onSaveMembers={saveMembers}
                                    onDelete={deleteCrew}
                                />
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* ── TAB: Jadwal Mingguan ── */}
            {tab === 'schedule' && (
                <div className="space-y-4">
                    <div className="flex items-center justify-between">
                        <button onClick={() => setWeekStart(addDays(weekStart, -7))} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500"><ChevronLeft size={18} /></button>
                        <span className="text-sm font-medium dark:text-white">
                            {weekStart.toLocaleDateString('id-ID', { day: 'numeric', month: 'long' })} — {addDays(weekStart, 6).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
                        </span>
                        <button onClick={() => setWeekStart(addDays(weekStart, 7))} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500"><ChevronRight size={18} /></button>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-border-light dark:border-border-dark">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="bg-slate-50 dark:bg-slate-800">
                                    <th className="px-3 py-2.5 text-left font-medium text-slate-500 dark:text-slate-400 w-28">Shift</th>
                                    {weekDays.map(d => (
                                        <th key={d.toISOString()} className={`px-2 py-2.5 text-center font-medium text-slate-500 dark:text-slate-400 ${fmt(d) === fmt(new Date()) ? 'text-primary' : ''}`}>
                                            <div>{d.toLocaleDateString('id-ID', { weekday: 'short' })}</div>
                                            <div className="text-xs font-normal">{d.getDate()}/{d.getMonth() + 1}</div>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {shifts.map(shift => (
                                    <tr key={shift.id} className="border-t border-border-light dark:border-border-dark hover:bg-slate-50 dark:hover:bg-slate-800/50">
                                        <td className="px-3 py-2 font-medium text-slate-700 dark:text-slate-300 text-xs">
                                            <div>{shift.name}</div>
                                            <div className="text-slate-400 font-normal">{shift.start_time}–{shift.end_time}</div>
                                        </td>
                                        {weekDays.map(d => {
                                            const cell = getScheduleCell(d, shift.id);
                                            return (
                                                <td key={d.toISOString()} className="px-2 py-2 text-center">
                                                    <select
                                                        value={cell?.crew_id || ''}
                                                        onChange={e => setScheduleCell(fmt(d), shift.id, e.target.value)}
                                                        className={`text-xs border rounded-lg px-2 py-1 w-full max-w-[90px] dark:bg-background-dark dark:text-white transition-colors ${cell ? 'border-primary/40 bg-primary/5 text-primary font-medium' : 'border-border-light dark:border-border-dark text-slate-400'}`}
                                                    >
                                                        <option value="">—</option>
                                                        {crews.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                                    </select>
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <p className="text-xs text-slate-400 dark:text-slate-500">Pilih regu dari dropdown untuk setiap tanggal dan shift. Perubahan disimpan otomatis.</p>
                </div>
            )}

            {/* ── TAB: Substitusi ── */}
            {tab === 'overrides' && (
                <div className="space-y-4">
                    <div className="flex gap-3 items-end flex-wrap">
                        <div>
                            <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">Tanggal</label>
                            <input type="date" value={overrideDate} onChange={e => setOverrideDate(e.target.value)}
                                className="text-sm border border-border-light dark:border-border-dark rounded-lg px-3 py-1.5 dark:bg-surface-dark dark:text-white" />
                        </div>
                        <div>
                            <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">Shift</label>
                            <select value={overrideShift} onChange={e => setOverrideShift(e.target.value)}
                                className="text-sm border border-border-light dark:border-border-dark rounded-lg px-3 py-1.5 dark:bg-surface-dark dark:text-white">
                                {shifts.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                            </select>
                        </div>
                        <button onClick={loadOverrides} className="flex items-center gap-2 px-3 py-1.5 border border-border-light dark:border-border-dark rounded-lg text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700">
                            <RefreshCw size={14} /> Tampilkan
                        </button>
                    </div>

                    {overrides.length === 0 ? (
                        <div className="text-center py-12 text-slate-400 dark:text-slate-500">
                            <ArrowLeftRight size={36} className="mx-auto mb-3 opacity-30" />
                            <p className="text-sm">Tidak ada substitusi untuk tanggal dan shift ini.</p>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {overrides.map(ov => (
                                <div key={ov.id} className="flex items-center justify-between p-3 border border-border-light dark:border-border-dark rounded-xl bg-white dark:bg-surface-dark">
                                    <div className="text-sm space-y-0.5">
                                        <div className="font-medium dark:text-white">{ROLES.find(r => r.value === ov.role_in_crew)?.label}</div>
                                        <div className="text-slate-500 dark:text-slate-400 text-xs">
                                            {ov.original_name_manual || ov.original_user_id || '—'} → <span className="text-green-600 dark:text-green-400 font-medium">{ov.replacement_name || ov.replacement_user_id}</span>
                                        </div>
                                        {ov.reason && <div className="text-slate-400 text-xs italic">{ov.reason}</div>}
                                    </div>
                                    <button onClick={() => deleteOverride(ov.id)} className="p-1.5 rounded-lg text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"><Trash2 size={14} /></button>
                                </div>
                            ))}
                        </div>
                    )}
                    <div className="text-xs text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-800 rounded-lg p-3">
                        <strong>Info:</strong> Untuk menambah substitusi baru, gunakan ShiftSetupModal saat operator login dan pilih "Ganti Personil" atau tambahkan via tabel database secara langsung.
                    </div>
                </div>
            )}
        </div>
    );
};
