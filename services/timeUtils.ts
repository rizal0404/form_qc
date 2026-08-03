import type { Shift, TimeSettings } from '../types';

export type AggregationMode = 'none' | 'hourly' | 'daily' | 'monthly';

interface ZonedDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();
const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const toValidDate = (value: string | Date): Date => {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new RangeError(`Invalid timestamp: ${String(value)}`);
  }
  return date;
};

const getFormatter = (timeZone: string): Intl.DateTimeFormat => {
  const cached = formatterCache.get(timeZone);
  if (cached) return cached;

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  formatterCache.set(timeZone, formatter);
  return formatter;
};

const getZonedDateTimeParts = (
  value: string | Date,
  timeZone: string,
): ZonedDateTimeParts => {
  const date = toValidDate(value);
  const parts = getFormatter(timeZone).formatToParts(date);
  const mapped = Object.fromEntries(
    parts
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, Number(part.value)]),
  );

  return {
    year: mapped.year,
    month: mapped.month,
    day: mapped.day,
    hour: mapped.hour,
    minute: mapped.minute,
    second: mapped.second,
  };
};

const parseDateKey = (dateKey: string): [number, number, number] => {
  const match = DATE_KEY_PATTERN.exec(dateKey);
  if (!match) throw new RangeError(`Invalid date key: ${dateKey}`);

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const validationDate = new Date(Date.UTC(year, month - 1, day));
  if (
    validationDate.getUTCFullYear() !== year ||
    validationDate.getUTCMonth() !== month - 1 ||
    validationDate.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid calendar date: ${dateKey}`);
  }

  return [year, month, day];
};

const parseChangeoverTime = (
  changeoverTime: string,
): [number, number, number] => {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(changeoverTime);
  if (!match) {
    throw new RangeError(
      `Invalid day changeover time "${changeoverTime}"; expected HH:MM or HH:MM:SS`,
    );
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] ?? 0);
  if (hour > 23 || minute > 59 || second > 59) {
    throw new RangeError(`Invalid day changeover time: ${changeoverTime}`);
  }
  return [hour, minute, second];
};

const formatDateKey = (year: number, month: number, day: number): string =>
  `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

export const shiftDateKey = (dateKey: string, dayDelta: number): string => {
  const [year, month, day] = parseDateKey(dateKey);
  const shifted = new Date(Date.UTC(year, month - 1, day + dayDelta));
  return formatDateKey(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
  );
};

/**
 * Returns the production-date calendar key in the configured IANA timezone.
 * Times before the changeover belong to the previous calendar date; the exact
 * changeover instant belongs to the new production date.
 */
export const getProductionDateKey = (
  value: string | Date,
  changeoverTime: string,
  timeZone: string,
): string => {
  const zoned = getZonedDateTimeParts(value, timeZone);
  const [changeoverHour, changeoverMinute, changeoverSecond] =
    parseChangeoverTime(changeoverTime);
  const localSecondOfDay =
    zoned.hour * 3600 + zoned.minute * 60 + zoned.second;
  const changeoverSecondOfDay =
    changeoverHour * 3600 + changeoverMinute * 60 + changeoverSecond;
  const localDateKey = formatDateKey(zoned.year, zoned.month, zoned.day);

  return localSecondOfDay < changeoverSecondOfDay
    ? shiftDateKey(localDateKey, -1)
    : localDateKey;
};

/**
 * Backward-compatible Date wrapper. The returned Date is a UTC-midnight carrier
 * for the production calendar key; use `getProductionDateKey` for grouping.
 */
export const getProductionDate = (
  date: Date,
  changeoverTime: string,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
): Date => {
  const key = getProductionDateKey(date, changeoverTime, timeZone);
  return new Date(`${key}T00:00:00.000Z`);
};

const zonedDateTimeToUtc = (
  dateKey: string,
  changeoverTime: string,
  timeZone: string,
): Date => {
  const [year, month, day] = parseDateKey(dateKey);
  const [hour, minute, second] = parseChangeoverTime(changeoverTime);
  const desiredCivilTime = Date.UTC(year, month - 1, day, hour, minute, second);
  let candidate = desiredCivilTime;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const actual = getZonedDateTimeParts(new Date(candidate), timeZone);
    const actualCivilTime = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second,
    );
    const correction = desiredCivilTime - actualCivilTime;
    if (correction === 0) return new Date(candidate);
    candidate += correction;
  }

  throw new RangeError(
    `Local changeover ${dateKey} ${changeoverTime} does not resolve in ${timeZone}`,
  );
};

