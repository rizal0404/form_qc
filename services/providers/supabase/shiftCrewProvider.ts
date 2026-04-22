/**
 * SHIFT CREW — SUPABASE PROVIDER
 *
 * Purpose:
 *   Implementasi ShiftCrewProvider menggunakan Supabase JS client langsung.
 *   Mencakup CRUD regu, anggota, jadwal, override, dan komputasi tim efektif.
 * Caller:
 *   services/providers/supabase/index.ts (di-wire ke supabaseApiProvider).
 * Dependencies:
 *   supabaseClient, types/shiftCrew, types/ShiftCrewProvider.
 * Main exports:
 *   shiftCrewSupabaseProvider.
 * Side effects:
 *   DB read/write via Supabase client (Postgres RLS-protected).
 */

import { supabase } from '../../supabaseClient';
import type { ShiftCrewProvider } from '../types';
import type {
    ShiftCrew,
    ShiftCrewMember,
    ShiftCrewSchedule,
    ShiftCrewOverride,
    EffectiveShiftCrew,
    EffectiveTeamMember,
    CreateCrewInput,
    CrewMemberInput,
    ScheduleInput,
    OverrideInput,
    CrewRole,
} from '../../../types';

// ---------------------------------------------------------------------------
// Helper: throw on Supabase error
// ---------------------------------------------------------------------------
function assertNoError(error: any, context: string) {
    if (error) throw new Error(`[shiftCrew/${context}] ${error.message}`);
}

