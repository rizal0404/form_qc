import { useState, useEffect, useContext, createContext, ReactNode } from 'react';

type Theme = 'light' | 'dark' | 'system';

export const THEME_PRESETS = [
    { id: 'teal', primary: '#2f9b9d', light: '#e0f2f2', dark: '#1e7a7c' },
    { id: 'blue', primary: '#3b82f6', light: '#dbeafe', dark: '#1d4ed8' },
    { id: 'purple', primary: '#8b5cf6', light: '#ede9fe', dark: '#6d28d9' },
    { id: 'rose', primary: '#f43f5e', light: '#ffe4e6', dark: '#be123c' },
    { id: 'amber', primary: '#f59e0b', light: '#fef3c7', dark: '#b45309' },
];

interface ThemeContextType {
    theme: Theme;
    setTheme: (theme: Theme) => void;
    resolvedTheme: 'light' | 'dark';
    accentColor: string;
    setAccentColor: (presetId: string) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
    const [theme, setThemeState] = useState<Theme>(() => {
        const saved = localStorage.getItem('cemlab-theme');
        return (saved as Theme) || 'system';
    });

    const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');

    const [accentColor, setAccentColorState] = useState<string>(() => {
        return localStorage.getItem('cemlab-accent') || 'teal';
    });

    const setTheme = (newTheme: Theme) => {
        setThemeState(newTheme);
        localStorage.setItem('cemlab-theme', newTheme);
    };

    const setAccentColor = (presetId: string) => {
        setAccentColorState(presetId);
        localStorage.setItem('cemlab-accent', presetId);
    };

    useEffect(() => {
        const root = window.document.documentElement;

        const applyTheme = (currentTheme: Theme, currentAccent: string) => {
            let result: 'light' | 'dark' = 'light';

            if (currentTheme === 'system') {
                const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

                // Custom logic for time-based if desired (optional)
                // const hour = new Date().getHours();
                // const isNight = hour >= 18 || hour < 6;
                // result = isNight ? 'dark' : (systemTheme === 'dark' ? 'dark' : 'light');

                result = systemTheme;
            } else {
                result = currentTheme;
            }

            root.classList.remove('light', 'dark');
            root.classList.add(result);
            setResolvedTheme(result);

            // Apply Accent Color
            const preset = THEME_PRESETS.find(p => p.id === currentAccent) || THEME_PRESETS[0];
            root.style.setProperty('--color-primary', preset.primary);
            root.style.setProperty('--color-primary-light', preset.light);
            root.style.setProperty('--color-primary-dark', preset.dark);

            // Update body background to prevent white flash
            document.body.style.backgroundColor = result === 'dark' ? '#0f172a' : '#F8FAFC';
        };

        applyTheme(theme, accentColor);

        // Listener for system preference changes
        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        const handleChange = () => {
            if (theme === 'system') {
                applyTheme('system', accentColor);
            }
        };

        mediaQuery.addEventListener('change', handleChange);
        return () => mediaQuery.removeEventListener('change', handleChange);
    }, [theme, accentColor]);

    // Handle "Automatic by time" logic if requested specifically (extra mile)
    useEffect(() => {
        if (theme !== 'system') return;

        const checkTime = () => {
            const hour = new Date().getHours();
            // If user wants specific "Night" mode automatically
            // We can trigger setResolvedTheme here, but standard "system" usually follows OS
        };

        const interval = setInterval(checkTime, 1000 * 60 * 15); // Check every 15 mins
        return () => clearInterval(interval);
    }, [theme]);

    return (
        <ThemeContext.Provider value={{ theme, setTheme, resolvedTheme, accentColor, setAccentColor }}>
            {children}
        </ThemeContext.Provider>
    );
};

export const useTheme = () => {
    const context = useContext(ThemeContext);
    if (context === undefined) {
        throw new Error('useTheme must be used within a ThemeProvider');
    }
    return context;
};
