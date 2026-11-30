import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

function isPublicKey(key) {
    if (key?.startsWith('sb_publishable_')) return true;
    const parts = key?.split('.');
    if (parts?.length !== 3) return false;
    try {
        return JSON.parse(Buffer.from(parts[1], 'base64url').toString()).role === 'anon';
    } catch {
        return false;
    }
}

const inheritedEnv = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('VITE_')),
);

const outDir = process.argv[2];
const publicKey = process.env.QC_PUBLIC_SUPABASE_KEY?.trim();
if (!outDir || !isPublicKey(publicKey)) {
    process.exitCode = 2;
    console.error('Usage: set QC_PUBLIC_SUPABASE_KEY to the target public anon or publishable key, then pass a fresh output directory.');
} else {
    const output = resolve(outDir);
    if (existsSync(output) && readdirSync(output).length > 0) {
        console.error('Build output directory must be empty.');
        process.exitCode = 2;
    } else {
        const build = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', output], {
            stdio: 'inherit',
            env: {
                ...inheritedEnv,
                QC_ACCESS_BUILD: '1',
                VITE_API_PROVIDER: 'supabase',
                VITE_SUPABASE_URL: 'same-origin',
                VITE_SUPABASE_ANON_KEY: publicKey,
                VITE_APP_URL: process.env.QC_CANONICAL_APP_URL ?? '',
            },
        });
        if (build.error) console.error(build.error.message);
        process.exitCode = build.status ?? 1;
    }
}
