/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        king: {
          50: '#eef4ff',
          100: '#d9e6ff',
          200: '#bcd4ff',
          300: '#8eb8ff',
          400: '#5991ff',
          500: '#3368ff',
          600: '#1b45f5',
          700: '#1434d6',
          800: '#152ca8',
          900: '#162984',
          950: '#0f1a52',
        },
      },
    },
  },
  plugins: [],
};
