import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getQcWriteCategories, isQcParameterWritable, mergeQcParameterValues } from '../../utils/qcParameterWriteScope';

test('canonical category scope wins and legacy restrictions apply only to analysts', () => {
    const legacy = { allowed_categories: ['XRF'] as const };
    const rules = { allowed_categories: [...legacy.allowed_categories], permissions: { scope: { categories: ['Manual'] } } };
    assert.deepEqual(getQcWriteCategories('analyst', rules), ['Manual']);
    assert.deepEqual(getQcWriteCategories('operator', rules), ['Manual']);
    assert.equal(getQcWriteCategories('admin', rules), undefined);
    assert.equal(getQcWriteCategories('operator', { allowed_categories: [...legacy.allowed_categories] }), undefined);
    assert.equal(getQcWriteCategories('analyst', { permissions: { scope: { categories: [] } } }), undefined);
    assert.equal(getQcWriteCategories('analyst', { permissions: { scope: { categories: ['*'] } } }), undefined);
});

test('scoped writes preserve unchanged disallowed and retired values', () => {
    const parameters = [
        { code: 'manual' },
        { code: 'calculated', is_calculated: true },
        { code: 'xrf', category: 'XRF' as const },
        { code: 'feed', parameter_type: 'production_input' as const },
    ];
    const original = { manual: 1, xrf: 9, calculated: 4, retired: 8, feed: 7 };
    const proposed = { manual: 2, xrf: 6, calculated: 12, unknown: 20 };
    assert.deepEqual(mergeQcParameterValues(['Manual'], parameters, original, proposed), {
        manual: 2, xrf: 9, calculated: 4, retired: 8, feed: 7,
    });
    assert.deepEqual(mergeQcParameterValues(['Manual'], parameters, original, {}), {
        xrf: 9, calculated: 4, retired: 8, feed: 7,
    });
    assert.equal(mergeQcParameterValues(undefined, parameters, original, proposed), proposed);
    assert.equal(isQcParameterWritable(['Production'], parameters[3]), true);
    assert.equal(isQcParameterWritable(['Manual'], undefined), false);
});
