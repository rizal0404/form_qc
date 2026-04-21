/**
 * SUPABASE API PROVIDER
 * 
 * Wraps existing Supabase-based service files to conform to the ApiProvider interface.
 * This allows the existing code to work unchanged while enabling switching to REST.
 */

import type { ApiProvider } from '../types';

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
import { qafClinkerService } from '../../api/qafClinker';
import { sampleBrowserService } from '../../api/sampleBrowser';
import { cementReportConfig } from '../../api/cementReportConfig';
import { qafReportService } from '../../api/qafReport';

/**
 * Supabase provider — wraps existing services.
 * Auth methods are adapted to match the provider interface.
 */
export const supabaseApiProvider: ApiProvider = {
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
        signOut: () => authService.signOut(),
        getSession: () => authService.getSession(),
        onAuthStateChange: (cb) => authService.onAuthStateChange(cb),
        getUser: () => supabase.auth.getUser(),
        getUserProfile: (userId, forceRefresh) => authService.getUserProfile(userId, forceRefresh),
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

    qafClinker: qafClinkerService,
    cementReportConfig: cementReportConfig,
    // QAF Report - uses REST endpoints, stub here for type compatibility
    qafReport: qafReportService,
};
