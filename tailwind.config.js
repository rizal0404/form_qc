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
            }
        },
    },
    plugins: [],
}
