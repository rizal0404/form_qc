import assert from 'node:assert/strict';
import test from 'node:test';
import type { Plant, ProductionUnit, SubUnit } from '../../types/organization';
import type { SampleDefinition } from '../../types/sampling';
import {
  buildPsdImportDryRunInput,
  inferPsdImportPeriod,
  parsePsdWorkbook,
  PSD_WORKBOOK_SHEETS,
  resolvePsdSampleMappings,
} from '../../services/domain/psdCementAnalysis';
import { createPsdWorkbookFixture, makeResolvedMapping } from './fixtures';

const plants: Plant[] = [
  { id: 'plant-23', name: 'TONASA 23' },
  { id: 'plant-4', name: 'TONASA 4' },
  { id: 'plant-5', name: 'TONASA 5' },
];
const units: ProductionUnit[] = plants.map(plant => ({
  id: `unit-${plant.id}`,
  plant_id: plant.id,
  name: `Cement Mill ${plant.name}`,
}));
const subUnits: SubUnit[] = units.map(unit => ({
  id: `sub-${unit.id}`,
  unit_id: unit.id,
  name: 'Finished Cement',
}));
const plantIdByName = new Map(plants.map(plant => [plant.name, plant.id]));
const samples: SampleDefinition[] = PSD_WORKBOOK_SHEETS
  .filter(sheet => sheet.mapping)
  .map((sheet, index) => {
    const plantId = plantIdByName.get(sheet.mapping!.plantName)!;
    return {
      id: `sample-${index}`,
      sub_unit_id: `sub-unit-${plantId}`,
      name: sheet.mapping!.cementSampleName,
      category: 'Cement',
      is_active: true,
    };
  });

test('live mapping resolver requires exactly one active cement sample in the expected plant', () => {
  const resolved = resolvePsdSampleMappings({
    plants,
    units,
    subUnits,
    samples,
    environment: 'test',
    resolvedAt: '2026-08-03T00:00:00.000Z',
  });
  assert.equal(resolved.mappings.length, 10);
  assert.equal(resolved.unresolved.length, 0);
  assert.deepEqual(resolved.unregisteredSheets, ['FM2(OPC)', 'FM3(OPC)']);
  assert.deepEqual(resolved.mappings[0].hierarchyPath.slice(-1), ['CM 419 OPC']);

  const duplicate = resolvePsdSampleMappings({
    plants,
    units,
    subUnits,
    samples: [...samples, { ...samples[0], id: 'sample-duplicate' }],
    environment: 'test',
  });
  assert.ok(duplicate.unresolved.some(item =>
    item.sourceSheetName === 'FM419(OPC)'
    && item.reason === 'AMBIGUOUS'
    && item.candidateCount === 2,
  ));
});

test('period inference understands the baseline Indonesian workbook name', () => {
  assert.deepEqual(
    inferPsdImportPeriod('06. Hasil Uji PSD Sample SEMEN (JUNI 2026).xlsx'),
    { year: 2026, month: 6, timezone: 'Asia/Makassar' },
  );
  assert.equal(inferPsdImportPeriod('psd-workbook.xlsx'), null);
});

test('parsed workbook is converted to the provider-normalized dry-run boundary', async () => {
  const bytes = await createPsdWorkbookFixture({
    rows: [{ day: 11, sampleName: 'PCC FM 5.53/90 11/06' }],
  });
  const parsed = await parsePsdWorkbook(bytes, {
    sourceWorkbookName: 'PSD JUNI 2026.xlsx',
    period: { year: 2026, month: 6, timezone: 'Asia/Makassar' },
    allowedSheetNames: ['FM553(PCC)'],
    mappings: [makeResolvedMapping('FM553(PCC)')],
  });
  const input = buildPsdImportDryRunInput(parsed);

  assert.equal(input.rows.length, 1);
  assert.equal(input.rows[0].sampleDate, '2026-06-11');
  assert.equal(Object.keys(input.rows[0].resultSizes).length, 42);
  assert.match(input.sourceFileSha256, /^[a-f0-9]{64}$/);

  parsed.rows[0].issues.push({
    code: 'VALUE_OUT_OF_RANGE',
    severity: 'ERROR',
    message: 'fixture error',
  });
  assert.throws(
    () => buildPsdImportDryRunInput(parsed),
    /error blocking/i,
  );
});
