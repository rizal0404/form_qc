import { CorrectionFactor, ConditionOperator } from '../types/correctionFactor';

/**
 * CORRECTION FACTOR APPLICATION UTILITY
 * 
 * Applies correction factors to a record's values at display-time.
 * Does NOT mutate the original values — returns a new object.
 * 
 * Usage:
 *   const corrected = applyCorrectionFactors(record.values, correctionMap);
 */

/**
 * Evaluates a condition against a value.
 */
function evaluateCondition(
    value: number,
    operator: ConditionOperator,
    threshold: number
): boolean {
    switch (operator) {
        case '>':  return value > threshold;
        case '<':  return value < threshold;
        case '>=': return value >= threshold;
        case '<=': return value <= threshold;
        case '=':  return value === threshold;
        case '!=': return value !== threshold;
        default:   return false;
    }
}

/**
 * Builds a Map of parameter code → CorrectionFactor from an array of
 * correction factors and a parameter ID→code mapping.
 * 
 * @param factors - Active correction factors from the database
 * @param paramIdToCode - Map of parameter ID to parameter code (e.g., { "uuid-123": "Blaine" })
 * @returns Map keyed by parameter code for O(1) lookups
 */
export function buildCorrectionMap(
    factors: CorrectionFactor[],
    paramIdToCode: Record<string, string>
): Map<string, CorrectionFactor> {
    const map = new Map<string, CorrectionFactor>();
    for (const factor of factors) {
        const code = paramIdToCode[factor.parameter_id];
        if (code) {
            map.set(code, factor);
        }
    }
    return map;
}

/**
 * Applies correction factors to a JSONB values object.
 * Returns a new object with corrected values — original is unchanged.
 * 
 * @param values - The original values from analysis_records.values (e.g., { Blaine: 520, SO3: 2.1 })
 * @param correctionMap - Map of parameter code → CorrectionFactor (from buildCorrectionMap)
 * @returns New values object with corrections applied where applicable
 */
export function applyCorrectionFactors(
    values: Record<string, any>,
    correctionMap: Map<string, CorrectionFactor>
): Record<string, any> {
    if (!values || correctionMap.size === 0) return values;

    const corrected = { ...values };

    for (const [paramCode, factor] of correctionMap) {
        if (!factor.is_active) continue;

        const originalValue = corrected[paramCode];
        if (originalValue === undefined || originalValue === null || isNaN(Number(originalValue))) continue;

        const numValue = Number(originalValue);

        // Check condition if enabled
        if (factor.condition_enabled && factor.condition_operator && factor.condition_value !== null && factor.condition_value !== undefined) {
            if (!evaluateCondition(numValue, factor.condition_operator, factor.condition_value)) {
                continue; // Condition not met, skip correction
            }
        }

        // Apply correction
        if (factor.correction_type === 'additive') {
            corrected[paramCode] = numValue + Number(factor.correction_value);
        } else if (factor.correction_type === 'multiplicative') {
            corrected[paramCode] = numValue * Number(factor.correction_value);
        }
    }

    return corrected;
}

/**
 * Checks if a specific parameter value was corrected.
 * Useful for showing visual indicators in the UI.
 */
export function isCorrected(
    paramCode: string,
    originalValue: number,
    correctionMap: Map<string, CorrectionFactor>
): boolean {
    const factor = correctionMap.get(paramCode);
    if (!factor || !factor.is_active) return false;
    if (originalValue === undefined || originalValue === null || isNaN(Number(originalValue))) return false;

    const numValue = Number(originalValue);

    if (factor.condition_enabled && factor.condition_operator && factor.condition_value !== null && factor.condition_value !== undefined) {
        if (!evaluateCondition(numValue, factor.condition_operator, factor.condition_value)) {
            return false;
        }
    }

    return true;
}

/**
 * Gets the original value for a corrected parameter.
 * Reverse-applies the correction to get the original value.
 */
export function getOriginalValue(
    correctedValue: number,
    factor: CorrectionFactor
): number {
    if (factor.correction_type === 'additive') {
        return correctedValue - Number(factor.correction_value);
    } else {
        return Number(factor.correction_value) !== 0
            ? correctedValue / Number(factor.correction_value)
            : correctedValue;
    }
}
