/**
 * SUPABASE API PROVIDER
 * 
 * Wraps existing Supabase-based service files to conform to the ApiProvider interface.
 * This allows the existing code to work unchanged while enabling switching to REST.
 * Updated: Added shiftCrew provider (Phase 2B).
 */

import type { ApiProvider } from '../types';
import { smartAssistantService } from '../../api/smartAssistant';

// Import existing services (unchanged)
import { authService } from '../../api/auth';
import { plantService, unitService, subUnitService, orgService } from '../../api/organization';
import { sampleService, parameterService } from '../../api/samples';
import { templateService } from '../../api/templates';
import { recordService } from '../../api/records';
import { userService } from '../../api/users';
import { validationService } from '../../api/validation';
import { systemService } from '../../api/system';
import { hourlyReportService } from '../../api/hourlyReport';
import { siloService } from '../../api/silo';
import { qualityTargetsService } from '../../api/qualityTargets';
import { executiveReport } from '../../api/executiveReport';
import { moistureService } from '../../api/moisture';
import { abnormalityService } from '../../api/abnormality';
import {
    controlSampleTypeApi, controlSampleParameterApi,
    controlSampleTrueValueApi, controlSampleRecordApi,
    controlSampleConfigApi, controlSampleStatsApi, loiConversionApi
} from '../../api/controlSample';
import { supabase } from '../../supabaseClient';
import { requireSupabaseUser } from '../../supabaseSession';
import { qafClinkerService } from '../../api/qafClinker';
import { sampleBrowserService } from '../../api/sampleBrowser';
import { cementReportConfig } from '../../api/cementReportConfig';
import { qafReportService } from '../../api/qafReport';
import { shiftCrewSupabaseProvider } from './shiftCrewProvider';
import { ncqrService } from '../../api/ncqr';
import { correctionFactorService } from '../../api/correctionFactor';
import { cementEvaluationService } from '../../api/cementEvaluation';
import { psdCementAnalysisService } from '../../api/psdCementAnalysis';

/**
 * Supabase provider — wraps existing services.
 * Auth methods are adapted to match the provider interface.
 */
export const supabaseApiProvider: ApiProvider = {
    smartAssistant: smartAssistantService,
    auth: {
        signIn: async (email, password) => {
            const result = await authService.signIn(email, password);
            // Map Supabase response to our AuthResult
            return {
                session: result.data.session ? {
                    user: { id: result.data.session.user.id, email: result.data.session.user.email || '' },
                    access_token: result.data.session.access_token
                } : null,
                error: result.error?.message,
            };
        },
        signUp: async (email, password, options) => {
            const result = await authService.signUp(email, password, options);
            return {
                session: result.data.session ? {
                    user: { id: result.data.session.user.id, email: result.data.session.user.email || '' },
                    access_token: result.data.session.access_token
                } : null,
                error: result.error?.message,
            };
        },
        signOut: async () => {
            const { error } = await authService.signOut();
            if (error) throw error;
        },
        getSession: async () => {
            const result = await authService.getSession();
            return {
                data: {
                    session: result.data.session ? {
                        user: {
                            id: result.data.session.user.id,
                            email: result.data.session.user.email || '',
                        },
                        access_token: result.data.session.access_token,
                    } : null,
                },
                error: result.error,
            };
        },
        onAuthStateChange: (cb) => authService.onAuthStateChange(cb),
        getUser: async () => {
            const user = await requireSupabaseUser(supabase.auth);
            return {
                data: {
                    user: { id: user.id, email: user.email || '' },
                },
            };
        },
        getUserProfile: (userId, forceRefresh) => authService.getUserProfile(userId, forceRefresh),
        getShiftSetupOptions: () => authService.getShiftSetupOptions(),
        createShiftSession: (input) => authService.createShiftSession(input),
        clearProfileCache: () => authService.clearProfileCache(),
        resetPassword: (email) => authService.resetPassword(email),
        updatePassword: (newPassword) => authService.updatePassword(newPassword),
    },

    plants: plantService,
    units: unitService,
    subUnits: subUnitService,
    org: orgService,
    samples: sampleService,
    parameters: parameterService,
    templates: templateService,
    records: recordService,
    users: userService,
    validations: validationService,
    system: systemService,
    reports: hourlyReportService,
    silo: siloService,
    qualityTargets: qualityTargetsService,
    executiveReport: executiveReport,
    moisture: moistureService,
    abnormality: abnormalityService,
    ncqr: ncqrService,
    sampleBrowser: sampleBrowserService,

    controlSample: {
        types: controlSampleTypeApi,
        parameters: controlSampleParameterApi,
        trueValues: controlSampleTrueValueApi,
        records: controlSampleRecordApi,
        config: controlSampleConfigApi,
        stats: controlSampleStatsApi,
        loiConversion: loiConversionApi,
    },

    functions: {
        invoke: (name, options) => supabase.functions.invoke(name, options),
    },

    shiftCrew: shiftCrewSupabaseProvider,
    qafClinker: qafClinkerService,
    cementReportConfig: cementReportConfig,
    cementEvaluation: cementEvaluationService,
    psdCementAnalysis: psdCementAnalysisService,
    // QAF Report - uses REST endpoints, stub here for type compatibility
    qafReport: qafReportService,
    correctionFactors: correctionFactorService,
};
