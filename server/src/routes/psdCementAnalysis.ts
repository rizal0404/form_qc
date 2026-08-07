import { NextFunction, Request, Response, Router } from 'express';
import {
    auditSecurityEvent,
    requirePermission,
    requireRole,
} from '../middleware/auth';
import { ApiError, asyncHandler } from '../middleware/errorHandler';
import {
    commitPsdCementImport,
    dryRunPsdCementImport,
    getPsdCementAnalysisReport,
    getPsdParameterCatalog,
    psdAuthorizationContext,
    PsdAuthorizationError,
    PsdConflictError,
    PsdValidationError,
    type ServerPsdAnalysisQuery,
} from '../services/psdCementAnalysis';

const router = Router();
const requirePsdRead = requirePermission('analysis.psd_analysis', ['admin']);

const listQuery = (value: unknown): string[] | undefined => {
    if (value === undefined) return undefined;
    const values = Array.isArray(value) ? value : [value];
    if (values.some(item => typeof item !== 'string')) {
        throw new PsdValidationError('Filter list PSD tidak valid.');
    }
    return values
        .flatMap(item => (item as string).split(','))
        .map(item => item.trim())
        .filter(Boolean);
};

const integerQuery = (value: unknown): number | undefined => {
    if (value === undefined) return undefined;
    if (typeof value !== 'string' || !/^\d+$/.test(value)) {
        throw new PsdValidationError('Parameter pagination PSD harus berupa integer.');
    }
    return Number(value);
};

export const psdAnalysisQueryFromRequest = (req: Request): ServerPsdAnalysisQuery => ({
    plantIds: listQuery(req.query.plant_id),
    cementSampleIds: listQuery(req.query.cement_sample_id),
    startDate: typeof req.query.start_date === 'string' ? req.query.start_date : '',
    endDate: typeof req.query.end_date === 'string' ? req.query.end_date : '',
    sourceSampleName: typeof req.query.source_sample_name === 'string'
        ? req.query.source_sample_name
        : undefined,
    issueSeverity: typeof req.query.issue_severity === 'string'
        ? req.query.issue_severity as ServerPsdAnalysisQuery['issueSeverity']
        : undefined,
    parameterCodes: listQuery(req.query.parameter_code),
    page: integerQuery(req.query.page),
    pageSize: integerQuery(req.query.page_size),
    sort: typeof req.query.sort === 'string'
        ? req.query.sort as ServerPsdAnalysisQuery['sort']
        : undefined,
});

const contextFor = (req: Request) => {
    if (!req.user || !req.authorization) {
        throw new PsdAuthorizationError('Sesi user PSD tidak dapat diverifikasi.');
    }
    return psdAuthorizationContext(req.user.id, req.authorization);
};

router.get(
    '/psd-cements-analysis',
    requirePsdRead,
    asyncHandler(async (req, res) => {
        res.json(await getPsdCementAnalysisReport(
            psdAnalysisQueryFromRequest(req),
            contextFor(req),
        ));
    }),
);

router.get(
    '/psd-cements-analysis/parameters',
    requirePsdRead,
    asyncHandler(async (req, res) => {
        const sampleId = typeof req.query.sample_id === 'string'
            ? req.query.sample_id
            : undefined;
        res.json(await getPsdParameterCatalog(sampleId, contextFor(req)));
    }),
);

router.post(
    '/psd-cements-analysis/import/dry-run',
    requirePsdRead,
    requireRole('admin', 'manager'),
    asyncHandler(async (req, res) => {
        res.json(await dryRunPsdCementImport(req.body, contextFor(req)));
    }),
);

router.post(
    '/psd-cements-analysis/import/commit',
    requirePsdRead,
    requireRole('admin', 'manager'),
    asyncHandler(async (req, res) => {
        const result = await commitPsdCementImport(req.body, contextFor(req));
        await auditSecurityEvent(
            req,
            'psd_cement.import.commit',
            'psd_cement_import_batch',
            result.importBatchId,
            {
                inserted_count: result.insertedCount,
                skipped_count: result.skippedCount,
                superseded_count: result.supersededCount,
                was_no_op: result.wasNoOp,
            },
        );
        res.json(result);
    }),
);

router.use((error: unknown, _req: Request, _res: Response, next: NextFunction): void => {
    if (error instanceof PsdValidationError) {
        next(new ApiError(error.message, 400));
        return;
    }
    if (error instanceof PsdAuthorizationError) {
        next(new ApiError(error.message, 403));
        return;
    }
    if (error instanceof PsdConflictError) {
        next(new ApiError(error.message, 409));
        return;
    }
    next(error);
});

export default router;
