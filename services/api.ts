/**
 * SERVICE LAYER (Repository Pattern)
 * 
 * This file has been refactored into modular files for better maintainability.
 * All services are now organized by category in the ./api folder:
 * 
 * - auth.ts       → Authentication & profile management
 * - users.ts      → User management (admin)
 * - organization.ts → Plants, Units, SubUnits, Shifts, Operators, Categories
 * - samples.ts    → Sample definitions & parameters
 * - templates.ts  → Parameter templates
 * - records.ts    → Analysis records (hybrid hot/cold storage)
 * - system.ts     → App settings, archiving, Google integration
 * - validation.ts → Validation workflow
 * 
 * This file re-exports everything for backward compatibility.
 */

export {
  api,
  authService,
  userService,
  plantService,
  unitService,
  subUnitService,
  sampleService,
  parameterService,
  templateService,
  recordService,
  orgService,
  systemService,
  validationService,
  ncqrService
} from './api/index';
