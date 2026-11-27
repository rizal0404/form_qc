/**
 * REST API Provider Implementation
 * 
 * Implements ApiProvider interface using REST API calls to Express backend.
 * All Supabase-specific logic is replaced with standard REST endpoints.
 */

import type {
    ApiProvider, AuthProvider, PlantProvider, UnitProvider, SubUnitProvider,
    OrgProvider, SampleProvider, ParameterProvider, TemplateProvider,
    RecordProvider, UserProvider, ValidationProvider, SystemProvider,
    HourlyReportProvider, SiloProvider, QualityTargetsProvider,
    ExecutiveReportProvider, MoistureProvider, ControlSampleProvider,
    AbnormalityProvider, FunctionsProvider, SampleBrowserProvider,
    CementReportConfigProvider, CementEvaluationProvider, PsdCementAnalysisProvider,
    ShiftCrewProvider, NcqrProvider,
    CorrectionFactorProvider,
    AuthResult, AuthSession
} from '../types';

import { http, tokenManager, authEmitter } from './httpClient';
import { restSmartAssistant } from './smartAssistant';
import { qafClinkerService } from '../../api/qafClinker';

// ============================================================================
// AUTH PROVIDER
// ============================================================================

const restAuth: AuthProvider = {
    async signIn(email: string, password: string): Promise<AuthResult> {
        try {
            const data = await http.postPublic('/auth/login', { email, password });
            if (data.token && data.user) {
                const session: AuthSession = {
                    user: { id: data.user.id, email: data.user.email },
                    access_token: data.token
                };
                tokenManager.setToken(data.token);
                tokenManager.setSession(session);
                authEmitter.emit('SIGNED_IN', session);
                return { session };
            }
            return { session: null, error: data.error || 'Login failed' };
        } catch (err: any) {
            return { session: null, error: err.message };
        }
    },

    async signUp(email: string, password: string, options?: { data?: any }): Promise<AuthResult> {
        try {
            const data = await http.postPublic('/auth/register', {
                email, password, ...options?.data
            });
            if (data.token && data.user) {
                const session: AuthSession = {
                    user: { id: data.user.id, email: data.user.email },
                    access_token: data.token
                };
                tokenManager.setToken(data.token);
                tokenManager.setSession(session);
                authEmitter.emit('SIGNED_IN', session);
                return { session };
            }
            return { session: null, error: data.error };
        } catch (err: any) {
            return { session: null, error: err.message };
        }
    },

    async signOut(): Promise<void> {
        tokenManager.removeToken();
        authEmitter.emit('SIGNED_OUT', null);
    },

    async getSession() {
        const session = tokenManager.getSession();
        return { data: { session: session?.access_token === tokenManager.getToken() ? session : null } };
    },

    onAuthStateChange(callback) {
        const { data: { subscription } } = authEmitter.subscribe(callback);
        const onStorage = (event: StorageEvent) => {
            if (event.key !== 'cemlab_auth_session' && event.key !== null) return;
            const session = tokenManager.getSession();
            if (session?.access_token && session.access_token === tokenManager.getToken()) {
                callback('SIGNED_IN', session);
            } else {
                callback('SIGNED_OUT', null);
            }
        };
        window.addEventListener('storage', onStorage);
        return { data: { subscription: { unsubscribe: () => {
            subscription.unsubscribe();
            window.removeEventListener('storage', onStorage);
        } } } };
    },

    async getUser() {
        try {
            const data = await http.get('/auth/me');
            return { data: { user: data } };
        } catch {
            return { data: { user: null } };
        }
    },

    async getUserProfile(userId: string, forceRefresh = false) {
        const cacheKey = `cemlab_profile_${userId}`;
        if (forceRefresh) {
            try { sessionStorage.removeItem(cacheKey); } catch { /* continue */ }
        }
        if (!forceRefresh) {
            try {
                const cached = sessionStorage.getItem(cacheKey);
                if (cached) return JSON.parse(cached);
            } catch { /* continue */ }
        }
        const data = await http.get(`/auth/profile/${userId}`);
        try { sessionStorage.setItem(cacheKey, JSON.stringify(data)); } catch { /* silent */ }
        return data;
    },

    getShiftSetupOptions: () => http.get('/auth/shift-setup'),

    createShiftSession: (input) => http.post('/auth/shift-session', input),

    clearProfileCache() {
        const keys = Object.keys(sessionStorage).filter(k => k.startsWith('cemlab_profile_'));
        keys.forEach(k => sessionStorage.removeItem(k));
    },

    /**
     * Request password reset via local REST API.
     */
    async resetPassword(email: string) {
        try {
            await http.postPublic('/auth/reset-password', { email });
            return { error: null };
        } catch (err: any) {
            return { error: err };
        }
    },

    /**
     * Update password for the currently authenticated user via local REST API.
     */
    async updatePassword(newPassword: string) {
        try {
            await http.post('/auth/change-password', { new_password: newPassword });
            return { error: null };
        } catch (err: any) {
            return { error: err };
        }
    },
};

