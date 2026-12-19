import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        surface: 'var(--surface)',
        'surface-2': 'var(--surface-2)',
        'surface-3': 'var(--surface-3)',
        label: 'var(--label)',
        'secondary-label': 'var(--secondary-label)',
        'tertiary-label': 'var(--tertiary-label)',
        separator: 'var(--separator)',
        accent: 'var(--accent)',
        green: 'var(--green)',
        orange: 'var(--orange)',
        red: 'var(--red)',
        purple: 'var(--purple)',
        yellow: 'var(--yellow)',
        gray: 'var(--gray)',
      },
      borderRadius: {
        card: 'var(--radius-card)',
        btn: 'var(--radius-button)',
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Display"',
          '"SF Pro Text"',
          'Inter',
          'system-ui',
          'sans-serif',
        ],
        numeric: [
          '"SF Pro Rounded"',
          '-apple-system',
          'BlinkMacSystemFont',
          'Inter',
          'system-ui',
          'sans-serif',
        ],
      },
      transitionTimingFunction: {
        ios: 'cubic-bezier(0.32, 0.72, 0, 1)',
        spring: 'cubic-bezier(0.175, 0.885, 0.32, 1.275)',
      },
      screens: {
        xs: '375px',
        pro: '430px',
      },
    },
  },
  plugins: [],
} satisfies Config;
