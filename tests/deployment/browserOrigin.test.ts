import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveBrowserUrl } from '../../utils/resolveBrowserUrl';

test('same-origin follows either browser entry point', () => {
    for (const origin of ['http://localhost:15734', 'https://laphar-staging.qcst.my.id']) {
        assert.equal(resolveBrowserUrl('same-origin', origin), origin);
    }
});

test('existing explicit, unset and nonbrowser configurations keep their semantics', () => {
    const cloud = 'https://project.supabase.co';
    assert.equal(resolveBrowserUrl(cloud, 'http://localhost:15734'), cloud);
    assert.equal(resolveBrowserUrl(undefined, 'http://localhost:15734'), '');
    assert.equal(resolveBrowserUrl('same-origin', undefined), '');
});
