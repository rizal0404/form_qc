import { AnalysisParameter } from '../types';

export const calculateValues = (
  // Renamed from 'values' to 'context' to reflect combined quality + production data
  context: Record<string, number | string | null>,
  parameters: AnalysisParameter[]
): Record<string, number | null> => {
  const calculated: Record<string, number | string | null> = { ...context };

  // Standard list of variables likely to be used in cement formulas.
  // Providing these ensures the function execution context has them defined (as 0) 
  // even if the user hasn't entered a value yet, preventing ReferenceErrors.
  const standardVars = [
    'SiO2', 'Al2O3', 'Fe2O3', 'CaO', 'MgO', 'SO3',
    'K2O', 'Na2O', 'Cl', 'FCaO', 'R90', 'LOI',
    'Temp', 'LW', 'Insol', 'IR',
    // Add calculated fields that might be dependencies for others (e.g. C2S depends on C3S)
    'LSF', 'SM', 'AM', 'C3S', 'C2S', 'C3A', 'C4AF', 'NAEQ', 'LP',
    // Add potential production variables
    'TON_SEMEN', 'TON_KLINKER', 'KLINKER_PCT', 'GYPSUM_PCT'
  ];

  // Filter only calculated parameters and sort by order_index to handle dependencies
  const calculatedParams = parameters
    .filter(p => p.is_calculated && p.formula)
    .sort((a, b) => a.order_index - b.order_index);

  calculatedParams.forEach(param => {
    try {
      if (!param.formula) return;

      // Construct arguments: all current values + all parameter codes + standard vars (defaults to 0)
      // This ensures that even if a parameter hasn't been entered yet, it's defined as a variable.
      const parameterCodes = parameters.map(p => p.code);
      const allKeys = new Set([...Object.keys(calculated), ...parameterCodes, ...standardVars]);
      const keysArray = Array.from(allKeys);

      // Map values, defaulting to 0 for undefined/NaN
      const valuesArray = keysArray.map(k => {
        let val = calculated[k];

        // Robust parsing: if value is a string (e.g. "22.5"), parse it.
        if (typeof val === 'string') {
          val = parseFloat(val);
        }

        return (typeof val === 'number' && isFinite(val)) ? val : NaN;
      });

      // Simple sanitization to prevent syntax errors if formula is bad
      const formula = param.formula.trim();
      if (!formula) return;

      // Strict Dependency Check:
      // Identify all variables used in the formula using Regex.
      // If any utilized variable corresponds to a parameter/value that is currently NaN (missing), 
      // abort the calculation and return null. This prevents "Partial" calculations.
      // We skip tokens that are not found in our keysArray (e.g. Math, true, false, or globals).
      const usedVariables = formula.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) || [];
      let missingDependency = false;

      for (const variable of usedVariables) {
        const keyIndex = keysArray.indexOf(variable);
        if (keyIndex !== -1) {
          if (isNaN(valuesArray[keyIndex])) {
            missingDependency = true;
            break;
          }
        }
      }

      if (missingDependency) {
        calculated[param.code] = null;
        return;
      }

      // Create function with strict mode
      const func = new Function(...keysArray, `"use strict"; return (${formula});`);

      const result = func(...valuesArray);

      if (typeof result === 'number' && isFinite(result)) {
        // Round to 2 decimal places
        calculated[param.code] = parseFloat(result.toFixed(2));
      } else {
        calculated[param.code] = null;
      }
    } catch (e) {
      // In case of syntax error or other issues, default to 0
      // console.warn(`Calculation error for ${param.name}:`, e);
      calculated[param.code] = null;
    }
  });

  // Return only numbers as the output contract implies calculated values are numbers
  const result: Record<string, number | null> = {};
  Object.keys(calculated).forEach(key => {
    const val = calculated[key];
    if (typeof val === 'number') {
      result[key] = val;
    } else if (val === null) {
      result[key] = null;
    } else {
      // Attempt to parse string, if fails or empty, return null
      if (val === '' || val === undefined) {
        result[key] = null;
      } else {
        const parsed = parseFloat(val as string);
        result[key] = isFinite(parsed) ? parsed : null;
      }
    }
  });

  return result;
};
