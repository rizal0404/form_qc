/** @type {import('tailwindcss').Config} */
module.exports = {
    darkMode: "class",
    content: [
        "./index.html",
        "./index.tsx",
        "./App.tsx",
        "./components/**/*.{ts,tsx}",
        "./pages/**/*.{ts,tsx}",
        "./lib/**/*.{ts,tsx}",
        "./services/**/*.{ts,tsx}",
        "./types/**/*.{ts,tsx}",
        "./utils/**/*.{ts,tsx}",
    ],
    theme: {
        extend: {
            colors: {
                // Brand / Primary
                "primary": "var(--color-primary, #2f9b9d)",
                "primary-light": "var(--color-primary-light, #e0f2f2)",
                "primary-dark": "var(--color-primary-dark, #1e7a7c)",

                // Semantic
                "success": { DEFAULT: "#22c55e", light: "#dcfce7" },
                "warning": { DEFAULT: "#f59e0b", light: "#fef3c7" },
                "danger": { DEFAULT: "#ef4444", light: "#fee2e2" },
                "info": { DEFAULT: "#3b82f6", light: "#dbeafe" },

                // Surface & Background
                "background-light": "#f8fafc",
                "background-dark": "#0f172a",
                "surface-light": "#ffffff",
                "surface-dark": "#1e293b",
                "border-light": "#e2e8f0",
                "border-dark": "#334155",

                // Cement palette (legacy compat — widely used)
                "cement": {
                    50: "#f4f6f8",
                    100: "#e4e7eb",
                    200: "#c5cdd6",
                    300: "#94a3b8",
                    400: "#7c8ca0",
                    500: "#64748b",
                    600: "#475569",
                    700: "#334155",
                    800: "#1e293b",
                    900: "#0f172a",
                },

                // WhatsApp theme
                "whatsapp-teal": "#008069",
                "whatsapp-teal-dark": "#202c33",
                "whatsapp-bubble": "#DCF8C6",
                "whatsapp-bubble-dark": "#005c4b",
                "whatsapp-green": "#25D366",
                "whatsapp-background-light": "#F0F2F5",
                "whatsapp-background-dark": "#0b141a",
            },
            fontFamily: {
                "display": ["Manrope", "sans-serif"],
                "sans": ["Inter", "sans-serif"],
            },
            borderRadius: {
                "xl": "0.75rem",
                "2xl": "1rem",
            },
            animation: {
                "fade-in": "fadeIn 0.3s ease-out",
                "fade-in-up": "fadeInUp 0.5s ease-out",
                "zoom-in": "zoomIn 0.2s ease-out",
                "slide-in-right": "slideInRight 0.3s ease-out",
                "slide-in-left": "slideInLeft 0.3s ease-out",
            },
            keyframes: {
                fadeIn: {
                    "0%": { opacity: "0" },
                    "100%": { opacity: "1" },
                },
                fadeInUp: {
                    "0%": { opacity: "0", transform: "translateY(10px)" },
                    "100%": { opacity: "1", transform: "translateY(0)" },
                },
                zoomIn: {
                    "0%": { opacity: "0", transform: "scale(0.95)" },
                    "100%": { opacity: "1", transform: "scale(1)" },
                },
                slideInRight: {
                    "0%": { opacity: "0", transform: "translateX(10px)" },
                    "100%": { opacity: "1", transform: "translateX(0)" },
                },
                slideInLeft: {
                    "0%": { opacity: "0", transform: "translateX(-10px)" },
                    "100%": { opacity: "1", transform: "translateX(0)" },
                },
            },
        },
    },
    plugins: [],
}
