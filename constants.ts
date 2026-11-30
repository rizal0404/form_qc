import { Plant, ProductionUnit, SampleDefinition, AnalysisParameter, ParameterTemplate, Shift, Operator, SubUnit } from './types';
import { resolveBrowserUrl } from './utils/resolveBrowserUrl';

// Supabase Configuration
// Read from environment (Vite requires VITE_ prefix). Do not hardcode secrets here.
const env = typeof import.meta !== 'undefined' ? import.meta.env : process.env;
const browserOrigin = typeof window === 'undefined' ? undefined : window.location.origin;
export const SUPABASE_URL = resolveBrowserUrl(env?.VITE_SUPABASE_URL, browserOrigin);
export const SUPABASE_ANON_KEY = env?.VITE_SUPABASE_ANON_KEY || '';
export const APP_URL = resolveBrowserUrl(env?.VITE_APP_URL, browserOrigin);

// Common Cement Formulas (Bogue & Moduli)
// Using simplified JS-compatible syntax
export const FORMULAS = {
  // Updated LSF to use precise 1.18 Al2O3 factor (Standard Lea's Formula)
  LSF: '(CaO * 100) / (2.8 * SiO2 + 1.18 * Al2O3 + 0.65 * Fe2O3)',
  SM: 'SiO2 / (Al2O3 + Fe2O3)',
  AM: 'Al2O3 / Fe2O3',
  C3S: '(4.07 * CaO) - (7.6 * SiO2) - (6.72 * Al2O3) - (1.43 * Fe2O3)',
  C2S: '(2.87 * SiO2) - (0.754 * C3S)',
  C3A: '(2.65 * Al2O3) - (1.69 * Fe2O3)',
  C4AF: '3.04 * Fe2O3',
  LP: '3.0 * Al2O3 + 2.25 * Fe2O3 + MgO + K2O + Na2O', // Liquid Phase (Approx)
  NAEQ: 'Na2O + 0.658 * K2O' // Equivalent Alkali
};

// Mock Initial Data (used if DB is empty for demo purposes)
export const MOCK_PLANTS: Plant[] = [
  { id: 'p1', name: 'Semen Tonasa IV' },
  { id: 'p2', name: 'Semen Tonasa V' },
];

export const MOCK_UNITS: ProductionUnit[] = [
  { id: 'u1', plant_id: 'p1', name: 'Raw Mill' },
  { id: 'u2', plant_id: 'p1', name: 'Kiln' },
  { id: 'u3', plant_id: 'p1', name: 'Cement Mill' },
  { id: 'u4', plant_id: 'p2', name: 'Raw Mill' },
];

export const MOCK_SUB_UNITS: SubUnit[] = [
  { id: 'su1', unit_id: 'u1', name: 'Raw Mill 411' },
  { id: 'su2', unit_id: 'u1', name: 'Raw Mill 412' },
  { id: 'su3', unit_id: 'u2', name: 'Kiln 4' },
  { id: 'su4', unit_id: 'u3', name: 'Cement Mill 41' },
  { id: 'su5', unit_id: 'u3', name: 'Cement Mill 42' },
  { id: 'su6', unit_id: 'u4', name: 'Raw Mill 511' },
];

export const MOCK_SAMPLES: SampleDefinition[] = [
  { id: 's1', sub_unit_id: 'su1', name: 'Raw Meal', category: 'Rawmeal', schedule_interval_hours: 1, is_active: true },
  { id: 's2', sub_unit_id: 'su3', name: 'Kiln Feed', category: 'Kilnfeed', schedule_interval_hours: 1, is_active: true },
  { id: 's3', sub_unit_id: 'su3', name: 'Clinker', category: 'Clinker', schedule_interval_hours: 2, is_active: true },
  { id: 's4', sub_unit_id: 'su4', name: 'PCC Cement', category: 'Cement', product_type: 'PCC', schedule_interval_hours: 2, is_active: true },
];

