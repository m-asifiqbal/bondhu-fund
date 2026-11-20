/** @type {import('tailwindcss').Config} */
// Theme colours are CSS variables set at run time (src/theme/themes.ts): the accent ramp, the night surfaces and the day page tint.
const v = (name) => `rgb(var(${name}) / <alpha-value>)`;
const ramp = Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map(k => [k, v('--ac-' + k)]));
const night = Object.fromEntries(["0b1317","0c161c","0f1a20","101b21","111e24","121f26","132026","132027","142026","14232b","15232b","16252d","182830","1a2b34","1b2c34","1d2e36","1d303b","22343d","22353f","223640","243d48","283d47","283e4a","2a3f49","2d424e","2c4250","2e4553","2f4a58","34505e","3a5463","0f1f27","12202a"].map(h => [h, v('--nt-' + h)]));

module.exports = {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // corner radii are 5px (0.3125rem) smaller than Tailwind's defaults for lg and up
      borderRadius: { lg: '0.25rem', xl: '0.4375rem', '2xl': '0.6875rem', '3xl': '1.1875rem' },
      colors: {
        sidebar: {
          DEFAULT: '#082124',
          hover: '#0e3135',
          active: '#fae2aa',
          activeText: '#082124',
          text: '#8ba2a4',
          textMuted: '#5d7577',
        },
        page: {
          DEFAULT: '#f4f7f6',
          dark: '#0d161a',
          card: '#ffffff',
          cardDark: '#142026',
          border: '#dbe5e0',
          borderDark: '#22353f',
          hover: '#eef4f1',
          hoverDark: '#1a2b34',
        },
        brand: { DEFAULT: v('--ac-800'), hover: v('--ac-700'), light: v('--ac-100'), dark: v('--ac-700') },
        accent: ramp,
        night,
        daybg: v('--day-bg'),
      },
      fontFamily: {
        sans: ['Inter', 'Noto Sans Bengali', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

