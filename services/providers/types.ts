/**
 * MIDLAYER API PROVIDER INTERFACE
 * 
 * Abstraction layer that allows switching between different backends
 * (Supabase, REST API, etc.) without changing UI components.
 * 
 * Usage:
 *   import { api } from '../services/apiProvider';
 *   const plants = await api.plants.getAll();
 */

import type {
  Plant, ProductionUnit, SubUnit, SiloDestination, DustDestination,
  Shift, Operator, SampleCategoryDefinition, ProductType,
  SampleDefinition, AnalysisParameter, ParameterTemplate,
  AnalysisRecord, ValidationStatus,
  UserProfile, UserRole, AccessRules, UserLoginRecord,
  AppSetting, TimeSettings, GoogleSettings, ArchivingLog, ExportLog,
  QualityTarget, TargetCategory,
  HourlyReportTemplate, HourlyReportItem,
  ShiftSetupOptions, ShiftSession, ShiftSessionInput,
  ShiftCrew, ShiftCrewMember, ShiftCrewSchedule, ShiftCrewOverride,
  EffectiveShiftCrew, CreateCrewInput, CrewMemberInput, ScheduleInput, OverrideInput,
  NcqrConfig, NcqrParameter, NcqrUserAssignment, NcqrIncident, NcqrIncidentDetail, NcqrFilter,
  CorrectionFactor,
  CementEvaluationConfig, CementEvaluationConfigInput, CementEvaluationQuery,
  CementEvaluationResponse, CementEvaluationTarget, CementEvaluationTargetInput,
  PsdAnalysisQuery, PsdAnalysisResponse, PsdImportCommitInput,
  PsdImportCommitResult, PsdImportDryRunInput, PsdImportDryRunResult,
  PsdParameterDefinition,
} from '../../types';

import type {
  MoistureBlockMaterial, MoistureBlockConfig, MoistureBlockData,
} from '../../types/moisture';

import type {
  ControlSampleType, ControlSampleParameter, ControlSampleTrueValue,
  ControlSampleRecord, ControlSampleConfig, ControlSampleStatistics,
  ControlSampleRecordInput, ControlSampleDateRange,
} from '../../types/controlSample';

import type { CementReportConfig, FeederConfigItem } from '../api/cementReportConfig';

// ============================================================================
// GENERIC TYPES
// ============================================================================

/** Standard API response wrapper */
export type ApiResponse<T> = {
  data: T;
  error?: string;
};

/** Auth session returned by the provider */
export type AuthSession = {
  user: { id: string; email: string };
  access_token: string;
};

/** Auth result from sign-in */
export type AuthResult = {
  session: AuthSession | null;
  error?: string;
};

/** Callback for auth state changes */
export type AuthCallback = (event: string, session: AuthSession | null) => void;

/** Unsubscribe function */
export type Unsubscribe = { unsubscribe: () => void } | (() => void);

/** Query filter options */
export type QueryOptions = {
  orderBy?: string;
  ascending?: boolean;
  limit?: number;
  offset?: number;
  filters?: Record<string, any>;
};

// ============================================================================
// AUTH PROVIDER
// ============================================================================

export interface AuthProvider {
  signIn(email: string, password: string): Promise<AuthResult>;
  signUp(email: string, password: string, options?: { data?: any }): Promise<AuthResult>;
  signOut(): Promise<void>;
  getSession(): Promise<{ data: { session: AuthSession | null }; error?: any }>;
  onAuthStateChange(callback: AuthCallback): { data: { subscription: Unsubscribe } };
  getUser(): Promise<{ data: { user: { id: string; email: string } | null } }>;
  getUserProfile(userId: string, forceRefresh?: boolean): Promise<UserProfile>;
  getShiftSetupOptions(): Promise<ShiftSetupOptions>;
  createShiftSession(input: ShiftSessionInput): Promise<ShiftSession>;
  clearProfileCache(): void;
  signInWithGoogle?(): Promise<AuthResult>;
  resetPassword?(email: string): Promise<{ error: any }>;
  updatePassword?(newPassword: string): Promise<{ error: any }>;
}

// ============================================================================
// DOMAIN-SPECIFIC PROVIDER INTERFACES
// ============================================================================

