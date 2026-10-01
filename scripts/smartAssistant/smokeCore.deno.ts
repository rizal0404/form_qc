import * as core from '../../shared/smartAssistant/index.ts';
import { assertPortableCore } from './runtimeAssertions.mjs';

console.log(JSON.stringify({ gate: 'denoSourceImport', status: 'PASS', ...assertPortableCore(core) }));