// ============================================================================
// CRUD PROVIDERS
// ============================================================================

const restPlants: PlantProvider = {
    getAll: () => http.get('/plants'),
    create: (name) => http.post('/plants', { name }),
    update: (id, updates) => http.patch(`/plants/${id}`, updates),
    delete: (id) => http.delete(`/plants/${id}`),
};

const restUnits: UnitProvider = {
    getAll: () => http.get('/units'),
    getByPlant: (plantId) => http.get('/units', { plant_id: plantId }),
    create: (plantId, name) => http.post('/units', { plant_id: plantId, name }),
    update: (id, updates) => http.patch(`/units/${id}`, updates),
    delete: (id) => http.delete(`/units/${id}`),
};

const restSubUnits: SubUnitProvider = {
    getAll: () => http.get('/sub-units'),
    getByUnit: (unitId) => http.get('/sub-units', { unit_id: unitId }),
    create: (unitId, name) => http.post('/sub-units', { unit_id: unitId, name }),
    update: (id, updates) => http.patch(`/sub-units/${id}`, updates),
    delete: (id) => http.delete(`/sub-units/${id}`),
};

const restOrg: OrgProvider = {
    getShifts: () => http.get('/org/shifts'),
    createShift: (shift) => http.post('/org/shifts', shift),
    updateShift: (id, updates) => http.patch(`/org/shifts/${id}`, updates),
    deleteShift: (id) => http.delete(`/org/shifts/${id}`),
    getOperators: (plantId) => http.get('/org/operators', { plant_id: plantId }),
    createOperator: (op) => http.post('/org/operators', op),
    deleteOperator: (id) => http.delete(`/org/operators/${id}`),
    getSampleCategories: () => http.get('/org/sample-categories'),
    createSampleCategory: (cat) => http.post('/org/sample-categories', cat),
    updateSampleCategory: (id, updates) => http.patch(`/org/sample-categories/${id}`, updates),
    deleteSampleCategory: (id) => http.delete(`/org/sample-categories/${id}`),
    getProductTypes: () => http.get('/org/product-types'),
    createProductType: (pt) => http.post('/org/product-types', pt),
    updateProductType: (id, updates) => http.patch(`/org/product-types/${id}`, updates),
    deleteProductType: (id) => http.delete(`/org/product-types/${id}`),
};

const restSamples: SampleProvider = {
    getAll: () => http.get('/samples'),
    getBySubUnit: (subUnitId) => http.get('/samples', { sub_unit_id: subUnitId }),
    create: (sample) => http.post('/samples', sample),
    update: (id, updates) => http.patch(`/samples/${id}`, updates),
    delete: (id) => http.delete(`/samples/${id}`),
};

const restParameters: ParameterProvider = {
    getAll: () => http.get('/parameters'),
    getBySample: (sampleId) => http.get('/parameters', { sample_id: sampleId }),
    getBySampleId: (sampleId) => http.get('/parameters', { sample_id: sampleId }),
    create: (param) => http.post('/parameters', param),
    createBulk: (params) => http.post('/parameters/bulk', { params }),
    update: (id, updates) => http.patch(`/parameters/${id}`, updates),
    upsertBulk: (params) => http.put('/parameters/bulk', { params }),
    delete: (id) => http.delete(`/parameters/${id}`),
    deleteBulk: (ids) => http.post('/parameters/delete-bulk', { ids }),
};

const restTemplates: TemplateProvider = {
    getAll: () => http.get('/templates'),
    create: (template) => http.post('/templates', template),
    update: (id, updates) => http.patch(`/templates/${id}`, updates),
    delete: (id) => http.delete(`/templates/${id}`),
    deleteBatch: (ids) => http.post('/templates/delete-batch', { ids }),
};