export interface PlantProvider {
  getAll(): Promise<Plant[]>;
  create(name: string): Promise<Plant>;
  update(id: string, updates: Partial<Plant>): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface UnitProvider {
  getAll(): Promise<ProductionUnit[]>;
  getByPlant(plantId: string): Promise<ProductionUnit[]>;
  create(plantId: string, name: string): Promise<ProductionUnit>;
  update(id: string, updates: Partial<ProductionUnit>): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface SubUnitProvider {
  getAll(): Promise<SubUnit[]>;
  getByUnit(unitId: string): Promise<SubUnit[]>;
  create(unitId: string, name: string): Promise<SubUnit>;
  update(id: string, updates: Partial<SubUnit>): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface OrgProvider {
  getShifts(): Promise<Shift[]>;
  createShift(shift: Partial<Shift>): Promise<any>;
  updateShift(id: string, updates: Partial<Shift>): Promise<void>;
  deleteShift(id: string): Promise<void>;
  getOperators(): Promise<Operator[]>;
  getActiveOperators(): Promise<Operator[]>;
  createOperator(op: Partial<Operator>): Promise<any>;
  updateOperator(id: string, updates: Partial<Operator>): Promise<void>;
  deleteOperator(id: string): Promise<void>;
  getSampleCategories(): Promise<SampleCategoryDefinition[]>;
  createSampleCategory(name: string): Promise<any>;
  updateSampleCategory(id: string, name: string): Promise<void>;
  deleteSampleCategory(id: string): Promise<void>;
  getProductTypes(): Promise<ProductType[]>;
  createProductType(name: string): Promise<any>;
  updateProductType(id: string, name: string): Promise<void>;
  deleteProductType(id: string): Promise<void>;
}

export interface SampleProvider {
  getAll(): Promise<SampleDefinition[]>;
  getBySubUnit(subUnitId: string): Promise<SampleDefinition[]>;
  getByUnit(unitId: string): Promise<SampleDefinition[]>;
  getByIds(ids: string[]): Promise<SampleDefinition[]>;
  create(sample: Partial<SampleDefinition>): Promise<SampleDefinition>;
  update(id: string, updates: Partial<SampleDefinition>): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface ParameterProvider {
  getAll(): Promise<AnalysisParameter[]>;
  getBySampleId(sampleId: string): Promise<AnalysisParameter[]>;
  create(param: Partial<AnalysisParameter>): Promise<AnalysisParameter>;
  createBulk(params: Partial<AnalysisParameter>[]): Promise<AnalysisParameter[]>;
  update(id: string, updates: Partial<AnalysisParameter>): Promise<void>;
  upsertBulk(params: Partial<AnalysisParameter>[]): Promise<void>;
  delete(id: string): Promise<void>;
  deleteBulk(ids: string[]): Promise<void>;
}

export interface TemplateProvider {
  getAll(): Promise<ParameterTemplate[]>;
  create(template: Partial<ParameterTemplate>): Promise<void>;
  update(id: string, updates: Partial<ParameterTemplate>): Promise<void>;
  delete(id: string): Promise<void>;
  deleteBatch(ids: string[]): Promise<void>;
}

export interface RecordProvider {
  getRecent(sampleIds: string[], days?: number): Promise<AnalysisRecord[]>;
  getRawByDateRange(sampleDefinitionId: string, startDate: Date, endDate: Date): Promise<AnalysisRecord[]>;
  getAggregatedReport(sampleId: string, startDate: Date, endDate: Date, interval: 'hourly' | 'daily' | 'monthly', changeoverTime: string): Promise<any[]>;
  save(record: AnalysisRecord): Promise<AnalysisRecord>;
}

export interface UserProvider {
  getAll(): Promise<UserProfile[]>;
  updateRole(userId: string, newRole: UserRole): Promise<void>;
  updateAccess(userId: string, rules: AccessRules): Promise<void>;
  getLoginHistory(userId: string, limit?: number): Promise<UserLoginRecord[]>;
  delete(userId: string): Promise<void>;
}

export interface ValidationProvider {
  getPending(operatorId: string): Promise<AnalysisRecord[]>;
  submitForValidation(recordId: string, analystId: string): Promise<void>;
  validate(recordId: string, approved: boolean, validatorId: string, notes?: string): Promise<void>;
  getPendingCount(operatorId: string): Promise<number>;
}

export interface SystemProvider {
  getRetentionDays(): Promise<number>;
  updateRetentionDays(days: number): Promise<void>;
  getTimeSettings(): Promise<TimeSettings>;
  updateTimeSettings(settings: TimeSettings): Promise<void>;
  getBackupSyncLogs(): Promise<ArchivingLog[]>;
  getExportLogs(): Promise<ExportLog[]>;
  getLastBackupSync(): Promise<string | null>;
  runManualBackupSync(): Promise<any>;
  getArchivingLogs(): Promise<ArchivingLog[]>;
  runManualArchiver(): Promise<any>;
  getRecordsToDeleteCount(beforeDate: Date, sampleId?: string): Promise<{ count: number; oldestDate: string | null }>;
  deleteOldRecords(beforeDate: Date, sampleId?: string): Promise<any>;
  getGoogleSettings(): Promise<GoogleSettings>;
  updateGoogleFolderId(folderId: string): Promise<void>;
  saveGoogleToken(refreshToken: string, session: any): Promise<void>;
  disconnectGoogleAccount(): Promise<void>;
  exportDailyReport(options?: any): Promise<any>;
  getDataEntryStatus(): Promise<boolean>;
  updateDataEntryStatus(isActive: boolean): Promise<void>;
}

export interface HourlyReportProvider {
  getTemplates(plantId: string): Promise<HourlyReportTemplate[]>;
  createTemplate(template: Partial<HourlyReportTemplate>): Promise<HourlyReportTemplate>;
  updateTemplate(id: string, updates: Partial<HourlyReportTemplate>): Promise<void>;
  deleteTemplate(id: string): Promise<void>;
  getItems(templateId: string): Promise<HourlyReportItem[]>;
  saveTemplateItems(templateId: string, items: Omit<HourlyReportItem, 'id' | 'created_at'>[]): Promise<void>;
  getRecipients(): Promise<any[]>;
  addRecipient(phone_e164: string, description?: string, plant_ids?: string[]): Promise<any>;
  updateRecipient(id: number, updates: any): Promise<void>;
  deleteRecipient(id: number): Promise<void>;
  sendToWhatsApp(params: { templateId: string; targetHour: string; targetDate: string; reportText: string }): Promise<any>;
}

export interface SiloProvider {
  getSiloDestinations(type?: 'cement' | 'rawmeal'): Promise<SiloDestination[]>;
  getAllSiloDestinations(): Promise<SiloDestination[]>;
  createSilo(silo: Partial<SiloDestination>): Promise<SiloDestination>;
  updateSilo(id: string, updates: Partial<SiloDestination>): Promise<void>;
  deleteSilo(id: string): Promise<void>;
  getDustDestinations(): Promise<DustDestination[]>;
  getAllDustDestinations(): Promise<DustDestination[]>;
  createDust(dust: Partial<DustDestination>): Promise<DustDestination>;
  updateDust(id: string, updates: Partial<DustDestination>): Promise<void>;
  deleteDust(id: string): Promise<void>;
}

export interface QualityTargetsProvider {
  getAll(): Promise<QualityTarget[]>;
  getByParameterIds(parameterIds: string[], category?: TargetCategory): Promise<QualityTarget[]>;
  getByParameterIdsAndCategory(parameterIds: string[], category: TargetCategory): Promise<QualityTarget[]>;
  upsert(target: Partial<QualityTarget>): Promise<QualityTarget>;
  delete(id: string): Promise<void>;
  deleteByParameterId(parameterId: string, category?: TargetCategory): Promise<void>;
}

export interface ExecutiveReportProvider {
  getConfig(plantId: string): Promise<any[]>;
  saveConfig(config: any): Promise<any>;
  getNotes(plantId: string, startDate: string, endDate: string): Promise<any[]>;
  saveNote(note: any): Promise<any>;
  getRecordNotes(sampleIds: string[], date: Date, dayChangeover: string): Promise<Record<string, string[]>>;
}

export interface MoistureProvider {
  getBlockConfigs(): Promise<MoistureBlockConfig[]>;
  getMoistureData(blockConfigs: MoistureBlockConfig[], year: number, month: number): Promise<MoistureBlockData[]>;
  getBlockMaterials(): Promise<MoistureBlockMaterial[]>;
  saveBlockMaterial(material: any): Promise<MoistureBlockMaterial>;
  deleteBlockMaterial(id: string): Promise<void>;
  updateBlockMaterial(id: string, updates: any): Promise<MoistureBlockMaterial>;
  updateBlockMaterialOrders(updates: { id: string; display_order: number }[]): Promise<void>;
}

export interface ControlSampleProvider {
  types: {
    getAll(): Promise<ControlSampleType[]>;
    getByPlant(plantId: string): Promise<ControlSampleType[]>;
    getById(id: string): Promise<ControlSampleType | null>;
    create(type: any): Promise<ControlSampleType>;
    update(id: string, updates: any): Promise<ControlSampleType>;
    delete(id: string): Promise<void>;
  };
  parameters: {
    getByType(typeId: string): Promise<ControlSampleParameter[]>;
    create(param: any): Promise<ControlSampleParameter>;
    update(id: string, updates: any): Promise<ControlSampleParameter>;
    delete(id: string): Promise<void>;
    bulkCreate(params: any[]): Promise<ControlSampleParameter[]>;
  };
  trueValues: {
    getByType(typeId: string): Promise<ControlSampleTrueValue[]>;
    getActive(typeId: string, date?: string): Promise<ControlSampleTrueValue | null>;
    create(trueValue: any): Promise<ControlSampleTrueValue>;
    update(id: string, updates: any): Promise<ControlSampleTrueValue>;
    delete(id: string): Promise<void>;
  };
  records: {
    getByType(typeId: string): Promise<ControlSampleRecord[]>;
    getByDateRange(typeId: string, dateRange: ControlSampleDateRange): Promise<ControlSampleRecord[]>;
    getById(id: string): Promise<ControlSampleRecord | null>;
    getByDate(typeId: string, date: string): Promise<ControlSampleRecord | null>;
    upsert(record: ControlSampleRecordInput): Promise<ControlSampleRecord>;
    create(record: ControlSampleRecordInput): Promise<ControlSampleRecord>;
    update(id: string, updates: any): Promise<ControlSampleRecord>;
    delete(id: string): Promise<void>;
  };
  config: {
    getByType(typeId: string): Promise<ControlSampleConfig[]>;
    getByParameter(typeId: string, parameterCode: string): Promise<ControlSampleConfig | null>;
    save(config: any): Promise<ControlSampleConfig>;
    bulkSave(configs: any[]): Promise<ControlSampleConfig[]>;
    delete(id: string): Promise<void>;
  };
  stats: {
    calculateStatistics(records: ControlSampleRecord[], parameterCode: string, trueValue?: number): ControlSampleStatistics | null;
    calculateAllStatistics(records: ControlSampleRecord[], parameters: ControlSampleParameter[], trueValues?: Record<string, number>): ControlSampleStatistics[];
  };
  loiConversion: {
    ignitedToDryBasis(valueIgnited: number, loi: number): number;
    dryBasisToIgnited(valueDryBasis: number, loi: number): number;
    convertAllToDryBasis(values: Record<string, number>, loi: number, excludeKeys?: string[]): Record<string, number>;
  };
}

export interface SampleBrowserProvider {
  searchRecords(filters: {
    startDate?: Date;
    endDate?: Date;
    shift?: string;
    hour?: number;
    plantId?: string;
    unitId?: string;
    subUnitId?: string;
    sampleDefinitionId?: string;
    sampleName?: string;
    parameterCondition?: {
      parameterCode: string;
      operator: '>' | '<' | '=' | '>=' | '<=' | '!=';
      value: number;
    };
    limit?: number;
    offset?: number;
  }): Promise<{ data: any[]; count: number }>;
  getBySubUnit(subUnitId: string): Promise<SampleDefinition[]>;
  getByUnit(unitId: string): Promise<SampleDefinition[]>;
  getByIds(ids: string[]): Promise<SampleDefinition[]>;
  create(sample: Partial<SampleDefinition>): Promise<SampleDefinition>;
  update(id: string, updates: Partial<SampleDefinition>): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface ParameterProvider {
  getAll(): Promise<AnalysisParameter[]>;
  getBySampleId(sampleId: string): Promise<AnalysisParameter[]>;
  create(param: Partial<AnalysisParameter>): Promise<AnalysisParameter>;
  createBulk(params: Partial<AnalysisParameter>[]): Promise<AnalysisParameter[]>;
  update(id: string, updates: Partial<AnalysisParameter>): Promise<void>;
  upsertBulk(params: Partial<AnalysisParameter>[]): Promise<void>;
  delete(id: string): Promise<void>;
  deleteBulk(ids: string[]): Promise<void>;
}

export interface TemplateProvider {
  getAll(): Promise<ParameterTemplate[]>;
  create(template: Partial<ParameterTemplate>): Promise<void>;
  update(id: string, updates: Partial<ParameterTemplate>): Promise<void>;
  delete(id: string): Promise<void>;
  deleteBatch(ids: string[]): Promise<void>;
}

export interface RecordProvider {
  getRecent(sampleIds: string[], days?: number): Promise<AnalysisRecord[]>;
  getRawByDateRange(sampleDefinitionId: string, startDate: Date, endDate: Date): Promise<AnalysisRecord[]>;
  getAggregatedReport(sampleId: string, startDate: Date, endDate: Date, interval: 'hourly' | 'daily' | 'monthly', changeoverTime: string): Promise<any[]>;
  save(record: AnalysisRecord): Promise<AnalysisRecord>;
}

export interface UserProvider {
  getAll(): Promise<UserProfile[]>;
  updateRole(userId: string, newRole: UserRole): Promise<void>;
  updateAccess(userId: string, rules: AccessRules): Promise<void>;
  getLoginHistory(userId: string, limit?: number): Promise<UserLoginRecord[]>;
  delete(userId: string): Promise<void>;
}

export interface ValidationProvider {
  getPending(operatorId: string): Promise<AnalysisRecord[]>;
  submitForValidation(recordId: string, analystId: string): Promise<void>;
  validate(recordId: string, approved: boolean, validatorId: string, notes?: string): Promise<void>;
  getPendingCount(operatorId: string): Promise<number>;
}

export interface SystemProvider {
  getRetentionDays(): Promise<number>;
  updateRetentionDays(days: number): Promise<void>;
  getTimeSettings(): Promise<TimeSettings>;
  updateTimeSettings(settings: TimeSettings): Promise<void>;
  getBackupSyncLogs(): Promise<ArchivingLog[]>;
  getExportLogs(): Promise<ExportLog[]>;
  getLastBackupSync(): Promise<string | null>;
  runManualBackupSync(): Promise<any>;
  getArchivingLogs(): Promise<ArchivingLog[]>;
  runManualArchiver(): Promise<any>;
  getRecordsToDeleteCount(beforeDate: Date, sampleId?: string): Promise<{ count: number; oldestDate: string | null }>;
  deleteOldRecords(beforeDate: Date, sampleId?: string): Promise<any>;
  getGoogleSettings(): Promise<GoogleSettings>;
  updateGoogleFolderId(folderId: string): Promise<void>;
  saveGoogleToken(refreshToken: string, session: any): Promise<void>;
  disconnectGoogleAccount(): Promise<void>;
  exportDailyReport(options?: any): Promise<any>;
  getDataEntryStatus(): Promise<boolean>;
  updateDataEntryStatus(isActive: boolean): Promise<void>;
}

export interface HourlyReportProvider {
  getTemplates(plantId: string): Promise<HourlyReportTemplate[]>;
  createTemplate(template: Partial<HourlyReportTemplate>): Promise<HourlyReportTemplate>;
  updateTemplate(id: string, updates: Partial<HourlyReportTemplate>): Promise<void>;
  deleteTemplate(id: string): Promise<void>;
  getItems(templateId: string): Promise<HourlyReportItem[]>;
  saveTemplateItems(templateId: string, items: Omit<HourlyReportItem, 'id' | 'created_at'>[]): Promise<void>;
  getRecipients(): Promise<any[]>;
  addRecipient(phone_e164: string, description?: string, plant_ids?: string[]): Promise<any>;
  updateRecipient(id: number, updates: any): Promise<void>;
  deleteRecipient(id: number): Promise<void>;
  sendToWhatsApp(params: { templateId: string; targetHour: string; targetDate: string; reportText: string }): Promise<any>;
}

export interface SiloProvider {
  getSiloDestinations(type?: 'cement' | 'rawmeal'): Promise<SiloDestination[]>;
  getAllSiloDestinations(): Promise<SiloDestination[]>;
  createSilo(silo: Partial<SiloDestination>): Promise<SiloDestination>;
  updateSilo(id: string, updates: Partial<SiloDestination>): Promise<void>;
  deleteSilo(id: string): Promise<void>;
  getDustDestinations(): Promise<DustDestination[]>;
  getAllDustDestinations(): Promise<DustDestination[]>;
  createDust(dust: Partial<DustDestination>): Promise<DustDestination>;
  updateDust(id: string, updates: Partial<DustDestination>): Promise<void>;
  deleteDust(id: string): Promise<void>;
}

export interface QualityTargetsProvider {
  getAll(): Promise<QualityTarget[]>;
  getByParameterIds(parameterIds: string[], category?: TargetCategory): Promise<QualityTarget[]>;
  getByParameterIdsAndCategory(parameterIds: string[], category: TargetCategory): Promise<QualityTarget[]>;
  upsert(target: Partial<QualityTarget>): Promise<QualityTarget>;
  delete(id: string): Promise<void>;
  deleteByParameterId(parameterId: string, category?: TargetCategory): Promise<void>;
}

export interface ExecutiveReportProvider {
  getConfig(plantId: string): Promise<any[]>;
  saveConfig(config: any): Promise<any>;
  getNotes(plantId: string, startDate: string, endDate: string): Promise<any[]>;
  saveNote(note: any): Promise<any>;
  getRecordNotes(sampleIds: string[], date: Date, dayChangeover: string): Promise<Record<string, string[]>>;
}

export interface MoistureProvider {
  getBlockConfigs(): Promise<MoistureBlockConfig[]>;
  getMoistureData(blockConfigs: MoistureBlockConfig[], year: number, month: number): Promise<MoistureBlockData[]>;
  getBlockMaterials(): Promise<MoistureBlockMaterial[]>;
  saveBlockMaterial(material: any): Promise<MoistureBlockMaterial>;
  deleteBlockMaterial(id: string): Promise<void>;
  updateBlockMaterial(id: string, updates: any): Promise<MoistureBlockMaterial>;
  updateBlockMaterialOrders(updates: { id: string; display_order: number }[]): Promise<void>;
}

export interface ControlSampleProvider {
  types: {
    getAll(): Promise<ControlSampleType[]>;
    getByPlant(plantId: string): Promise<ControlSampleType[]>;
    getById(id: string): Promise<ControlSampleType | null>;
    create(type: any): Promise<ControlSampleType>;
    update(id: string, updates: any): Promise<ControlSampleType>;
    delete(id: string): Promise<void>;
  };
  parameters: {
    getByType(typeId: string): Promise<ControlSampleParameter[]>;
    create(param: any): Promise<ControlSampleParameter>;
    update(id: string, updates: any): Promise<ControlSampleParameter>;
    delete(id: string): Promise<void>;
    bulkCreate(params: any[]): Promise<ControlSampleParameter[]>;
  };
  trueValues: {
    getByType(typeId: string): Promise<ControlSampleTrueValue[]>;
    getActive(typeId: string, date?: string): Promise<ControlSampleTrueValue | null>;
    create(trueValue: any): Promise<ControlSampleTrueValue>;
    update(id: string, updates: any): Promise<ControlSampleTrueValue>;
    delete(id: string): Promise<void>;
  };
  records: {
    getByType(typeId: string): Promise<ControlSampleRecord[]>;
    getByDateRange(typeId: string, dateRange: ControlSampleDateRange): Promise<ControlSampleRecord[]>;
    getById(id: string): Promise<ControlSampleRecord | null>;
    getByDate(typeId: string, date: string): Promise<ControlSampleRecord | null>;
    upsert(record: ControlSampleRecordInput): Promise<ControlSampleRecord>;
    create(record: ControlSampleRecordInput): Promise<ControlSampleRecord>;
    update(id: string, updates: any): Promise<ControlSampleRecord>;
    delete(id: string): Promise<void>;
  };
  config: {
    getByType(typeId: string): Promise<ControlSampleConfig[]>;
    getByParameter(typeId: string, parameterCode: string): Promise<ControlSampleConfig | null>;
    save(config: any): Promise<ControlSampleConfig>;
    bulkSave(configs: any[]): Promise<ControlSampleConfig[]>;
    delete(id: string): Promise<void>;
  };
  stats: {
    calculateStatistics(records: ControlSampleRecord[], parameterCode: string, trueValue?: number): ControlSampleStatistics | null;
    calculateAllStatistics(records: ControlSampleRecord[], parameters: ControlSampleParameter[], trueValues?: Record<string, number>): ControlSampleStatistics[];
  };
  loiConversion: {
    ignitedToDryBasis(valueIgnited: number, loi: number): number;
    dryBasisToIgnited(valueDryBasis: number, loi: number): number;
    convertAllToDryBasis(values: Record<string, number>, loi: number, excludeKeys?: string[]): Record<string, number>;
  };
}

export interface SampleBrowserProvider {
  searchRecords(filters: {
    startDate?: Date;
    endDate?: Date;
    shift?: string;
    hour?: number;
    plantId?: string;
    unitId?: string;
    subUnitId?: string;
    sampleDefinitionId?: string;
    sampleName?: string;
    parameterCondition?: {
      parameterCode: string;
      operator: '>' | '<' | '=' | '>=' | '<=' | '!=';
      value: number;
    };
    limit?: number;
    offset?: number;
  }): Promise<{ data: any[]; count: number }>;
  updateRecord(id: string, updates: any): Promise<any>;
  deleteRecord(id: string): Promise<void>;
  getRecordById(id: string): Promise<any | null>;
}

export interface AbnormalityProvider {
  getByDateRange?(startDate: string, endDate: string, plantId?: string): Promise<any[]>;
  getById?(id: string): Promise<any>;
  create?(data: any): Promise<any>;
  update?(id: string, data: any): Promise<any>;
  delete?(id: string): Promise<void>;
  getCategories(): Promise<any[]>;
  getKategoriList(sampleCategory: string): Promise<string[]>;
  getAbnormalDescList(sampleCategory: string, kategori: string): Promise<any[]>;
  getAnalysisAbnormalities(analysisRecordId: string): Promise<any[]>;
  getAnalysisAbnormalityDescriptionsMap(analysisRecordIds: string[]): Promise<Record<string, string>>;
  saveAnalysisAbnormalities(analysisRecordId: string, abnormalityRecordIds: string[]): Promise<void>;
  createAbnormalityRecord(record: any): Promise<any>;
  // Additional implemented methods in abnormalityService
  getNotesAbnormalities(filter: any): Promise<any[]>;
  getStartStopData(entityType: string, entityId: string, startDate: string, endDate: string): Promise<any>;
  getControlSampleValidation(filter: any): Promise<any[]>;
  calculateQAF(sampleId: string, parameters: any[], dateFrom: string, dateTo: string): Promise<any>;
  calculateStdDev(sampleId: string, parameters: any[], dateFrom: string, dateTo: string): Promise<any>;
  getSpiderConfig(entityType: string, entityId: string): Promise<any[]>;
  upsertSpiderConfig(configs: any[]): Promise<void>;
  getAbnormalityRecords(sampleCategory?: string): Promise<any[]>;
  getAbnormalityCountsByKategori(sampleId: string, dateFrom: string, dateTo: string): Promise<any[]>;
  updateAbnormalityRecord(id: string, record: any): Promise<any>;
  deleteAbnormalityRecord(id: string): Promise<void>;
  getAbnormalitySummaryForReport(sampleIds: string[], dateFrom: string, dateTo: string, period?: string): Promise<any>;
}

export interface NcqrProvider {
  getIncidents(filter: NcqrFilter): Promise<NcqrIncident[]>;
  getIncidentById(id: string): Promise<NcqrIncident>;
  updateResponse(id: string, data: { analisa: string; tindakan: string; pencegahan: string; response_by: string }): Promise<void>;
  verifyAndClose(id: string, data: { verifikasi: string; verified_by: string }): Promise<void>;
  getConfig(plantId: string): Promise<NcqrConfig | null>;
  upsertConfig(config: Partial<NcqrConfig>): Promise<void>;
  getParameters(subUnitId?: string): Promise<NcqrParameter[]>;
  assignParameter(subUnitId: string, parameterId: string): Promise<void>;
  removeParameter(id: string): Promise<void>;
  getUserAssignments(plantId: string): Promise<NcqrUserAssignment[]>;
  upsertUserAssignment(assignment: Partial<NcqrUserAssignment>): Promise<void>;
  removeUserAssignment: (id: string) => Promise<void>;
}

export interface CorrectionFactorProvider {
  getAll(): Promise<CorrectionFactor[]>;
  getActiveByParameterIds(parameterIds: string[]): Promise<CorrectionFactor[]>;
  getByParameterIds(parameterIds: string[]): Promise<CorrectionFactor[]>;
  getByParameterId(parameterId: string): Promise<CorrectionFactor | null>;
  upsert(factor: Partial<CorrectionFactor>): Promise<CorrectionFactor>;
  toggleActive(id: string, isActive: boolean): Promise<void>;
  delete(id: string): Promise<void>;
}


export interface CementReportConfigProvider {
  getConfig(sampleId: string): Promise<CementReportConfig | null>;
  saveConfig(sampleId: string, config: { hidden_param_codes: string[], moisture_sample_ids: string[], feeder_config?: FeederConfigItem[], chart_configs?: Record<string, any>, parameter_selected?: string[] }): Promise<CementReportConfig>;
}

export interface CementEvaluationProvider {
  getEvaluation(query: CementEvaluationQuery): Promise<CementEvaluationResponse>;
  getConfig(sampleId: string): Promise<CementEvaluationConfig | null>;
  saveConfig(sampleId: string, input: CementEvaluationConfigInput): Promise<CementEvaluationConfig>;
  getTargets(sampleId: string): Promise<CementEvaluationTarget[]>;
  saveTargets(sampleId: string, targets: CementEvaluationTargetInput[]): Promise<CementEvaluationTarget[]>;
}

export interface PsdCementAnalysisProvider {
  getReport(query: PsdAnalysisQuery): Promise<PsdAnalysisResponse>;
  getParameters(sampleId?: string): Promise<PsdParameterDefinition[]>;
  dryRunImport(input: PsdImportDryRunInput): Promise<PsdImportDryRunResult>;
  commitImport(input: PsdImportCommitInput): Promise<PsdImportCommitResult>;
}

/** Functions provider — replaces supabase.functions.invoke() */
export interface FunctionsProvider {
  invoke(name: string, options?: { body?: any }): Promise<{ data: any; error: any }>;
}

// ============================================================================
// SHIFT CREW PROVIDER
// ============================================================================

/**
 * Manajemen regu shift: CRUD regu, anggota default, jadwal harian,
 * override/substitusi, dan tim efektif per sesi.
 */
export interface ShiftCrewProvider {
  // Crews CRUD
  getCrews(plantId?: string): Promise<ShiftCrew[]>;
  createCrew(input: CreateCrewInput): Promise<ShiftCrew>;
  updateCrew(id: string, updates: Partial<ShiftCrew>): Promise<void>;
  deleteCrew(id: string): Promise<void>;

  // Crew Members
  getCrewMembers(crewId: string): Promise<ShiftCrewMember[]>;
  setCrewMembers(crewId: string, members: CrewMemberInput[]): Promise<void>;

  // Schedule
  getSchedule(date: string, shiftId?: string): Promise<ShiftCrewSchedule[]>;
  getScheduleRange(startDate: string, endDate: string): Promise<ShiftCrewSchedule[]>;
  setSchedule(schedules: ScheduleInput[]): Promise<void>;
  deleteSchedule(scheduleDate: string, shiftId: string): Promise<void>;

  // Overrides (substitusi)
  getOverrides(date: string, shiftId: string): Promise<ShiftCrewOverride[]>;
  createOverride(input: OverrideInput): Promise<ShiftCrewOverride>;
  deleteOverride(id: string): Promise<void>;

  // Effective team (anggota default + override gabungan)
  getEffectiveTeam(date: string, shiftId: string): Promise<EffectiveShiftCrew | null>;
}

// ============================================================================
// MAIN API PROVIDER INTERFACE
// ============================================================================

/**
 * The main API provider interface.
 * Every backend implementation (Supabase, REST, etc.) must implement this.
 */
export interface ApiProvider {
  smartAssistant: import('../../shared/smartAssistant/api.ts').SmartAssistantApi;
  auth: AuthProvider;
  plants: PlantProvider;
  units: UnitProvider;
  subUnits: SubUnitProvider;
  org: OrgProvider;
  samples: SampleProvider;
  parameters: ParameterProvider;
  templates: TemplateProvider;
  records: RecordProvider;
  users: UserProvider;
  validations: ValidationProvider;
  system: SystemProvider;
  reports: HourlyReportProvider;
  silo: SiloProvider;
  qualityTargets: QualityTargetsProvider;
  executiveReport: ExecutiveReportProvider;
  moisture: MoistureProvider;
  controlSample: ControlSampleProvider;
  abnormality: AbnormalityProvider;
  ncqr: NcqrProvider;
  sampleBrowser: SampleBrowserProvider;
  functions: FunctionsProvider;
  shiftCrew: ShiftCrewProvider;
  qafClinker?: any; // To support legacy/static service without circular dependency issues right away
  cementReportConfig: CementReportConfigProvider;
  cementEvaluation: CementEvaluationProvider;
  psdCementAnalysis: PsdCementAnalysisProvider;
  correctionFactors: CorrectionFactorProvider;
  qafReport?: {
    businessUnits: { getAll: (plantId?: string) => Promise<any[]>; create: (item: any) => Promise<any>; update: (id: string, updates: any) => Promise<any>; delete: (id: string) => Promise<any> };
    unitSamples: { getByUnit: (unitId: string) => Promise<any[]>; saveMappings: (unitId: string, sampleIds: string[]) => Promise<any> };
    attributeTargets: { getBySample: (sampleId: string) => Promise<any[]>; getAll: () => Promise<any[]>; upsert: (item: any) => Promise<any>; delete: (id: string) => Promise<any> };
    tonnage: { getByYear: (year: number) => Promise<any[]>; upsert: (item: any) => Promise<any>; bulkUpsert: (items: any[]) => Promise<any[]>; deleteByYearSampleMonth: (year: number, sampleId: string, month: number) => Promise<any> };
    calculate: (year: number, plantId: string) => Promise<any>;
    recalculateMonths: (year: number, plantId: string, months: number[]) => Promise<any>;
    getReport: (year: number, plantId: string) => Promise<any>;
  };
}
