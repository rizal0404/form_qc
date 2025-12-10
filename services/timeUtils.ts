import { TimeSettings } from '../types';

export type AggregationMode = 'none' | 'hourly' | 'daily' | 'monthly';

/**
 * Calculates the "production date" for a given timestamp, considering the factory's
 * day changeover time. For example, if changeover is at 23:00, any time between
 * 23:00 on Jan 1 and 22:59 on Jan 2 belongs to the production day of Jan 2.
 * 
 * @param date The timestamp to check (as a Date object).
 * @param changeoverTime The day changeover time in "HH:MM" format.
 * @returns A Date object representing the start of the production day (at midnight).
 */
export const getProductionDate = (date: Date, changeoverTime: string): Date => {
  const [changeoverHours, changeoverMinutes] = changeoverTime.split(':').map(Number);
  
  // Create a changeover threshold time for the *same calendar day* as the input date
  const threshold = new Date(date);
  threshold.setHours(changeoverHours, changeoverMinutes, 0, 0);

  let productionDate = new Date(date);

  // If the timestamp is *before* the changeover threshold for that day,
  // it belongs to the *previous* production day.
  if (date.getTime() < threshold.getTime()) {
    productionDate.setDate(productionDate.getDate() - 1);
  }
  
  // Return the date part only
  productionDate.setHours(0, 0, 0, 0);
  return productionDate;
};

/**
 * Generates a grouping key for aggregation based on the production day.
 * 
 * @param recordTimestamp The timestamp of the analysis record.
 * @param mode The aggregation mode ('daily', 'monthly', etc.).
 * @param timeSettings The factory's time configuration.
 * @returns A string key for grouping.
 */
export const getAggregationKey = (
  recordTimestamp: string,
  mode: AggregationMode,
  timeSettings: TimeSettings
): string => {
  const date = new Date(recordTimestamp);
  
  // This is the core logic: determine the true "production day" first.
  const productionDate = getProductionDate(date, timeSettings.day_changeover_time);

  switch (mode) {
    case 'daily':
      // Key format: YYYY-MM-DD
      return productionDate.toISOString().split('T')[0];
    case 'monthly':
      // Key format: YYYY-MM
      return productionDate.toISOString().substring(0, 7);
    case 'hourly':
      // For hourly, we still use the original timestamp's hour, but the date
      // part comes from the calculated production day for correct grouping.
      const year = productionDate.getFullYear();
      const month = String(productionDate.getMonth() + 1).padStart(2, '0');
      const day = String(productionDate.getDate()).padStart(2, '0');
      const hour = String(date.getHours()).padStart(2, '0');
      return `${year}-${month}-${day} ${hour}:00`;
    default:
      return date.toISOString(); // For 'none'
  }
};

// List of common IANA timezones for the configuration dropdown.
export const IANA_TIMEZONES = [
  "UTC",
  "Asia/Jakarta", // WIB
  "Asia/Makassar", // WITA
  "Asia/Jayapura", // WIT
  "Asia/Singapore",
  "Asia/Kuala_Lumpur",
  "Asia/Bangkok",
  "Asia/Ho_Chi_Minh",
  "Asia/Manila",
  "Asia/Dubai",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles"
];
