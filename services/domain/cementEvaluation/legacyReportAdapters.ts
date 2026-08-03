import type {
  DailyAggregationRecord,
  DailyParameterAggregate,
  TimeSettings,
} from '../../../types';
import { aggregateDaily, aggregateValuesToNumbers } from './aggregateDaily';

export interface LegacyDailyReportRow {
  displayLabel: number;
  productionDate: string;
  values: Record<string, number>;
  production_values: Record<string, number>;
  isAggregated: true;
  aggregation_metadata: {
    values: Record<string, DailyParameterAggregate>;
    production_values: Record<string, DailyParameterAggregate>;
  };
}

export const buildCementQualityDailyRows = (
  records: DailyAggregationRecord[],
  year: number,
  month: number,
  timeSettings: TimeSettings,
): Array<LegacyDailyReportRow | null> => {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;
  const aggregated = aggregateDaily(records, { timeSettings });
  const dayMap = new Map(
    aggregated.days
      .filter((day) => day.productionDate.startsWith(`${monthKey}-`))
      .map((day) => [Number(day.productionDate.slice(-2)), day]),
  );

  return Array.from({ length: daysInMonth }, (_, index) => {
    const dayNumber = index + 1;
    const day = dayMap.get(dayNumber);
    if (!day) return null;

    const values = aggregateValuesToNumbers(day.values);
    const productionValues = aggregateValuesToNumbers(day.productionValues);
    if (
      Object.keys(values).length === 0 &&
      Object.keys(productionValues).length === 0
    ) {
      return null;
    }

    return {
      displayLabel: dayNumber,
      productionDate: day.productionDate,
      values,
      production_values: productionValues,
      isAggregated: true,
      aggregation_metadata: {
        values: day.values,
        production_values: day.productionValues,
      },
    };
  });
};
export const buildLabComparisonDailyAverages = (
  records: DailyAggregationRecord[],
  timeSettings: TimeSettings,
): Array<{ date: string; paramCode: string; avgValue: number }> => {
  const aggregated = aggregateDaily(records, { timeSettings });

  return aggregated.days.flatMap((day) =>
    Object.entries(day.values).flatMap(([paramCode, parameter]) =>
      parameter.value === null
        ? []
        : [
            {
              date: day.productionDate,
              paramCode,
              avgValue: parameter.value,
            },
          ],
    ),
  );
};
