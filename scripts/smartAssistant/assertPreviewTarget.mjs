import { pathToFileURL } from 'node:url';

export const SMART_ASSISTANT_DEVELOPMENT_BRANCH = 'codex/smart-assistant-dev';

/** This branch can build locally or as a Git-backed Vercel Preview only. */
export function assertPreviewDeploymentTarget(environment) {
  const isVercel = environment.VERCEL === '1' || Boolean(environment.VERCEL_ENV);
  if (!isVercel) return 'local';
  if (environment.VERCEL_ENV !== 'preview') {
    throw new Error('Smart Assistant development builds require Vercel Preview; Production is blocked.');
  }
  if (environment.VERCEL_GIT_COMMIT_REF !== SMART_ASSISTANT_DEVELOPMENT_BRANCH) {
    throw new Error(`Smart Assistant Preview requires Git branch ${SMART_ASSISTANT_DEVELOPMENT_BRANCH}.`);
  }
  return 'preview';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const target = assertPreviewDeploymentTarget(process.env);
    console.log(`Smart Assistant deployment guard PASS: ${target}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
