/** @type {import('tailwindcss').Config} */
module.exports = {
    darkMode: "class",
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
        extend: {
            colors: {
                "primary": "#2f9b9d",
                "primary-light": "#e0f2f2",
                "background-light": "#f9fafa", // Slate-50/100ish
                "background-dark": "#1a1d23",
                "surface-light": "#ffffff",
                "surface-dark": "#252932",
                "border-light": "#e5e7eb",
                "border-dark": "#374151",
            },
            fontFamily: {
                "display": ["Manrope", "sans-serif"],
                "sans": ["Inter", "sans-serif"], // Keep Inter as default sans if needed
            },
            borderRadius: {
                "xl": "0.75rem",
                "2xl": "1rem",
            }
        },
    },
    plugins: [],
}