const restRecords: RecordProvider = {
    getRecent: (sampleIds, days = 1) =>
        http.post('/records/recent', { sample_ids: sampleIds, days }),
    getRawByDateRange: (sampleDefinitionId, startDate, endDate) =>
        http.post('/records/by-date-range', {
            sample_definition_id: sampleDefinitionId,
            start_date: startDate.toISOString(),
            end_date: endDate.toISOString(),
        }),
    getAggregatedReport: (sampleId, startDate, endDate, interval, changeoverTime) =>
        http.post('/records/aggregated', {
            sample_id: sampleId,
            start_date: startDate.toISOString(),
            end_date: endDate.toISOString(),
            interval,
            changeover_time: changeoverTime,
        }),
    save: (record) => http.post('/records', record),
};

const restUsers: UserProvider = {
    getAll: () => http.get('/users'),
    updateRole: (userId, newRole) => http.patch(`/users/${userId}/role`, { role: newRole }),
    updateAccess: (userId, rules) => http.patch(`/users/${userId}/access`, { access_rules: rules }),
    getLoginHistory: (userId, limit = 20) => http.get(`/users/${userId}/login-history`, { limit }),
    delete: (userId) => http.delete(`/users/${userId}`),
};

const restValidations: ValidationProvider = {
    getPending: (operatorId) => http.get('/validations/pending', { operator_id: operatorId }),
    submitForValidation: (recordId, analystId) =>
        http.post(`/validations/${recordId}/submit`, { analyst_id: analystId }),
    validate: (recordId, approved, validatorId, notes) =>
        http.post(`/validations/${recordId}/validate`, { approved, validator_id: validatorId, notes }),
    getPendingCount: async (operatorId) => {
        const data = await http.get('/validations/pending-count', { operator_id: operatorId });
        return data.count || 0;
    },
};

const restSystem: SystemProvider = {
    getRetentionDays: async () => {
        const data = await http.get('/system/retention-days');
        return data.value || 30;
    },
    updateRetentionDays: (days) => http.put('/system/retention-days', { days }),
    getTimeSettings: () => http.get('/system/time-settings'),
    updateTimeSettings: (settings) => http.put('/system/time-settings', settings),
    getBackupSyncLogs: () => http.get('/system/backup-sync-logs'),
    getExportLogs: () => http.get('/system/export-logs'),
    getLastBackupSync: async () => {
        const data = await http.get('/system/last-backup-sync');
        return data.value || null;
    },
    runManualBackupSync: () => http.post('/system/backup-sync'),
    getArchivingLogs: () => http.get('/system/archiving-logs'),
    runManualArchiver: () => http.post('/system/archiver'),
    getRecordsToDeleteCount: (beforeDate, sampleId) =>
        http.post('/system/records-to-delete-count', {
            before_date: beforeDate.toISOString(),
            sample_id: sampleId
        }),
    deleteOldRecords: (beforeDate, sampleId) =>
        http.post('/system/delete-old-records', {
            before_date: beforeDate.toISOString(),
            sample_id: sampleId
        }),
    getGoogleSettings: async () => ({ folderId: '', email: '', connected: false }),
    updateGoogleFolderId: async () => { /* Not used in local deployment */ },
    saveGoogleToken: async () => { /* Not used in local deployment */ },
    disconnectGoogleAccount: async () => { /* Not used in local deployment */ },
    exportDailyReport: (options) => http.post('/reports/export-daily', options || {}),
    getDataEntryStatus: async () => {
        const data = await http.get('/system/data-entry-status');
        return data.value ?? true;
    },
    updateDataEntryStatus: (isActive) => http.put('/system/data-entry-status', { is_active: isActive }),
};

