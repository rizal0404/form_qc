/**
 * SHIFT CREW TYPES
 *
 * Purpose:
 *   Type definitions untuk manajemen regu shift — definisi regu, anggota
 *   default, jadwal harian, substitusi, dan efektif tim per sesi.
 * Caller:
 *   services/api/shiftCrew, components/configuration/ShiftCrewConfig,
 *   components/auth/ShiftSetupModal.
 * Dependencies:
 *   Tidak ada dependensi type lain.
 * Main exports:
 *   ShiftCrew, ShiftCrewMember, ShiftCrewSchedule, ShiftCrewOverride,
 *   EffectiveTeamMember, CrewMemberInput, ScheduleInput, OverrideInput.
 * Side effects:
 *   None.
 */

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------

/** Definisi satu regu (A, B, C, D) yang terkait dengan satu plant. */
export type ShiftCrew = {
    id: string;
    plant_id: string;
    name: string;          // 'Regu A'
    code: string;          // 'A'
    is_active: boolean;
    display_order: number;
    created_at: string;
    updated_at: string;
};

/** Peran personil dalam regu. */
export type CrewRole = 'operator' | 'analyst_1' | 'analyst_2' | 'other';

/** Anggota default (struktural) satu regu. */
export type ShiftCrewMember = {
    id: string;
    crew_id: string;
    user_id: string | null;       // null jika manual entry
    role_in_crew: CrewRole;
    name_manual: string | null;   // nama manual jika user tidak terdaftar
    display_order: number;
    created_at: string;
    updated_at: string;
    // Joined fields (dari user_profiles)
    full_name?: string;
    email?: string;
};

/** Jadwal regu ke shift untuk satu tanggal. */
export type ShiftCrewSchedule = {
    id: string;
    schedule_date: string;   // 'YYYY-MM-DD'
    shift_id: string;
    crew_id: string;
    notes: string | null;
    created_at: string;
    updated_at: string;
    // Joined fields
    crew_name?: string;
    crew_code?: string;
    shift_name?: string;
    shift_start_time?: string;
    shift_end_time?: string;
};

/** Substitusi/override personil untuk tanggal dan shift tertentu. */
export type ShiftCrewOverride = {
    id: string;
    schedule_date: string;
    shift_id: string;
    crew_id: string;
    role_in_crew: CrewRole;
    original_user_id: string | null;
    original_name_manual: string | null;
    replacement_user_id: string | null;
    replacement_name: string | null;    // nama manual pengganti
    reason: string | null;
    created_at: string;
};

// ---------------------------------------------------------------------------
// Derived / Computed Types
// ---------------------------------------------------------------------------

/**
 * Tim efektif untuk satu shift pada satu tanggal.
 * Menggabungkan anggota default regu dengan override (substitusi).
 */
export type EffectiveTeamMember = {
    role_in_crew: CrewRole;
    /** ID user terdaftar, null jika manual. */
    user_id: string | null;
    /** Nama yang akan ditampilkan. */
    display_name: string;
    /** true jika personil ini adalah substitusi (bukan anggota default). */
    is_substitute: boolean;
    /** Alasan substitusi jika is_substitute = true. */
    substitute_reason?: string | null;
    /** Nama asli personil yang digantikan. */
    original_display_name?: string | null;
};

/**
 * Hasil lengkap query jadwal hari ini —
 * mencakup info regu, tim efektif, dan info shift.
 */
export type EffectiveShiftCrew = {
    crew: ShiftCrew;
    schedule: ShiftCrewSchedule;
    members: EffectiveTeamMember[];
};

// ---------------------------------------------------------------------------
// Input Types (untuk create/update)
// ---------------------------------------------------------------------------

export type CrewMemberInput = {
    role_in_crew: CrewRole;
    user_id?: string | null;
    name_manual?: string | null;
    display_order?: number;
};

export type ScheduleInput = {
    schedule_date: string;   // 'YYYY-MM-DD'
    shift_id: string;
    crew_id: string;
    notes?: string | null;
};

export type OverrideInput = {
    schedule_date: string;
    shift_id: string;
    crew_id: string;
    role_in_crew: CrewRole;
    original_user_id?: string | null;
    original_name_manual?: string | null;
    replacement_user_id?: string | null;
    replacement_name?: string | null;
    reason?: string | null;
};

export type CreateCrewInput = {
    plant_id: string;
    name: string;
    code: string;
    display_order?: number;
};
