/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        mono: {
          bg: '#0A0A0A',
          shell: '#141414',
          surface: '#1A1A1A',
          elevated: '#202020',
          border: '#303030',
          hairline: '#242424',
          text: '#F5F5F5',
          secondary: '#A0A0A0',
          muted: '#707070',
          white: '#FFFFFF',
          ok: '#5E9E76',
          warn: '#C4934A',
          danger: '#C75B5B',
        },
      },
      fontFamily: {
        sans: ['IBM Plex Sans', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'Cascadia Code', 'Consolas', 'monospace'],
      },
      borderRadius: {
        panel: '6px',
        ctrl: '4px',
      },
    },
  },
  plugins: [],
};
