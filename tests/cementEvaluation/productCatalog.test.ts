import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCementEvaluationProductOptions,
  isCementEvaluationProduct,
} from '../../services/domain/cementEvaluation';

test('cement product catalog resolves Tonasa plants through the organization hierarchy', () => {
  const options = buildCementEvaluationProductOptions({
    plants: [
      { id: 'plant-5', name: 'Tonasa 5' },
      { id: 'plant-4', name: 'Tonasa 4' },
      { id: 'plant-23', name: 'Tonasa 2/3' },
    ],
    units: [
      { id: 'unit-5', plant_id: 'plant-5', name: 'Cement Mill 5' },
      { id: 'unit-4', plant_id: 'plant-4', name: 'Cement Mill 4' },
      { id: 'unit-23', plant_id: 'plant-23', name: 'Cement Mill 2/3' },
    ],
    subUnits: [
      { id: 'sub-5', unit_id: 'unit-5', name: 'Finish Mill 5' },
      { id: 'sub-4', unit_id: 'unit-4', name: 'Finish Mill 4' },
      { id: 'sub-23', unit_id: 'unit-23', name: 'Finish Mill 2/3' },
    ],
    samples: [
      {
        id: 'cm-552',
        sub_unit_id: 'sub-5',
        name: 'CM 552 PCC',
        category: 'Cement',
        product_type: 'PCC',
      },
      {
        id: 'cement-4',
        sub_unit_id: 'sub-4',
        name: 'CM 419 PCC',
        category: 'Semen',
        product_type: 'PCC',
      },
      {
        id: 'cement-23',
        sub_unit_id: 'sub-23',
        name: 'PCC Curah',
        category: 'Produk',
        product_type: 'PCC',
      },
      {
        id: 'inactive-cement',
        sub_unit_id: 'sub-23',
        name: 'Semen Lama',
        category: 'Cement',
        is_active: false,
      },
      {
        id: 'raw-meal',
        sub_unit_id: 'sub-4',
        name: 'Raw Meal',
        category: 'Raw Meal',
      },
      {
        id: 'clinker-feeder',
        sub_unit_id: 'sub-4',
        name: 'CL CM4',
        category: 'Cement',
        product_type: 'PCC',
      },
    ],
    canAccessPlant: plantId => plantId !== 'plant-23',
  });

  assert.deepEqual(
    options.map(option => ({
      sampleId: option.sampleId,
      plantName: option.plantName,
      accessible: option.accessible,
    })),
    [
      { sampleId: 'cement-23', plantName: 'Tonasa 2/3', accessible: false },
      { sampleId: 'cement-4', plantName: 'Tonasa 4', accessible: true },
      { sampleId: 'cm-552', plantName: 'Tonasa 5', accessible: true },
    ],
  );
});

test('cement product detection accepts finished-cement names and rejects feeder samples', () => {
  assert.equal(
    isCementEvaluationProduct({
      name: 'CM 419 PCC',
      category: 'Semen',
      product_type: 'PCC',
      is_active: true,
    }),
    true,
  );
  assert.equal(
    isCementEvaluationProduct({
      name: 'PCC Curah',
      category: 'Produk',
      product_type: 'PCC',
      is_active: true,
    }),
    true,
  );
  assert.equal(
    isCementEvaluationProduct({
      name: 'Clinker',
      category: 'Clinker',
      product_type: '',
      is_active: true,
    }),
    false,
  );
  assert.equal(
    isCementEvaluationProduct({
      name: 'CL CM4',
      category: 'Cement',
      product_type: 'PCC',
      is_active: true,
    }),
    false,
  );
});