const restReports: HourlyReportProvider = {
    getTemplates: (plantId) => http.get('/reports/hourly/templates', { plant_id: plantId }),
    createTemplate: (template) => http.post('/reports/hourly/templates', template),
    updateTemplate: (id, updates) => http.patch(`/reports/hourly/templates/${id}`, updates),
    deleteTemplate: (id) => http.delete(`/reports/hourly/templates/${id}`),
    getItems: (templateId) => http.get(`/reports/hourly/templates/${templateId}/items`),
    saveTemplateItems: (templateId, items) =>
        http.put(`/reports/hourly/templates/${templateId}/items`, { items }),
    getRecipients: () => http.get('/reports/hourly/recipients'),
    addRecipient: (phone_e164, description, plant_ids) =>
        http.post('/reports/hourly/recipients', { phone_e164, description, plant_ids }),
    updateRecipient: (id, updates) => http.patch(`/reports/hourly/recipients/${id}`, updates),
    deleteRecipient: (id) => http.delete(`/reports/hourly/recipients/${id}`),
    sendToWhatsApp: (params) => http.post('/reports/hourly/send-whatsapp', params),
};

const restSilo: SiloProvider = {
    getSiloDestinations: (type) => http.get('/silo/destinations', type ? { silo_type: type } : {}),
    getAllSiloDestinations: () => http.get('/silo/destinations/all'),
    createSilo: (silo) => http.post('/silo/destinations', silo),
    updateSilo: (id, updates) => http.patch(`/silo/destinations/${id}`, updates),
    deleteSilo: (id) => http.delete(`/silo/destinations/${id}`),
    getDustDestinations: () => http.get('/silo/dust-destinations', { is_active: true }),
    getAllDustDestinations: () => http.get('/silo/dust-destinations/all'),
    createDust: (dust) => http.post('/silo/dust-destinations', dust),
    updateDust: (id, updates) => http.patch(`/silo/dust-destinations/${id}`, updates),
    deleteDust: (id) => http.delete(`/silo/dust-destinations/${id}`),
};

const restQualityTargets: QualityTargetsProvider = {
    getAll: () => http.get('/quality-targets'),
    getByParameterIds: (ids, category) =>
        http.post('/quality-targets/by-parameter-ids', { parameter_ids: ids, category }),
    getByParameterIdsAndCategory: (ids, category) =>
        http.post('/quality-targets/by-parameter-ids', { parameter_ids: ids, category }),
    upsert: (target) => http.put('/quality-targets', target),
    delete: (id) => http.delete(`/quality-targets/${id}`),
    deleteByParameterId: (parameterId, category) =>
        http.post('/quality-targets/delete-by-parameter', { parameter_id: parameterId, category }),
};

const restExecutiveReport: ExecutiveReportProvider = {
    getConfig: (plantId) => http.get('/reports/executive/config', { plant_id: plantId }),
    saveConfig: (config) => http.put('/reports/executive/config', config),
    getNotes: (plantId, startDate, endDate) =>
        http.get('/reports/executive/notes', { plant_id: plantId, start_date: startDate, end_date: endDate }),
    saveNote: (note) => http.put('/reports/executive/notes', note),
    getRecordNotes: (sampleIds, date, dayChangeover) =>
        http.post('/reports/executive/record-notes', {
            sample_ids: sampleIds,
            date: date.toISOString(),
            day_changeover: dayChangeover
        }),
};

const restMoisture: MoistureProvider = {
    getBlockConfigs: () => http.get('/moisture/block-configs'),
    getMoistureData: (blockConfigs, year, month) =>
        http.post('/moisture/data', { block_configs: blockConfigs, year, month }),
    getBlockMaterials: () => http.get('/moisture/block-materials'),
    saveBlockMaterial: (material) => http.post('/moisture/block-materials', material),
    deleteBlockMaterial: (id) => http.delete(`/moisture/block-materials/${id}`),
    updateBlockMaterial: (id, updates) => http.patch(`/moisture/block-materials/${id}`, updates),
    updateBlockMaterialOrders: (updates) =>
        http.put('/moisture/block-materials/reorder', { updates }),
};

