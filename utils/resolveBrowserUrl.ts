export function resolveBrowserUrl(configuredUrl: string | undefined, origin: string | undefined): string {
    return configuredUrl === 'same-origin' ? (origin ?? '') : (configuredUrl ?? '');
}
