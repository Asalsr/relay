/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}",
  ],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        primary: "#1D9E75",
        "primary-dark": "#0F6E56",
        surface: "#F7F6F2",
        border: "rgba(0,0,0,0.10)",
      },
    },
  },
  plugins: [],
};
