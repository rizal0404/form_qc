import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getPsdDistributionParameter,
  getPsdParameterDefinition,
  PSD_DEFAULT_PARAMETER_CODES,
  PSD_DISTRIBUTION_SIZES,
  PSD_PARAMETER_CATALOG,
} from '../../services/domain/psdCementAnalysis';

test('catalog covers every workbook value column from C through BQ exactly once', () => {
  assert.equal(PSD_PARAMETER_CATALOG.length, 67);

  const columnNumbers = PSD_PARAMETER_CATALOG.map(
    parameter => parameter.sourceColumnNumber,
  );
  assert.deepEqual(columnNumbers, Array.from({ length: 67 }, (_, index) => index + 3));
  assert.equal(new Set(PSD_PARAMETER_CATALOG.map(parameter => parameter.code)).size, 67);
});

test('distribution catalog has the 42 approved sizes in workbook order', () => {
  assert.equal(PSD_DISTRIBUTION_SIZES.length, 42);

  const distribution = PSD_PARAMETER_CATALOG.filter(
    parameter => parameter.group === 'DISTRIBUTION',
  );
  assert.equal(distribution.length, 42);
  assert.deepEqual(
    distribution.map(parameter =>
      parameter.storage.kind === 'RESULT_SIZE' ? parameter.storage.sizeUm : null,
    ),
    PSD_DISTRIBUTION_SIZES,
  );
  assert.equal(getPsdDistributionParameter('0.1').sourceColumnLetter, 'S');
  assert.equal(getPsdDistributionParameter('250').sourceColumnLetter, 'BH');
});

test('default catalog matches the user-approved cement evaluation PSD preset', () => {
  assert.deepEqual(PSD_DEFAULT_PARAMETER_CODES, [
    'PSD_DX10',
    'PSD_DX50',
    'PSD_DX90',
    'PSD_BELOW_3',
    'PSD_RANGE_3_30',
    'PSD_ABOVE_45',
    'PSD_SPAN',
    'PSD_SSA',
    'PSD_UNIFORMITY',
  ]);
});

test('unverified units remain null while units explicit in workbook semantics are retained', () => {
  assert.deepEqual(
    {
      unit: getPsdParameterDefinition('PSD_FILE_BLAINE')?.unit,
      source: getPsdParameterDefinition('PSD_FILE_BLAINE')?.unitSource,
    },
    { unit: null, source: 'CONTROLLED_SPEC_PENDING' },
  );
  assert.deepEqual(
    {
      unit: getPsdParameterDefinition('PSD_DX50')?.unit,
      source: getPsdParameterDefinition('PSD_DX50')?.unitSource,
    },
    { unit: 'µm', source: 'WORKBOOK_HEADER' },
  );
  assert.equal(getPsdParameterDefinition('NOT_A_PSD_PARAMETER'), null);
});