const restControlSample: ControlSampleProvider = {
    types: {
        getAll: () => http.get('/control-samples/types'),
        getByPlant: (plantId) => http.get('/control-samples/types', { plant_id: plantId }),
        getById: (id) => http.get(`/control-samples/types/${id}`),
        create: (type) => http.post('/control-samples/types', type),
        update: (id, updates) => http.patch(`/control-samples/types/${id}`, updates),
        delete: (id) => http.delete(`/control-samples/types/${id}`),
    },
    parameters: {
        getByType: (typeId) => http.get(`/control-samples/types/${typeId}/parameters`),
        create: (param) => http.post('/control-samples/parameters', param),
        update: (id, updates) => http.patch(`/control-samples/parameters/${id}`, updates),
        delete: (id) => http.delete(`/control-samples/parameters/${id}`),
        bulkCreate: (params) => http.post('/control-samples/parameters/bulk', { params }),
    },
    trueValues: {
        getByType: (typeId) => http.get(`/control-samples/types/${typeId}/true-values`),
        getActive: (typeId, date) =>
            http.get(`/control-samples/types/${typeId}/true-values/active`, date ? { date } : {}),
        create: (trueValue) => http.post('/control-samples/true-values', trueValue),
        update: (id, updates) => http.patch(`/control-samples/true-values/${id}`, updates),
        delete: (id) => http.delete(`/control-samples/true-values/${id}`),
    },
    records: {
        getByType: (typeId) => http.get(`/control-samples/types/${typeId}/records`),
        getByDateRange: (typeId, dateRange) =>
            http.get(`/control-samples/types/${typeId}/records`, {
                start_date: dateRange.startDate, end_date: dateRange.endDate
            }),
        getById: (id) => http.get(`/control-samples/records/${id}`),
        getByDate: (typeId, date) =>
            http.get(`/control-samples/types/${typeId}/records/by-date`, { date }),
        upsert: (record) => http.put('/control-samples/records', record),
        create: (record) => http.post('/control-samples/records', record),
        update: (id, updates) => http.patch(`/control-samples/records/${id}`, updates),
        delete: (id) => http.delete(`/control-samples/records/${id}`),
    },
    config: {
        getByType: (typeId) => http.get(`/control-samples/types/${typeId}/config`),
        getByParameter: (typeId, parameterCode) =>
            http.get(`/control-samples/types/${typeId}/config/${parameterCode}`),
        save: (config) => http.put('/control-samples/config', config),
        bulkSave: (configs) => http.put('/control-samples/config/bulk', { configs }),
        delete: (id) => http.delete(`/control-samples/config/${id}`),
    },
    // Pure computation — no backend needed, same logic as existing
    stats: {
        calculateStatistics(records, parameterCode, trueValue) {
            const values = records
                .map(r => r.values[parameterCode])
                .filter((v): v is number => v !== null && v !== undefined && !isNaN(v));
            if (values.length === 0) return null;
            const count = values.length;
            const sum = values.reduce((a, v) => a + v, 0);
            const average = sum / count;
            const squaredDiffs = values.map(v => Math.pow(v - average, 2));
            const variance = count > 1 ? squaredDiffs.reduce((a, v) => a + v, 0) / (count - 1) : 0;
            const stdDev = Math.sqrt(variance);
            return {
                parameterCode,
                average: Number(average.toFixed(4)),
                stdDev: Number(stdDev.toFixed(4)),
                precision: Number((3 * stdDev).toFixed(4)),
                bias: Number(((trueValue ?? 0) - average).toFixed(4)),
                count,
                min: Number(Math.min(...values).toFixed(4)),
                max: Number(Math.max(...values).toFixed(4)),
                trueValue,
            };
        },
        calculateAllStatistics(records, parameters, trueValues) {
            return parameters
                .map(p => restControlSample.stats.calculateStatistics(records, p.code, trueValues?.[p.code]))
                .filter((s): s is NonNullable<typeof s> => s !== null);
        },
    },
    loiConversion: {
        ignitedToDryBasis: (v, loi) => v * ((100 - loi) / 100),
        dryBasisToIgnited: (v, loi) => v / ((100 - loi) / 100),
        convertAllToDryBasis(values, loi, excludeKeys = ['LOI']) {
            const result: Record<string, number> = {};
            for (const [key, value] of Object.entries(values)) {
                result[key] = excludeKeys.includes(key) ? value : value * ((100 - loi) / 100);
            }
            return result;
        },
    },
};

