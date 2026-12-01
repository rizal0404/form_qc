import { NavigatorLockAcquireTimeoutError, navigatorLock, type LockFunc } from '@supabase/supabase-js';

export const supabaseAuthLock: LockFunc = async (name, acquireTimeout, run) => {
    if (acquireTimeout !== 0) {
        return navigatorLock(name, acquireTimeout, run);
    }

    // A busy refresh lock is expected. Keep that result out of the native callback's rejection path.
    const result = await navigator.locks.request(
        name,
        { mode: 'exclusive', ifAvailable: true },
        async (lock) => lock ? { value: await run() } : null,
    );
    if (result === null) {
        throw new NavigatorLockAcquireTimeoutError(`Auth refresh lock "${name}" is busy`);
    }
    return result.value;
};
