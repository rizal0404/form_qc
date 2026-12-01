import assert from 'node:assert/strict';
import { test } from 'node:test';
import { supabaseAuthLock } from '../../services/supabaseAuthLock.ts';

const webLocks = { skip: !globalThis.navigator?.locks && 'The Node.js test runner needs Web Locks support' };

test('a busy refresh lock reports a timeout outside the browser callback', webLocks, async (t) => {
    const lockName = 'lock:cemlab-auth';
    const request = navigator.locks.request.bind(navigator.locks);
    const callbackRejections: unknown[] = [];
    t.mock.method(navigator.locks, 'request', (
        name: string,
        options: LockOptions,
        callback: LockGrantedCallback,
    ) => request(name, options, async (lock) => {
        try {
            return await callback(lock);
        } catch (error) {
            callbackRejections.push(error);
            throw error;
        }
    }));

    await request(lockName, { mode: 'exclusive' }, async () => {
        const operation = t.mock.fn(async () => 'run');
        await assert.rejects(supabaseAuthLock(lockName, 0, operation), { isAcquireTimeout: true });
        assert.equal(operation.mock.callCount(), 0);
    });

    assert.equal(callbackRejections.length, 0);
});

test('refresh holds the exclusive lock until the session operation settles', webLocks, async () => {
    const lockName = 'lock:cemlab-auth';
    const refreshed = await supabaseAuthLock(lockName, 0, async () => {
        await assert.rejects(
            supabaseAuthLock(lockName, 0, async () => 'other refresh'),
            { isAcquireTimeout: true },
        );
        return 'refreshed session';
    });

    assert.equal(refreshed, 'refreshed session');
    assert.equal(await supabaseAuthLock(lockName, -1, async () => 'next operation'), 'next operation');
});
