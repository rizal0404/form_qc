import { NextFunction, Request, Response, Router } from 'express';
import {
    auditSecurityEvent,
    requirePermission,
    requireRole,
    requireSampleAccess,
} from '../middleware/auth';
import { ApiError, asyncHandler } from '../middleware/errorHandler';
import {
    getCementEvaluation,
    getCementEvaluationConfig,
    getCementEvaluationTargets,
    saveCementEvaluationConfig,
    saveCementEvaluationTargets,
} from '../services/cementEvaluation';

const router = Router();
const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const readRoles = ['admin', 'manager', 'analyst', 'operator', 'viewer'] as const;

function isDateKey(value: unknown): value is string {
    if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
    );
}

export function validateEvaluationQuery(query: Request['query']): {
    sampleId: string;
    startDate: string;
    endDate: string;
} {
    const sampleId = query.sample_id;
    const startDate = query.start_date;
    const endDate = query.end_date;
    if (
        typeof sampleId !== 'string' ||
        typeof startDate !== 'string' ||
        typeof endDate !== 'string'
    ) {
        throw new ApiError('sample_id, start_date, dan end_date wajib diisi.', 400);
    }
    if (!UUID_PATTERN.test(sampleId)) throw new ApiError('sample_id tidak valid.', 400);
    if (!isDateKey(startDate) || !isDateKey(endDate)) {
        throw new ApiError('Tanggal harus memakai format kalender YYYY-MM-DD.', 400);
    }
    if (startDate > endDate) {
        throw new ApiError('Tanggal mulai tidak boleh setelah tanggal akhir.', 400);
    }
    const startMs = Date.parse(`${startDate}T00:00:00Z`);
    const endMs = Date.parse(`${endDate}T00:00:00Z`);
    if ((endMs - startMs) / 86_400_000 > 366) {
        throw new ApiError('Rentang evaluasi maksimum 366 hari.', 400);
    }
    return { sampleId, startDate, endDate };
}

function sampleParam(req: Request): unknown {
    return req.params.sampleId;
}

function routeSampleId(req: Request): string {
    const value = req.params.sampleId;
    if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
        throw new ApiError('sampleId tidak valid.', 400);
    }
    return value;
}

function readQuerySample(req: Request): unknown {
    return req.query.sample_id;
}

const requireEvaluationRead = requirePermission(
    'analysis.cement_evaluation',
    ['admin'],
);
const requireQuerySampleAccess = requireSampleAccess(
    readQuerySample,
    [...readRoles],
);
const requireParamSampleAccess = requireSampleAccess(
    sampleParam,
    [...readRoles],
);

function badRequestForValidation(
    error: unknown,
    _req: Request,
    _res: Response,
    next: NextFunction,
): void {
    if (
        error instanceof Error &&
        !(error instanceof ApiError) &&
        !(error as any).code
    ) {
        next(new ApiError(error.message, 400));
        return;
    }
    next(error);
}

router.get(
    '/cement-evaluation',
    requireEvaluationRead,
    requireQuerySampleAccess,
    asyncHandler(async (req, res) => {
        const { sampleId, startDate, endDate } = validateEvaluationQuery(req.query);
        res.json(await getCementEvaluation(sampleId, startDate, endDate));
    }),
);

router.get(
    '/cement-evaluation/config/:sampleId',
    requireEvaluationRead,
    requireParamSampleAccess,
    asyncHandler(async (req, res) => {
        res.json(await getCementEvaluationConfig(routeSampleId(req)));
    }),
);

router.put(
    '/cement-evaluation/config/:sampleId',
    requireRole('admin', 'manager'),
    asyncHandler(async (req, res) => {
        const sampleId = routeSampleId(req);
        const config = await saveCementEvaluationConfig(
            sampleId,
            req.body,
            req.user!.id,
        );
        await auditSecurityEvent(
            req,
            'cement_evaluation.config.update',
            'cement_evaluation_profile',
            config.profile.id,
            {
                sample_id: sampleId,
                parameter_count: config.parameterMap.length,
            },
        );
        res.json(config);
    }),
);

router.get(
    '/cement-evaluation/targets/:sampleId',
    requireEvaluationRead,
    requireParamSampleAccess,
    asyncHandler(async (req, res) => {
        res.json(await getCementEvaluationTargets(routeSampleId(req)));
    }),
);

router.put(
    '/cement-evaluation/targets/:sampleId',
    requireRole('admin', 'manager'),
    asyncHandler(async (req, res) => {
        const sampleId = routeSampleId(req);
        if (!Array.isArray(req.body?.targets)) {
            throw new ApiError('targets harus berupa array.', 400);
        }
        const targets = await saveCementEvaluationTargets(
            sampleId,
            req.body.targets,
            req.user!.id,
        );
        await auditSecurityEvent(
            req,
            'cement_evaluation.targets.update',
            'cement_evaluation_target',
            sampleId,
            {
                target_count: req.body.targets.length,
                approved_count: req.body.targets.filter(
                    (target: any) => target.approvalStatus === 'APPROVED',
                ).length,
            },
        );
        res.json(targets);
    }),
);

router.use(badRequestForValidation);

export default router;
