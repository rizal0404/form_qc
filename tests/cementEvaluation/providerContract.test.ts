import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path: string) => readFile(new URL(path, import.meta.url), 'utf8');

test('REST and Supabase providers implement the cement evaluation contract', async () => {
  const [types, rest, direct, directService, authService, page, app, appLayout, serverIndex, route] = await Promise.all([
    read('../../services/providers/types.ts'),
    read('../../services/providers/rest/index.ts'),
    read('../../services/providers/supabase/index.ts'),
    read('../../services/api/cementEvaluation.ts'),
    read('../../services/api/auth.ts'),
    read('../../pages/CementEvaluationPage.tsx'),
    read('../../App.tsx'),
    read('../../components/layout/AppLayout.tsx'),
    read('../../server/src/index.ts'),
    read('../../server/src/routes/cementEvaluation.ts'),
  ]);

  assert.match(types, /interface CementEvaluationProvider/);
  assert.match(types, /cementEvaluation: CementEvaluationProvider/);
  assert.match(rest, /cementEvaluation: restCementEvaluation/);
  assert.match(direct, /cementEvaluation: cementEvaluationService/);
  assert.match(directService, /requireSupabaseConfigManager/);
  assert.match(directService, /requireSupabaseEvaluationReader/);
  assert.match(directService, /can_access_cement_evaluation_sample/);
  assert.match(directService, /Akses RLS Evaluasi Mutu Semen ditolak/);
  assert.match(directService, /profiles\.length === 0/);
  assert.match(directService, /requireSupabaseUser\(supabase\.auth\)/);
  assert.match(directService, /\.from\('user_profiles'\)/);
  assert.match(directService, /!\['admin', 'manager'\]\.includes\(profile\.role\)/);
  assert.match(directService, /supabase\.rpc\(/);
  assert.match(directService, /save_cement_evaluation_targets/);
  assert.match(directService, /error\?\.code === '42501'/);
  assert.match(authService, /sessionStorage\.removeItem\(cacheKey\)/);
  assert.match(authService, /authenticatedUserId !== userId/);
  assert.match(page, /getUserProfile\(data\.user\.id, true\)/);
  assert.match(page, /onClick=\{handleRefresh\}/);
  assert.match(appLayout, /userProfile\?\.id !== session\.user\.id/);
  assert.match(app, /getUserProfile\(userId, true\)/);
  assert.match(app, /if \(isCurrent\(\)\) useAuthStore\.getState\(\)\.setUserProfile\(profile\)/);
  assert.match(app, /setUserProfile\(null\)/);
  assert.match(serverIndex, /app\.use\('\/api', cementEvaluationRoutes\)/);
  assert.match(route, /requirePermission\(\s*'analysis\.cement_evaluation'/);
  assert.match(route, /requireSampleAccess/);
  assert.match(route, /requireRole\('admin', 'manager'\)/);
  assert.match(route, /auditSecurityEvent/);
});
