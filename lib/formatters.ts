/**
 * Format a number with specified decimal places.
 */
export function formatNumber(value: number | null | undefined, decimals = 2): string {
    if (value == null || isNaN(value)) return '—';
    return value.toFixed(decimals);
}

/**
 * Format a date string or Date object to a localized string.
 */
export function formatDate(
    date: Date | string | null | undefined,
    format: 'short' | 'long' | 'time' | 'datetime' = 'short'
): string {
    if (!date) return '—';
    const d = typeof date === 'string' ? new Date(date) : date;
    if (isNaN(d.getTime())) return '—';

    switch (format) {
        case 'short':
            return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
        case 'long':
            return d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        case 'time':
            return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        case 'datetime':
            return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) +
                ' ' + d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        default:
            return d.toLocaleDateString('id-ID');
    }
}

/**
 * Format a number as a percentage string.
 */
export function formatPercent(value: number | null | undefined, decimals = 1): string {
    if (value == null || isNaN(value)) return '—';
    return `${value.toFixed(decimals)}%`;
}

/**
 * Truncate a string to a max length with ellipsis.
 */
export function truncate(str: string, maxLength: number): string {
    if (str.length <= maxLength) return str;
    return str.slice(0, maxLength - 1) + '…';
}