const restAbnormality: AbnormalityProvider = {
    getByDateRange: (startDate, endDate, plantId) =>
        http.get('/abnormality', { start_date: startDate, end_date: endDate, plant_id: plantId }),
    getById: (id) => http.get(`/abnormality/${id}`),
    create: (data) => http.post('/abnormality', data),
    update: (id, data) => http.patch(`/abnormality/${id}`, data),
    delete: (id) => http.delete(`/abnormality/${id}`),
    getCategories: () => http.get('/abnormality/categories'),
    getKategoriList: (sampleCategory) =>
        http.get('/abnormality/kategori-list', { sample_category: sampleCategory }),
    getAbnormalDescList: (sampleCategory, kategori) =>
        http.get('/abnormality/desc-list', { sample_category: sampleCategory, kategori }),
    getAnalysisAbnormalities: (recordId) =>
        http.get(`/abnormality/analysis/${recordId}`),
    getAnalysisAbnormalityDescriptionsMap: (recordIds) =>
        http.post('/abnormality/analysis-map', { record_ids: recordIds }),
    saveAnalysisAbnormalities: (analysisRecordId, abnormalityRecordIds) =>
        http.post('/abnormality/analysis-save', {
            analysis_record_id: analysisRecordId,
            abnormality_record_ids: abnormalityRecordIds,
        }),
    createAbnormalityRecord: (record) => http.post('/abnormality', record),
    getNotesAbnormalities: (filter) => http.post('/abnormality/notes', filter),
    getStartStopData: (entityType, entityId, startDate, endDate) =>
        http.post('/abnormality/start-stop', {
            entity_type: entityType,
            entity_id: entityId,
            start_date: startDate,
            end_date: endDate,
        }),
    getControlSampleValidation: (filter) =>
        http.post('/abnormality/control-sample-validation', filter),
    calculateQAF: (sampleId, parameters, dateFrom, dateTo) =>
        http.post('/abnormality/calculate-qaf', {
            sample_id: sampleId,
            parameter_codes: parameters,
            start_date: dateFrom,
            end_date: dateTo,
        }),
    calculateStdDev: (sampleId, parameters, dateFrom, dateTo) =>
        http.post('/abnormality/calculate-stddev', {
            sample_id: sampleId,
            parameter_codes: parameters,
            start_date: dateFrom,
            end_date: dateTo,
        }),
    getSpiderConfig: (entityType, entityId) =>
        http.get('/abnormality/spider-config', { entity_type: entityType, entity_id: entityId }),
    upsertSpiderConfig: (configs) =>
        http.put('/abnormality/spider-config', { configs }),
    getAbnormalityRecords: (sampleCategory) =>
        http.get('/abnormality/records', sampleCategory ? { sample_category: sampleCategory } : {}),
    getAbnormalityCountsByKategori: (sampleId, dateFrom, dateTo) =>
        http.post('/abnormality/counts-by-kategori', {
            sample_id: sampleId,
            date_from: dateFrom,
            date_to: dateTo,
        }),
    updateAbnormalityRecord: (id, record) => http.patch(`/abnormality/${id}`, record),
    deleteAbnormalityRecord: (id) => http.delete(`/abnormality/${id}`),
    getAbnormalitySummaryForReport: (sampleIds, dateFrom, dateTo, period = 'daily') =>
        http.post('/abnormality/summary', {
            sample_ids: sampleIds,
            date_from: dateFrom,
            date_to: dateTo,
            period,
        }),
};

const restFunctions: FunctionsProvider = {
    async invoke(name: string, options?: { body?: any }) {
        try {
            const data = await http.post(`/functions/${name}`, options?.body);
            return { data, error: null };
        } catch (err: any) {
            return { data: null, error: err };
        }
    }
};

const restSampleBrowser: SampleBrowserProvider = {
    searchRecords: (filters) => {
        const body: Record<string, any> = {};
        if (filters.startDate) body.start_date = filters.startDate.toISOString();
        if (filters.endDate) body.end_date = filters.endDate.toISOString();
        if (filters.shift) body.shift = filters.shift;
        if (filters.hour !== undefined) body.hour = filters.hour;
        if (filters.plantId) body.plant_id = filters.plantId;
        if (filters.unitId) body.unit_id = filters.unitId;
        if (filters.subUnitId) body.sub_unit_id = filters.subUnitId;
        if (filters.sampleDefinitionId) body.sample_definition_id = filters.sampleDefinitionId;
        if (filters.sampleName) body.sample_name = filters.sampleName;
        if (filters.parameterCondition) body.parameter_condition = filters.parameterCondition;
        if (filters.limit !== undefined) body.limit = filters.limit;
        if (filters.offset !== undefined) body.offset = filters.offset;
        return http.post('/sample-browser/search', body);
    },
    updateRecord: (id, updates) => http.patch(`/sample-browser/records/${id}`, updates),
    deleteRecord: (id) => http.delete(`/sample-browser/records/${id}`),
    getRecordById: (id) => http.get(`/sample-browser/records/${id}`),
};

