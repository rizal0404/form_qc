import { useState, useEffect, useContext, createContext, ReactNode } from 'react';

type Theme = 'light' | 'dark' | 'system';

interface ThemeContextType {
    theme: Theme;
    setTheme: (theme: Theme) => void;
    resolvedTheme: 'light' | 'dark';
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
    const [theme, setThemeState] = useState<Theme>(() => {
        const saved = localStorage.getItem('cemlab-theme');
        return (saved as Theme) || 'system';
    });

    const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');

    const setTheme = (newTheme: Theme) => {
        setThemeState(newTheme);
        localStorage.setItem('cemlab-theme', newTheme);
    };

    useEffect(() => {
        const root = window.document.documentElement;

        const applyTheme = (currentTheme: Theme) => {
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

            // Update body background to prevent white flash
            document.body.style.backgroundColor = result === 'dark' ? '#0f172a' : '#F8FAFC';
        };

        applyTheme(theme);

        // Listener for system preference changes
        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        const handleChange = () => {
            if (theme === 'system') {
                applyTheme('system');
            }
        };

        mediaQuery.addEventListener('change', handleChange);
        return () => mediaQuery.removeEventListener('change', handleChange);
    }, [theme]);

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
        <ThemeContext.Provider value={{ theme, setTheme, resolvedTheme }}>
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
