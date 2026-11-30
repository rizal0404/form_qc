export function isOutsideParameterBounds(
    value: number,
    min?: number | null,
    max?: number | null,
): boolean {
    return (min != null && value < min) || (max != null && value > max);
}