export const MOCK_TEMPLATES: ParameterTemplate[] = [
    { id: 't1', name: 'SiO2', code: 'SiO2', unit: '%', is_calculated: false },
    { id: 't2', name: 'Al2O3', code: 'Al2O3', unit: '%', is_calculated: false },
    { id: 't3', name: 'Fe2O3', code: 'Fe2O3', unit: '%', is_calculated: false },
    { id: 't4', name: 'CaO', code: 'CaO', unit: '%', is_calculated: false },
    { id: 't5', name: 'MgO', code: 'MgO', unit: '%', is_calculated: false },
    { id: 't6', name: 'SO3', code: 'SO3', unit: '%', is_calculated: false },
    { id: 't7', name: 'K2O', code: 'K2O', unit: '%', is_calculated: false },
    { id: 't8', name: 'Na2O', code: 'Na2O', unit: '%', is_calculated: false },
    { id: 't9', name: 'Free CaO', code: 'FCaO', unit: '%', is_calculated: false },
    { id: 't10', name: 'Liter Weight', code: 'LW', unit: 'kg/L', is_calculated: false },
    { id: 't11', name: 'Temperature', code: 'Temp', unit: '°C', is_calculated: false },
    { id: 't12', name: 'Residue 45u', code: 'R45', unit: '%', is_calculated: false },
    { id: 't13', name: 'Blaine', code: 'Blaine', unit: 'cm²/g', is_calculated: false },
    { id: 't20', name: 'LSF', code: 'LSF', unit: '', is_calculated: true, formula: FORMULAS.LSF },
    { id: 't21', name: 'SM', code: 'SM', unit: '', is_calculated: true, formula: FORMULAS.SM },
    { id: 't22', name: 'AM', code: 'AM', unit: '', is_calculated: true, formula: FORMULAS.AM },
    { id: 't23', name: 'C3S', code: 'C3S', unit: '%', is_calculated: true, formula: FORMULAS.C3S },
    { id: 't24', name: 'C2S', code: 'C2S', unit: '%', is_calculated: true, formula: FORMULAS.C2S },
    { id: 't25', name: 'C3A', code: 'C3A', unit: '%', is_calculated: true, formula: FORMULAS.C3A },
    { id: 't26', name: 'C4AF', code: 'C4AF', unit: '%', is_calculated: true, formula: FORMULAS.C4AF },
    { id: 't27', name: 'Liq Phase', code: 'LP', unit: '%', is_calculated: true, formula: FORMULAS.LP },
    { id: 't28', name: 'Na Eq', code: 'NAEQ', unit: '%', is_calculated: true, formula: FORMULAS.NAEQ },
];

