import type { AccessRules, AnalysisParameter, UserRole } from '../types';

type Parameter = Pick<AnalysisParameter, 'code'> & Partial<Pick<
    AnalysisParameter, 'category' | 'is_calculated' | 'parameter_type'
>>;
type Values = Record<string, number | null>;

export function getQcWriteCategories(role: UserRole | undefined, rules: AccessRules | undefined) {
    if (role === 'admin') return;

    const scope = rules?.permissions?.scope;
    const categories = scope?.categories !== undefined
        ? scope.categories
        : role === 'analyst' ? rules?.allowed_categories : undefined;
    if (categories === undefined) return;
    if (!Array.isArray(categories)) return [];
    if (categories.length === 0 || categories.includes('*')) return;
    return categories;
}

export function isQcParameterWritable(categories: string[] | undefined, parameter: Parameter | undefined): boolean {
    if (!categories) return true;
    if (!parameter) return false;

    const category = parameter.category || (parameter.is_calculated
        ? 'Calculated'
        : parameter.parameter_type === 'production_input' ? 'Production' : 'Manual');
    return categories.includes(category);
}

export function mergeQcParameterValues(
    categories: string[] | undefined,
    parameters: Parameter[],
    original: Values | undefined,
    proposed: Values,
): Values {
    if (!categories) return proposed;

    const merged = { ...original };
    for (const parameter of parameters) {
        if (!isQcParameterWritable(categories, parameter)) continue;
        if (Object.hasOwn(proposed, parameter.code)) {
            merged[parameter.code] = proposed[parameter.code];
        } else {
            delete merged[parameter.code];
        }
    }
    return merged;
}