const restCementReportConfig: CementReportConfigProvider = {
    getConfig: (sampleId) => http.get('/reports/cement/config', { sample_id: sampleId }),
    saveConfig: (sampleId, config) => http.put('/reports/cement/config', { sample_id: sampleId, ...config }),
};

const restCementEvaluation: CementEvaluationProvider = {
    getEvaluation: (query) =>
        http.get('/cement-evaluation', {
            sample_id: query.sampleId,
            start_date: query.startDate,
            end_date: query.endDate,
        }),
    getConfig: (sampleId) =>
        http.get(`/cement-evaluation/config/${sampleId}`),
    saveConfig: (sampleId, input) =>
        http.put(`/cement-evaluation/config/${sampleId}`, input),
    getTargets: (sampleId) =>
        http.get(`/cement-evaluation/targets/${sampleId}`),
    saveTargets: (sampleId, targets) =>
        http.put(`/cement-evaluation/targets/${sampleId}`, { targets }),
};

const restPsdCementAnalysis: PsdCementAnalysisProvider = {
    getReport: (query) => http.get('/psd-cements-analysis', {
        plant_id: query.plantIds?.join(','),
        cement_sample_id: query.cementSampleIds?.join(','),
        start_date: query.startDate,
        end_date: query.endDate,
        source_sample_name: query.sourceSampleName,
        issue_severity: query.issueSeverity,
        parameter_code: query.parameterCodes?.join(','),
        page: query.page,
        page_size: query.pageSize,
        sort: query.sort,
    }),
    getParameters: (sampleId) => http.get(
        '/psd-cements-analysis/parameters',
        sampleId ? { sample_id: sampleId } : undefined,
    ),
    dryRunImport: (input) =>
        http.post('/psd-cements-analysis/import/dry-run', input),
    commitImport: (input) =>
        http.post('/psd-cements-analysis/import/commit', input),
};

const restQafReport = {
    businessUnits: {
        getAll: (plantId?: string) => http.get('/qaf-report/business-units', plantId ? { plant_id: plantId } : {}),
        create: (data: any) => http.post('/qaf-report/business-units', data),
        update: (id: string, data: any) => http.patch(`/qaf-report/business-units/${id}`, data),
        delete: (id: string) => http.delete(`/qaf-report/business-units/${id}`),
    },
    unitSamples: {
        getByUnit: (unitId: string) => http.get(`/qaf-report/unit-samples/${unitId}`),
        saveMappings: (unitId: string, sampleIds: string[]) => http.post(`/qaf-report/unit-samples/${unitId}`, { sample_ids: sampleIds }),
    },
    attributeTargets: {
        getBySample: (sampleId: string) => http.get(`/qaf-report/attribute-targets/${sampleId}`),
        getAll: () => http.get('/qaf-report/attribute-targets'),
        upsert: (data: any) => http.post('/qaf-report/attribute-targets', data),
        delete: (id: string) => http.delete(`/qaf-report/attribute-targets/${id}`),
    },
    tonnage: {
        getByYear: (year: number) => http.get('/qaf-report/tonnage', { year }),
        upsert: (data: any) => http.post('/qaf-report/tonnage', data),
        bulkUpsert: (items: any[]) => http.post('/qaf-report/tonnage/bulk', { items }),
        deleteByYearSampleMonth: (year: number, sampleId: string, month: number) =>
            http.delete('/qaf-report/tonnage', { year, sample_id: sampleId, month }),
    },
    calculate: (year: number, plantId: string) => http.get('/qaf-report/calculate', { year, plant_id: plantId }),
    recalculateMonths: (year: number, plantId: string, months: number[]) => http.post('/qaf-report/recalculate', { year, plant_id: plantId, months }),
    getReport: (year: number, plantId: string) => http.get('/qaf-report/report', { year, plant_id: plantId }),
};

// ============================================================================
// SHIFT CREW PROVIDER (REST stubs — forward to backend)
// ============================================================================

