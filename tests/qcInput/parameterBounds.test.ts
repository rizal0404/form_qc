import assert from 'node:assert/strict';
import test from 'node:test';
import { isOutsideParameterBounds } from '../../utils/parameterBounds';

test('null and missing bounds leave that side of the interval open', () => {
    assert.equal(isOutsideParameterBounds(12.25, 0, null), false);
    assert.equal(isOutsideParameterBounds(-12.25, null, 0), false);
    assert.equal(isOutsideParameterBounds(50, null, undefined), false);
    assert.equal(isOutsideParameterBounds(-0.1, 0, null), true);
    assert.equal(isOutsideParameterBounds(0.1, null, 0), true);
});

test('zero and both interval endpoints remain valid', () => {
    assert.equal(isOutsideParameterBounds(0, 0, 0), false);
    assert.equal(isOutsideParameterBounds(10, 0, 10), false);
    assert.equal(isOutsideParameterBounds(10.01, 0, 10), true);
});
