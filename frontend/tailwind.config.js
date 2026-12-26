/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        asphalt: "#0f172a",
        amberSignal: "#f59e0b",
      },
    },
  },
  plugins: [],
};
