/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: '#151D2A',
          navyHover: '#1F2B3D',
          orange: '#CA743E',
          orangeHover: '#B3622F',
          orangeSoft: '#FDF4EE',
          red: '#DC2626',
          surface: '#F5F5F5',
        },
        mecha: {
          dark: '#151D2A',
          panel: '#1F2B3D',
          accent: '#CA743E',
          danger: '#DC2626',
          gold: '#F59E0B',
        },
      },
    },
  },
  plugins: [],
};
