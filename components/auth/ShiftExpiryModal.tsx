/**
 * SHIFT EXPIRY MODAL
 *
 * Purpose:
 *   Modal blocking yang tampil ketika shift operator/analyst berakhir.
 *   Memaksa user untuk logout (dan login ulang dengan shift baru) atau
 *   memilih perpanjang manual (override oleh admin).
 * Caller:
 *   components/layout/AppLayout.tsx.
 * Dependencies:
 *   authStore, api, lucide-react.
 * Main exports:
 *   ShiftExpiryModal.
 * Side effects:
 *   Memanggil logout() dari authStore dan navigasi ke /login.
 */

import React, { useState } from 'react';
import { Clock, LogOut, RefreshCw, AlertTriangle } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore';
import { api } from '../../services/apiProvider';
import { useNavigate } from '@tanstack/react-router';

interface Props {
    open: boolean;
    /** Callback setelah aksi selesai — agar AppLayout reset state */
    onDismiss: () => void;
}

export function ShiftExpiryModal({ open, onDismiss }: Props) {
    const { shiftSession, userProfile, logout } = useAuthStore();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);

    if (!open) return null;

    const shiftName: string = (shiftSession as any)?.shift_name || 'Shift';
    const endTime: string = (shiftSession as any)?.shift_end_time || '';
    const userName = userProfile?.full_name || 'Anda';

    const handleLogout = async () => {
        setLoading(true);
        try {
            await api.auth.signOut();
        } catch {
            // tetap lanjut logout meski API gagal
        } finally {
            logout();
            onDismiss();
            navigate({ to: '/login' });
        }
    };

    return (
        /* Full-screen overlay — selalu di atas semua konten */
        <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm"
            aria-modal="true"
            role="alertdialog"
            aria-labelledby="shift-expiry-title"
        >
            <div className="w-full max-w-md mx-4 rounded-2xl bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                {/* Header merah */}
                <div className="bg-gradient-to-r from-red-600 to-orange-500 p-6 text-white">
                    <div className="flex items-center gap-3 mb-2">
                        <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                            <AlertTriangle size={22} />
                        </div>
                        <div>
                            <div className="text-xs font-semibold uppercase tracking-widest opacity-80">Sesi Berakhir</div>
                            <h2 id="shift-expiry-title" className="text-lg font-bold leading-tight">
                                Shift Telah Selesai
                            </h2>
                        </div>
                    </div>
                </div>

                {/* Body */}
                <div className="p-6 space-y-4">
                    {/* Info sesi */}
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-4 space-y-2 border border-slate-200 dark:border-slate-700">
                        <div className="flex items-center gap-2 text-sm">
                            <Clock size={15} className="text-slate-400" />
                            <span className="text-slate-500 dark:text-slate-400">Shift berakhir:</span>
                            <span className="font-semibold text-slate-700 dark:text-slate-200">{shiftName} {endTime && `(${endTime})`}</span>
                        </div>
                        <div className="text-sm text-slate-600 dark:text-slate-300">
                            Halo <strong>{userName}</strong>, waktu shift Anda telah habis (termasuk toleransi 10 menit).
                            Anda perlu login ulang untuk memulai sesi shift berikutnya.
                        </div>
                    </div>

                    <p className="text-xs text-slate-400 dark:text-slate-500 italic">
                        Seluruh data yang telah diinput tersimpan. Harap hubungi admin jika ada kendala.
                    </p>

                    {/* Actions */}
                    <div className="flex flex-col gap-3 pt-2">
                        <button
                            id="shift-expiry-logout-btn"
                            onClick={handleLogout}
                            disabled={loading}
                            className="flex items-center justify-center gap-2 w-full px-4 py-3 bg-red-600 hover:bg-red-700 disabled:opacity-70 text-white rounded-xl font-semibold text-sm transition-colors"
                        >
                            {loading
                                ? <RefreshCw size={16} className="animate-spin" />
                                : <LogOut size={16} />
                            }
                            {loading ? 'Memproses...' : 'Logout & Login Shift Baru'}
                        </button>
                        <p className="text-center text-xs text-slate-400 dark:text-slate-500">
                            Setelah logout, halaman login akan terbuka otomatis.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