export const getProductionDateRangeUtc = (
  startDate: string,
  endDate: string,
  timeSettings: TimeSettings,
): { start: Date; endExclusive: Date } => {
  if (startDate > endDate) {
    throw new RangeError('Production date range start must not be after end');
  }
  parseDateKey(startDate);
  parseDateKey(endDate);

  return {
    start: zonedDateTimeToUtc(
      startDate,
      timeSettings.day_changeover_time,
      timeSettings.timezone,
    ),
    endExclusive: zonedDateTimeToUtc(
      shiftDateKey(endDate, 1),
      timeSettings.day_changeover_time,
      timeSettings.timezone,
    ),
  };
};

/**
 * Generates a grouping key for aggregation based on the production day.
 */
export const getAggregationKey = (
  recordTimestamp: string,
  mode: AggregationMode,
  timeSettings: TimeSettings
): string => {
  const date = new Date(recordTimestamp);
  if (!Number.isFinite(date.getTime())) {
    throw new RangeError(`Invalid timestamp: ${recordTimestamp}`);
  }

  const productionDate = getProductionDateKey(
    date,
    timeSettings.day_changeover_time,
    timeSettings.timezone,
  );

  switch (mode) {
    case 'daily':
      return productionDate;
    case 'monthly':
      return productionDate.substring(0, 7);
    case 'hourly': {
      const zoned = getZonedDateTimeParts(date, timeSettings.timezone);
      const hour = String(zoned.hour).padStart(2, '0');
      return `${productionDate} ${hour}:00`;
    }
    default:
      return date.toISOString();
  }
};

/**
 * Determines which shift a given time belongs to based on shift definitions.
 * Handles shifts that cross midnight (e.g., 23:00 to 07:00).
 * 
 * @param date The timestamp to check (as a Date object).
 * @param shifts Array of shift definitions with start_time and end_time.
 * @returns The matching Shift object, or undefined if no match found.
 */
export const getShiftForTime = (date: Date, shifts: Shift[]): Shift | undefined => {
  const hour = date.getHours();
  const minute = date.getMinutes();
  const timeMinutes = hour * 60 + minute;

  return shifts.find(shift => {
    if (!shift.start_time || !shift.end_time) return false;

    const [startH, startM] = shift.start_time.split(':').map(Number);
    const [endH, endM] = shift.end_time.split(':').map(Number);
    const startMinutes = startH * 60 + (startM || 0);
    const endMinutes = endH * 60 + (endM || 0);

    // Handle shifts that cross midnight (e.g., 23:00 to 07:00)
    if (endMinutes <= startMinutes) {
      return timeMinutes >= startMinutes || timeMinutes < endMinutes;
    }

    // Normal shift (e.g., 08:00 to 16:00)
    return timeMinutes >= startMinutes && timeMinutes < endMinutes;
  });
};

/**
 * Gets the shift name for a given time. Convenience wrapper around getShiftForTime.
 * 
 * @param date The timestamp to check.
 * @param shifts Array of shift definitions.
 * @returns The shift name, or empty string if no match.
 */
export const getShiftNameForTime = (date: Date, shifts: Shift[]): string => {
  const shift = getShiftForTime(date, shifts);
  return shift?.name || '';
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