// FIX: Added the required `parameter_type` property to all mock analysis parameters.
export const MOCK_PARAMS: AnalysisParameter[] = [
  // Raw Meal Params (s1) -> LSF, SM, AM displayed
  { id: 'pm1', sample_definition_id: 's1', name: 'SiO2', code: 'SiO2', unit: '%', is_calculated: false, order_index: 1, min_valid: 12.5, max_valid: 14.5, parameter_type: 'quality' },
  { id: 'pm2', sample_definition_id: 's1', name: 'Al2O3', code: 'Al2O3', unit: '%', is_calculated: false, order_index: 2, min_valid: 2.5, max_valid: 4.0, parameter_type: 'quality' },
  { id: 'pm3', sample_definition_id: 's1', name: 'Fe2O3', code: 'Fe2O3', unit: '%', is_calculated: false, order_index: 3, min_valid: 1.5, max_valid: 2.5, parameter_type: 'quality' },
  { id: 'pm4', sample_definition_id: 's1', name: 'CaO', code: 'CaO', unit: '%', is_calculated: false, order_index: 4, min_valid: 41.0, max_valid: 44.0, parameter_type: 'quality' },
  { id: 'pm5', sample_definition_id: 's1', name: 'MgO', code: 'MgO', unit: '%', is_calculated: false, order_index: 5, max_valid: 2.0, parameter_type: 'quality' },
  { id: 'pm6', sample_definition_id: 's1', name: 'R90u', code: 'R90', unit: '%', is_calculated: false, order_index: 6, max_valid: 15.0, parameter_type: 'quality' },
  { id: 'pm7', sample_definition_id: 's1', name: 'LSF', code: 'LSF', unit: '', is_calculated: true, formula: FORMULAS.LSF, order_index: 10, min_valid: 95.0, max_valid: 102.0, is_displayed_on_card: true, parameter_type: 'quality' },
  { id: 'pm8', sample_definition_id: 's1', name: 'SM', code: 'SM', unit: '', is_calculated: true, formula: FORMULAS.SM, order_index: 11, min_valid: 2.2, max_valid: 2.6, is_displayed_on_card: true, parameter_type: 'quality' },
  { id: 'pm9', sample_definition_id: 's1', name: 'AM', code: 'AM', unit: '', is_calculated: true, formula: FORMULAS.AM, order_index: 12, min_valid: 1.4, max_valid: 1.8, is_displayed_on_card: true, parameter_type: 'quality' },

  // Clinker Params (s3) -> LSF, C3S, FCaO displayed
  { id: 'clk1', sample_definition_id: 's3', name: 'SiO2', code: 'SiO2', unit: '%', is_calculated: false, order_index: 1, parameter_type: 'quality' },
  { id: 'clk2', sample_definition_id: 's3', name: 'Al2O3', code: 'Al2O3', unit: '%', is_calculated: false, order_index: 2, parameter_type: 'quality' },
  { id: 'clk3', sample_definition_id: 's3', name: 'Fe2O3', code: 'Fe2O3', unit: '%', is_calculated: false, order_index: 3, parameter_type: 'quality' },
  { id: 'clk4', sample_definition_id: 's3', name: 'CaO', code: 'CaO', unit: '%', is_calculated: false, order_index: 4, parameter_type: 'quality' },
  { id: 'clk5', sample_definition_id: 's3', name: 'MgO', code: 'MgO', unit: '%', is_calculated: false, order_index: 5, parameter_type: 'quality' },
  { id: 'clk6', sample_definition_id: 's3', name: 'FCaO', code: 'FCaO', unit: '%', is_calculated: false, order_index: 6, is_displayed_on_card: true, parameter_type: 'quality' },
  { id: 'clk7', sample_definition_id: 's3', name: 'K2O', code: 'K2O', unit: '%', is_calculated: false, order_index: 7, parameter_type: 'quality' },
  { id: 'clk8', sample_definition_id: 's3', name: 'Na2O', code: 'Na2O', unit: '%', is_calculated: false, order_index: 8, parameter_type: 'quality' },
  { id: 'clk9', sample_definition_id: 's3', name: 'LiterWeight', code: 'LW', unit: 'kg/L', is_calculated: false, order_index: 9, parameter_type: 'quality' },
  
  // Clinker Calculated
  { id: 'clk20', sample_definition_id: 's3', name: 'LSF', code: 'LSF', unit: '', is_calculated: true, formula: FORMULAS.LSF, order_index: 20, is_displayed_on_card: true, parameter_type: 'quality' },
  { id: 'clk21', sample_definition_id: 's3', name: 'SM', code: 'SM', unit: '', is_calculated: true, formula: FORMULAS.SM, order_index: 21, parameter_type: 'quality' },
  { id: 'clk22', sample_definition_id: 's3', name: 'AM', code: 'AM', unit: '', is_calculated: true, formula: FORMULAS.AM, order_index: 22, parameter_type: 'quality' },
  { id: 'clk23', sample_definition_id: 's3', name: 'C3S', code: 'C3S', unit: '%', is_calculated: true, formula: FORMULAS.C3S, order_index: 23, is_displayed_on_card: true, parameter_type: 'quality' },
  { id: 'clk24', sample_definition_id: 's3', name: 'C2S', code: 'C2S', unit: '%', is_calculated: true, formula: FORMULAS.C2S, order_index: 24, parameter_type: 'quality' },
  { id: 'clk25', sample_definition_id: 's3', name: 'C3A', code: 'C3A', unit: '%', is_calculated: true, formula: FORMULAS.C3A, order_index: 25, parameter_type: 'quality' },
  { id: 'clk26', sample_definition_id: 's3', name: 'C4AF', code: 'C4AF', unit: '%', is_calculated: true, formula: FORMULAS.C4AF, order_index: 26, parameter_type: 'quality' },
  { id: 'clk27', sample_definition_id: 's3', name: 'NAEQ', code: 'NAEQ', unit: '%', is_calculated: true, formula: FORMULAS.NAEQ, order_index: 27, parameter_type: 'quality' },
  { id: 'clk28', sample_definition_id: 's3', name: 'LP', code: 'LP', unit: '%', is_calculated: true, formula: FORMULAS.LP, order_index: 28, parameter_type: 'quality' },

  // Cement (s4) -> SO3, Blaine, R45
  { id: 'cem1', sample_definition_id: 's4', name: 'SO3', code: 'SO3', unit: '%', is_calculated: false, order_index: 1, is_displayed_on_card: true, parameter_type: 'quality' },
  { id: 'cem2', sample_definition_id: 's4', name: 'Blaine', code: 'Blaine', unit: 'cm²/g', is_calculated: false, order_index: 2, is_displayed_on_card: true, parameter_type: 'quality' },
  { id: 'cem3', sample_definition_id: 's4', name: 'Residue 45u', code: 'R45', unit: '%', is_calculated: false, order_index: 3, is_displayed_on_card: true, parameter_type: 'quality' },
  { id: 'cem4', sample_definition_id: 's4', name: 'LOI', code: 'LOI', unit: '%', is_calculated: false, order_index: 4, parameter_type: 'quality' },
];

export const MOCK_SHIFTS: Shift[] = [
  { id: 'sh1', name: 'Morning', code: '1', start_time: '07:00', end_time: '15:00' },
  { id: 'sh2', name: 'Evening', code: '2', start_time: '15:00', end_time: '23:00' },
  { id: 'sh3', name: 'Night', code: '3', start_time: '23:00', end_time: '07:00' },
];

export const MOCK_OPERATORS: Operator[] = [
  { id: 'op1', name: 'Budi Santoso', employee_code: 'OP001', is_active: true },
  { id: 'op2', name: 'Siti Aminah', employee_code: 'OP002', is_active: true },
  { id: 'op3', name: 'Ahmad Rizki', employee_code: 'OP003', is_active: true },
];