const restShiftCrew: ShiftCrewProvider = {
    getCrews: (plantId) =>
        http.get('/shift-crews', plantId ? { plant_id: plantId } : {}),
    createCrew: (input) => http.post('/shift-crews', input),
    updateCrew: (id, updates) => http.patch(`/shift-crews/${id}`, updates),
    deleteCrew: (id) => http.delete(`/shift-crews/${id}`),

    getCrewMembers: (crewId) => http.get(`/shift-crews/${crewId}/members`),
    setCrewMembers: (crewId, members) =>
        http.put(`/shift-crews/${crewId}/members`, { members }),

    getSchedule: (date, shiftId) =>
        http.get('/shift-crew-schedule', shiftId ? { date, shift_id: shiftId } : { date }),
    getScheduleRange: (startDate, endDate) =>
        http.get('/shift-crew-schedule/range', { start_date: startDate, end_date: endDate }),
    setSchedule: (schedules) =>
        http.post('/shift-crew-schedule', { schedules }),
    deleteSchedule: (scheduleDate, shiftId) =>
        http.delete('/shift-crew-schedule', { schedule_date: scheduleDate, shift_id: shiftId }),

    getOverrides: (date, shiftId) =>
        http.get('/shift-crew-overrides', { date, shift_id: shiftId }),
    createOverride: (input) => http.post('/shift-crew-overrides', input),
    deleteOverride: (id) => http.delete(`/shift-crew-overrides/${id}`),

    getEffectiveTeam: (date, shiftId) =>
        http.get('/shift-crew-effective', { date, shift_id: shiftId }),
};

const restNcqr: NcqrProvider = {
    getIncidents: (filter) => http.get('/ncqr/incidents', filter),
    getIncidentById: (id) => http.get(`/ncqr/incidents/${id}`),
    updateResponse: (id, data) => http.post(`/ncqr/incidents/${id}/response`, data),
    verifyAndClose: (id, data) => http.post(`/ncqr/incidents/${id}/verify`, data),
    getConfig: (plantId) => http.get('/ncqr/config', { plant_id: plantId }),
    upsertConfig: (config) => http.post('/ncqr/config', config),
    getParameters: (subUnitId) => http.get('/ncqr/parameters', subUnitId ? { sub_unit_id: subUnitId } : {}),
    assignParameter: (subUnitId, parameterId) => http.post('/ncqr/parameters', { sub_unit_id: subUnitId, parameter_id: parameterId }),
    removeParameter: (id) => http.delete(`/ncqr/parameters/${id}`),
    getUserAssignments: (plantId) => http.get('/ncqr/user-assignments', { plant_id: plantId }),
    upsertUserAssignment: (assignment) => http.post('/ncqr/user-assignments', assignment),
    removeUserAssignment: (id) => http.delete(`/ncqr/user-assignments/${id}`),
};

const restCorrectionFactors: CorrectionFactorProvider = {
    getAll: () => http.get('/correction-factors'),
    getActiveByParameterIds: (ids) =>
        http.post('/correction-factors/active-by-params', { parameter_ids: ids }),
    getByParameterIds: (ids) =>
        http.post('/correction-factors/by-params', { parameter_ids: ids }),
    getByParameterId: (parameterId) =>
        http.get(`/correction-factors/by-param/${parameterId}`),
    upsert: (factor) => http.put('/correction-factors', factor),
    toggleActive: (id, isActive) =>
        http.patch(`/correction-factors/${id}/toggle`, { is_active: isActive }),
    delete: (id) => http.delete(`/correction-factors/${id}`),
};

// ============================================================================
// EXPORT
// ============================================================================

export const restApiProvider: ApiProvider = {
    smartAssistant: restSmartAssistant,
    auth: restAuth,
    plants: restPlants,
    units: restUnits,
    subUnits: restSubUnits,
    org: restOrg,
    samples: restSamples,
    parameters: restParameters,
    templates: restTemplates,
    records: restRecords,
    users: restUsers,
    validations: restValidations,
    system: restSystem,
    reports: restReports,
    silo: restSilo,
    qualityTargets: restQualityTargets,
    executiveReport: restExecutiveReport,
    moisture: restMoisture,
    controlSample: restControlSample,
    abnormality: restAbnormality,
    ncqr: restNcqr,
    sampleBrowser: restSampleBrowser,
    functions: restFunctions,
    shiftCrew: restShiftCrew,
    qafClinker: qafClinkerService,
    cementReportConfig: restCementReportConfig,
    cementEvaluation: restCementEvaluation,
    psdCementAnalysis: restPsdCementAnalysis,
    correctionFactors: restCorrectionFactors,
    qafReport: restQafReport,
};
