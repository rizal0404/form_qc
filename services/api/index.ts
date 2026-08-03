/**
 * API SERVICE LAYER (Repository Pattern)
 * 
 * Unified export of all service modules for easy consumption.
 * Updated to support Tiered Storage (Hot vs Cold Data).
 */

// Individual service exports for granular imports
export { authService } from './auth';
export { userService } from './users';
export { plantService, unitService, subUnitService, orgService } from './organization';
export { sampleService, parameterService } from './samples';
export { templateService } from './templates';
export { recordService } from './records';
export { systemService } from './system';
export { validationService } from './validation';
export { hourlyReportService } from './hourlyReport';
export { siloService } from './silo';
export { moistureService } from './moisture';
export { qualityTargetsService } from './qualityTargets';
export { qafClinkerService } from './qafClinker';
export { cementReportConfig } from './cementReportConfig';
export { labComparisonService } from './labComparison';
export { executiveReport } from './executiveReport';
export { sampleBrowserService } from './sampleBrowser';
export { abnormalityService } from './abnormality';
export { ncqrService } from './ncqr';
export { correctionFactorService } from './correctionFactor';
export { cementEvaluationService } from './cementEvaluation';

// Import for unified api object
import { authService } from './auth';
import { userService } from './users';
import { plantService, unitService, subUnitService, orgService } from './organization';
import { sampleService, parameterService } from './samples';
import { templateService } from './templates';
import { recordService } from './records';
import { systemService } from './system';
import { validationService } from './validation';
import { hourlyReportService } from './hourlyReport';
import { siloService } from './silo';
import { moistureService } from './moisture';
import { qualityTargetsService } from './qualityTargets';
import { qafClinkerService } from './qafClinker';
import { cementReportConfig } from './cementReportConfig';
import { labComparisonService } from './labComparison';
import { executiveReport } from './executiveReport';
import { sampleBrowserService } from './sampleBrowser';
import { abnormalityService } from './abnormality';
import { ncqrService } from './ncqr';
import { correctionFactorService } from './correctionFactor';
import { cementEvaluationService } from './cementEvaluation';

/**
 * Unified API object for backward compatibility
 * Usage: import { api } from '@/services/api';
 */
export const api = {
    auth: authService,
    users: userService,
    plants: plantService,
    units: unitService,
    subUnits: subUnitService,
    samples: sampleService,
    parameters: parameterService,
    templates: templateService,
    records: recordService,
    org: orgService,
    system: systemService,
    validations: validationService,
    reports: hourlyReportService,
    silo: siloService,
    moisture: moistureService,
    qualityTargets: qualityTargetsService,
    qafClinker: qafClinkerService,
    cementReportConfig: cementReportConfig,
    labComparison: labComparisonService,
    executiveReport: executiveReport,
    sampleBrowser: sampleBrowserService,
    abnormality: abnormalityService,
    ncqr: ncqrService,
    correctionFactors: correctionFactorService,
    cementEvaluation: cementEvaluationService
};


