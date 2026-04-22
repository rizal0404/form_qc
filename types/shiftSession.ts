/**
 * SHIFT SESSION TYPES
 *
 * Purpose:
 *   Type definitions for login-time shift assignment and team selection.
 * Caller:
 *   authStore, auth providers, login pages, shift setup modal.
 * Dependencies:
 *   organization.ts for Shift.
 * Main exports:
 *   ShiftSession, ShiftSetupOptions, ShiftSessionInput.
 * Side effects:
 *   None.
 */

import type { Shift } from './organization';

export type ShiftSelectionMode = 'auto' | 'manual';

export type ShiftSetupAnalystOption = {
    id: string;
    full_name: string;
};

export type ShiftSession = {
    id: string;
    user_id: string;
    shift_id: string;
    shift_name: string;
    shift_code: string;
    shift_start_time: string;
    shift_end_time: string;
    selection_mode: ShiftSelectionMode;
    operator_name: string;
    analyst_1_user_id?: string | null;
    analyst_1_name?: string | null;
    analyst_2_user_id?: string | null;
    analyst_2_name?: string | null;
    other_team_member?: string | null;
    created_at: string;
};

export type ShiftSetupOptions = {
    required: boolean;
    assigned_shift_id?: string | null;
    shifts: Shift[];
    analysts: ShiftSetupAnalystOption[];
};

export type ShiftSessionInput = {
    shift_id: string;
    selection_mode: ShiftSelectionMode;
    analyst_1_user_id?: string | null;
    analyst_2_user_id?: string | null;
    other_team_member?: string | null;
};
