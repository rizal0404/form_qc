/**
 * SHIFT CREW SERVICE
 *
 * Purpose:
 *   Service layer untuk manajemen regu shift — CRUD regu, anggota default,
 *   jadwal harian, substitusi/override, dan komputasi tim efektif per sesi.
 * Caller:
 *   components/configuration/ShiftCrewConfig (admin CRUD),
 *   components/auth/ShiftSetupModal (baca efektif tim untuk pre-fill).
 * Dependencies:
 *   services/apiProvider, types/shiftCrew.
 * Main exports:
 *   shiftCrewService.
 * Side effects:
 *   DB read/write via provider (Supabase atau REST).
 */

import { api } from '../apiProvider';
import type {
    ShiftCrew,
    ShiftCrewMember,
    ShiftCrewSchedule,
    ShiftCrewOverride,
    EffectiveShiftCrew,
    CreateCrewInput,
    CrewMemberInput,
    ScheduleInput,
    OverrideInput,
} from '../../types';

export const shiftCrewService = {
    // ------------------------------------------------------------------
    // Crews
    // ------------------------------------------------------------------

    /** Ambil semua regu (filter opsional per plant). */
    async getCrews(plantId?: string): Promise<ShiftCrew[]> {
        return api.shiftCrew.getCrews(plantId);
    },

    /** Buat regu baru. */
    async createCrew(input: CreateCrewInput): Promise<ShiftCrew> {
        return api.shiftCrew.createCrew(input);
    },

    /** Update regu. */
    async updateCrew(id: string, updates: Partial<ShiftCrew>): Promise<void> {
        return api.shiftCrew.updateCrew(id, updates);
    },

    /** Hapus regu (cascade ke members, schedule, override). */
    async deleteCrew(id: string): Promise<void> {
        return api.shiftCrew.deleteCrew(id);
    },

    // ------------------------------------------------------------------
    // Crew Members
    // ------------------------------------------------------------------

    /** Ambil anggota satu regu. */
    async getCrewMembers(crewId: string): Promise<ShiftCrewMember[]> {
        return api.shiftCrew.getCrewMembers(crewId);
    },

    /**
     * Set anggota regu — upsert semua sekaligus (replace existing).
     * Hapus anggota lama yang tidak ada di input baru.
     */
    async setCrewMembers(crewId: string, members: CrewMemberInput[]): Promise<void> {
        return api.shiftCrew.setCrewMembers(crewId, members);
    },

    // ------------------------------------------------------------------
    // Schedule
    // ------------------------------------------------------------------

    /**
     * Ambil jadwal regu untuk satu tanggal.
     * Jika shiftId diberikan, filter ke shift tersebut.
     */
    async getSchedule(date: string, shiftId?: string): Promise<ShiftCrewSchedule[]> {
        return api.shiftCrew.getSchedule(date, shiftId);
    },

    /**
     * Ambil jadwal regu untuk range tanggal (untuk kalender admin).
     * date format: 'YYYY-MM-DD'
     */
    async getScheduleRange(startDate: string, endDate: string): Promise<ShiftCrewSchedule[]> {
        return api.shiftCrew.getScheduleRange(startDate, endDate);
    },

    /** Bulk upsert jadwal (bisa untuk satu hari atau range). */
    async setSchedule(schedules: ScheduleInput[]): Promise<void> {
        return api.shiftCrew.setSchedule(schedules);
    },

    /** Hapus jadwal untuk tanggal+shift tertentu. */
    async deleteSchedule(scheduleDate: string, shiftId: string): Promise<void> {
        return api.shiftCrew.deleteSchedule(scheduleDate, shiftId);
    },

    // ------------------------------------------------------------------
    // Overrides (Substitusi)
    // ------------------------------------------------------------------

    /** Ambil semua override untuk tanggal + shift tertentu. */
    async getOverrides(date: string, shiftId: string): Promise<ShiftCrewOverride[]> {
        return api.shiftCrew.getOverrides(date, shiftId);
    },

    /** Buat override substitusi. */
    async createOverride(input: OverrideInput): Promise<ShiftCrewOverride> {
        return api.shiftCrew.createOverride(input);
    },

    /** Hapus override (substitusi dibatalkan). */
    async deleteOverride(id: string): Promise<void> {
        return api.shiftCrew.deleteOverride(id);
    },

    // ------------------------------------------------------------------
    // Effective Team (computed)
    // ------------------------------------------------------------------

    /**
     * Ambil tim efektif untuk satu shift pada satu tanggal.
     * Menggabungkan: anggota default regu + override (substitusi).
     * Digunakan oleh ShiftSetupModal untuk pre-fill data tim.
     *
     * @returns null jika belum ada jadwal untuk tanggal/shift tersebut.
     */
    async getEffectiveTeam(date: string, shiftId: string): Promise<EffectiveShiftCrew | null> {
        return api.shiftCrew.getEffectiveTeam(date, shiftId);
    },
};
