/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        side: { DEFAULT: '#082124', hover: '#0e3135', text: '#9db5b7', gold: '#fae2aa' },
        page: '#f4f7f6',
        line: '#dbe5e0',
        brand: { 50: '#ecf7f3', 100: '#d3ece3', 200: '#a8d9c7', 500: '#17916c', 600: '#0f6b50', 700: '#0b5a43', 800: '#084636' },
      },
      fontFamily: { sans: ['Inter', 'Noto Sans Bengali', 'system-ui', 'Segoe UI', 'sans-serif'] },
    },
  },
  plugins: [],
};
