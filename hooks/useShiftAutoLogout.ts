/**
 * USE SHIFT AUTO LOGOUT
 *
 * Purpose:
 *   Client-side timer yang memantau expiry shift aktif untuk operator/analyst.
 *   Trigger modal "Shift Berakhir" setelah shift_end_time + grace period (10 menit).
 * Caller:
 *   components/layout/AppLayout.tsx.
 * Dependencies:
 *   stores/authStore, services/timeUtils.
 * Main exports:
 *   useShiftAutoLogout.
 * Side effects:
 *   Sets setTimeout/setInterval. Clears timers on unmount/shift change.
 *
 * GRACE PERIOD: 10 menit setelah shift_end_time (sesuai konfirmasi user).
 *
 * Edge cases yang ditangani:
 *   - Tab idle: saat fokus kembali, cek langsung apakah shift sudah expired.
 *   - Midnight-crossing shift (misal 23:00-07:00): gunakan Date epoch comparison.
 *   - Shift session null (admin/manager): tidak ada timer.
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { useAuthStore } from '../stores/authStore';

const GRACE_PERIOD_MS = 10 * 60 * 1000; // 10 menit
const CHECK_INTERVAL_MS = 60 * 1000;    // cek setiap 1 menit

/**
 * Parse "HH:MM" ke menit dari tengah malam.
 */
function timeStrToMinutes(timeStr: string): number {
    const [h, m] = timeStr.split(':').map(Number);
    return h * 60 + m;
}

/**
 * Hitung epoch (ms) saat shift_end_time + grace_period pada tanggal tertentu.
 * Menangani midnight-crossing: jika end < start, shift berakhir keesokan harinya.
 */
function getExpiryEpoch(
    shiftEndTime: string,    // "HH:MM"
    shiftStartTime: string,  // "HH:MM" — untuk deteksi midnight-crossing
    sessionStartedAt: string // ISO string saat session dibuat
): number {
    const sessionStart = new Date(sessionStartedAt);

    const startMin = timeStrToMinutes(shiftStartTime);
    const endMin = timeStrToMinutes(shiftEndTime);

    // Base date: hari saat session dimulai
    const base = new Date(sessionStart);
    base.setSeconds(0, 0);
    base.setHours(Math.floor(endMin / 60), endMin % 60, 0, 0);

    // Midnight-crossing: end < start → shift berakhir keesokan harinya
    if (endMin <= startMin) {
        base.setDate(base.getDate() + 1);
    }

    return base.getTime() + GRACE_PERIOD_MS;
}

export interface ShiftAutoLogoutState {
    /** true ketika shift sudah expired + grace period habis */
    isShiftExpired: boolean;
    /** Menit tersisa sebelum shift expired (termasuk grace period). null jika tidak ada shift aktif. */
    minutesRemaining: number | null;
    /** Dismiss (reset) setelah user memilih aksi di ShiftExpiryModal */
    dismiss: () => void;
}

export function useShiftAutoLogout(): ShiftAutoLogoutState {
    const shiftSession = useAuthStore(s => s.shiftSession);
    const userProfile = useAuthStore(s => s.userProfile);

    const [isShiftExpired, setIsShiftExpired] = useState(false);
    const [minutesRemaining, setMinutesRemaining] = useState<number | null>(null);

    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const expiryEpochRef = useRef<number | null>(null);

    const clearTimers = useCallback(() => {
        if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
        if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
    }, []);

    const checkExpiry = useCallback(() => {
        if (!expiryEpochRef.current) return;
        const now = Date.now();
        const remaining = expiryEpochRef.current - now;
        if (remaining <= 0) {
            setIsShiftExpired(true);
            setMinutesRemaining(0);
            clearTimers();
        } else {
            setMinutesRemaining(Math.ceil(remaining / 60_000));
        }
    }, [clearTimers]);

    useEffect(() => {
        clearTimers();
        setIsShiftExpired(false);
        setMinutesRemaining(null);
        expiryEpochRef.current = null;

        // Hanya operator dan analyst yang perlu auto-logout
        const role = userProfile?.role;
        if (role !== 'operator' && role !== 'analyst') return;
        if (!shiftSession) return;

        // Butuh shift_end_time dan shift_start_time dari session
        const endTime: string | undefined = (shiftSession as any).shift_end_time;
        const startTime: string | undefined = (shiftSession as any).shift_start_time;
        const createdAt: string | undefined = (shiftSession as any).created_at;

        if (!endTime || !startTime || !createdAt) return;

        const expiry = getExpiryEpoch(endTime, startTime, createdAt);
        expiryEpochRef.current = expiry;

        const now = Date.now();
        const delay = expiry - now;

        // Sudah expired sebelum render (misal user buka tab lama)
        if (delay <= 0) {
            setIsShiftExpired(true);
            setMinutesRemaining(0);
            return;
        }

        setMinutesRemaining(Math.ceil(delay / 60_000));

        // Timer utama: trigger tepat saat expiry
        timerRef.current = setTimeout(() => {
            setIsShiftExpired(true);
            setMinutesRemaining(0);
            clearTimers();
        }, delay);

        // Interval 1 menit untuk update minutesRemaining
        intervalRef.current = setInterval(checkExpiry, CHECK_INTERVAL_MS);

        return clearTimers;
    }, [shiftSession, userProfile?.role, clearTimers, checkExpiry]);

    // Handle tab kembali fokus — cek langsung
    useEffect(() => {
        const onFocus = () => checkExpiry();
        window.addEventListener('focus', onFocus);
        return () => window.removeEventListener('focus', onFocus);
    }, [checkExpiry]);

    const dismiss = useCallback(() => {
        setIsShiftExpired(false);
        setMinutesRemaining(null);
        clearTimers();
    }, [clearTimers]);

    return { isShiftExpired, minutesRemaining, dismiss };
}
