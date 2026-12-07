/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // Cracknostu palette
        crack: {
          bg: "#DCEAF7", // ferah açık mavi arka plan
          card: "#EEF5FC", // kart / yan yüzeyler
          accent: "#2563EB", // vurgu
          text: "#0F172A", // koyu metin
          muted: "#64748B",
          border: "#CBD5E1",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 3px rgba(15, 23, 42, 0.08), 0 4px 12px rgba(15, 23, 42, 0.06)",
        floating: "0 8px 24px rgba(15, 23, 42, 0.12)",
      },
      borderRadius: {
        xl: "16px",
        "2xl": "20px",
      },
    },
  },
  plugins: [],
};
