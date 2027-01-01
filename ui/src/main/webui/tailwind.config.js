const plugin = require('tailwindcss/plugin');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,ts}'],
  // `dark:` follows the app's own switch (ThemeService sets .dark on <html>), not the system setting
  darkMode: 'selector',
  corePlugins: {
    preflight: false, // Avoid conflicts with Optimus UI and existing styles
  },
  plugins: [
    // Phones up to 540px. A variant, not a screen: Tailwind offers min-[…] and max-[…] only
    // while every screen is a plain min-width, and a { max } screen switched them off.
    plugin(({ addVariant }) => addVariant('xs', '@media (max-width: 540px)')),
  ],
};
