/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        halo: {
          bg: '#0b0f17',
          surface: '#12161c',
          accent: '#38bdf8',
          cyan: '#22d3ee',
        },
      },
    },
  },
  plugins: [],
};