// ---------------------------------------------------------------------------
// Implementasi
// ---------------------------------------------------------------------------
export const shiftCrewSupabaseProvider: ShiftCrewProvider = {

    // -----------------------------------------------------------------------
    // Crews
    // -----------------------------------------------------------------------

    async getCrews(plantId?: string): Promise<ShiftCrew[]> {
        let q = supabase
            .from('shift_crews')
            .select('*')
            .order('display_order', { ascending: true });

        if (plantId) q = q.eq('plant_id', plantId);

        const { data, error } = await q;
        assertNoError(error, 'getCrews');
        return data ?? [];
    },

    async createCrew(input: CreateCrewInput): Promise<ShiftCrew> {
        const { data, error } = await supabase
            .from('shift_crews')
            .insert(input)
            .select()
            .single();
        assertNoError(error, 'createCrew');
        return data;
    },

    async updateCrew(id: string, updates: Partial<ShiftCrew>): Promise<void> {
        const { error } = await supabase
            .from('shift_crews')
            .update(updates)
            .eq('id', id);
        assertNoError(error, 'updateCrew');
    },

    async deleteCrew(id: string): Promise<void> {
        const { error } = await supabase
            .from('shift_crews')
            .delete()
            .eq('id', id);
        assertNoError(error, 'deleteCrew');
    },

    // -----------------------------------------------------------------------
    // Crew Members
    // -----------------------------------------------------------------------

    async getCrewMembers(crewId: string): Promise<ShiftCrewMember[]> {
        const { data, error } = await supabase
            .from('shift_crew_members')
            .select(`
                *,
                user_profiles!shift_crew_members_user_id_fkey (
                    full_name,
                    id
                )
            `)
            .eq('crew_id', crewId)
            .order('display_order', { ascending: true });

        assertNoError(error, 'getCrewMembers');

        return (data ?? []).map((row: any) => ({
            ...row,
            full_name: row.user_profiles?.full_name ?? row.name_manual ?? null,
        }));
    },

    /**
     * Set anggota regu — delete existing, insert baru.
     * Operasi sederhana karena jumlah anggota kecil (<= 4 posisi per regu).
     */
    async setCrewMembers(crewId: string, members: CrewMemberInput[]): Promise<void> {
        // 1. Hapus semua anggota existing
        const { error: delError } = await supabase
            .from('shift_crew_members')
            .delete()
            .eq('crew_id', crewId);
        assertNoError(delError, 'setCrewMembers/delete');

        if (members.length === 0) return;

        // 2. Insert baru
        const rows = members.map((m, idx) => ({
            crew_id: crewId,
            user_id: m.user_id ?? null,
            role_in_crew: m.role_in_crew,
            name_manual: m.name_manual ?? null,
            display_order: m.display_order ?? idx,
        }));

        const { error: insError } = await supabase
            .from('shift_crew_members')
            .insert(rows);
        assertNoError(insError, 'setCrewMembers/insert');
    },

    // -----------------------------------------------------------------------
    // Schedule
    // -----------------------------------------------------------------------

    async getSchedule(date: string, shiftId?: string): Promise<ShiftCrewSchedule[]> {
        let q = supabase
            .from('shift_crew_schedule')
            .select(`
                *,
                shift_crews!shift_crew_schedule_crew_id_fkey (name, code),
                shifts!shift_crew_schedule_shift_id_fkey (name, start_time, end_time)
            `)
            .eq('schedule_date', date);

        if (shiftId) q = q.eq('shift_id', shiftId);

        const { data, error } = await q;
        assertNoError(error, 'getSchedule');

        return (data ?? []).map((row: any) => ({
            ...row,
            crew_name: row.shift_crews?.name,
            crew_code: row.shift_crews?.code,
            shift_name: row.shifts?.name,
            shift_start_time: row.shifts?.start_time,
            shift_end_time: row.shifts?.end_time,
        }));
    },

    async getScheduleRange(startDate: string, endDate: string): Promise<ShiftCrewSchedule[]> {
        const { data, error } = await supabase
            .from('shift_crew_schedule')
            .select(`
                *,
                shift_crews!shift_crew_schedule_crew_id_fkey (name, code),
                shifts!shift_crew_schedule_shift_id_fkey (name, start_time, end_time)
            `)
            .gte('schedule_date', startDate)
            .lte('schedule_date', endDate)
            .order('schedule_date', { ascending: true });

        assertNoError(error, 'getScheduleRange');

        return (data ?? []).map((row: any) => ({
            ...row,
            crew_name: row.shift_crews?.name,
            crew_code: row.shift_crews?.code,
            shift_name: row.shifts?.name,
            shift_start_time: row.shifts?.start_time,
            shift_end_time: row.shifts?.end_time,
        }));
    },

    /** Bulk upsert jadwal — conflict on (schedule_date, shift_id). */
    async setSchedule(schedules: ScheduleInput[]): Promise<void> {
        if (schedules.length === 0) return;

        const { error } = await supabase
            .from('shift_crew_schedule')
            .upsert(schedules, { onConflict: 'schedule_date,shift_id' });
        assertNoError(error, 'setSchedule');
    },

    async deleteSchedule(scheduleDate: string, shiftId: string): Promise<void> {
        const { error } = await supabase
            .from('shift_crew_schedule')
            .delete()
            .eq('schedule_date', scheduleDate)
            .eq('shift_id', shiftId);
        assertNoError(error, 'deleteSchedule');
    },

    // -----------------------------------------------------------------------
    // Overrides
    // -----------------------------------------------------------------------

    async getOverrides(date: string, shiftId: string): Promise<ShiftCrewOverride[]> {
        const { data, error } = await supabase
            .from('shift_crew_overrides')
            .select('*')
            .eq('schedule_date', date)
            .eq('shift_id', shiftId);

        assertNoError(error, 'getOverrides');
        return data ?? [];
    },

    async createOverride(input: OverrideInput): Promise<ShiftCrewOverride> {
        const { data, error } = await supabase
            .from('shift_crew_overrides')
            .upsert(input, {
                onConflict: 'schedule_date,shift_id,crew_id,role_in_crew',
            })
            .select()
            .single();
        assertNoError(error, 'createOverride');
        return data;
    },

    async deleteOverride(id: string): Promise<void> {
        const { error } = await supabase
            .from('shift_crew_overrides')
            .delete()
            .eq('id', id);
        assertNoError(error, 'deleteOverride');
    },

    // -----------------------------------------------------------------------
    // Effective Team (computed — anggota default + override)
    // -----------------------------------------------------------------------

    /**
     * Komputasi tim efektif untuk satu shift pada satu tanggal.
     *
     * Algoritma:
     * 1. Ambil jadwal untuk (date, shiftId) — dapatkan crew_id
     * 2. Ambil anggota default regu tersebut
     * 3. Ambil override untuk (date, shiftId, crew_id)
     * 4. Gabungkan: tiap posisi override → ganti display_name
     *
     * Efisiensi: 3 query kecil dengan index support, tidak ada N+1.
     */
    async getEffectiveTeam(date: string, shiftId: string): Promise<EffectiveShiftCrew | null> {
        // 1. Jadwal
        const { data: schedData, error: schedError } = await supabase
            .from('shift_crew_schedule')
            .select(`
                *,
                shift_crews!shift_crew_schedule_crew_id_fkey (
                    id, plant_id, name, code, is_active, display_order, created_at, updated_at
                ),
                shifts!shift_crew_schedule_shift_id_fkey (name, start_time, end_time)
            `)
            .eq('schedule_date', date)
            .eq('shift_id', shiftId)
            .maybeSingle();

        assertNoError(schedError, 'getEffectiveTeam/schedule');
        if (!schedData) return null;

        const crewId: string = schedData.crew_id;
        const crew: ShiftCrew = {
            ...(schedData.shift_crews as any),
        };
        const schedule: ShiftCrewSchedule = {
            id: schedData.id,
            schedule_date: schedData.schedule_date,
            shift_id: schedData.shift_id,
            crew_id: schedData.crew_id,
            notes: schedData.notes,
            created_at: schedData.created_at,
            updated_at: schedData.updated_at,
            crew_name: (schedData.shift_crews as any)?.name,
            crew_code: (schedData.shift_crews as any)?.code,
            shift_name: (schedData.shifts as any)?.name,
            shift_start_time: (schedData.shifts as any)?.start_time,
            shift_end_time: (schedData.shifts as any)?.end_time,
        };

        // 2. Anggota default
        const { data: membersData, error: membersError } = await supabase
            .from('shift_crew_members')
            .select(`
                *,
                user_profiles!shift_crew_members_user_id_fkey (full_name)
            `)
            .eq('crew_id', crewId)
            .order('display_order', { ascending: true });

        assertNoError(membersError, 'getEffectiveTeam/members');

        // 3. Override
        const { data: overrideData, error: overrideError } = await supabase
            .from('shift_crew_overrides')
            .select('*')
            .eq('schedule_date', date)
            .eq('shift_id', shiftId)
            .eq('crew_id', crewId);

        assertNoError(overrideError, 'getEffectiveTeam/overrides');

        // 4. Gabungkan: buat map role → override
        const overrideByRole = new Map<string, any>();
        for (const ov of (overrideData ?? [])) {
            overrideByRole.set(ov.role_in_crew, ov);
        }

        const members: EffectiveTeamMember[] = (membersData ?? []).map((m: any) => {
            const override = overrideByRole.get(m.role_in_crew);
            const defaultName: string =
                m.user_profiles?.full_name ?? m.name_manual ?? '(tidak diset)';

            if (override) {
                return {
                    role_in_crew: m.role_in_crew as CrewRole,
                    user_id: override.replacement_user_id ?? null,
                    display_name: override.replacement_name ?? override.replacement_user_id ?? defaultName,
                    is_substitute: true,
                    substitute_reason: override.reason,
                    original_display_name: defaultName,
                };
            }

            return {
                role_in_crew: m.role_in_crew as CrewRole,
                user_id: m.user_id ?? null,
                display_name: defaultName,
                is_substitute: false,
            };
        });

        return { crew, schedule, members };
    },
};
