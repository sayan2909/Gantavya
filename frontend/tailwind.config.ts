import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: "rgb(var(--rgb-canvas) / <alpha-value>)",
        surface: "rgb(var(--rgb-surface) / <alpha-value>)",
        "surface-muted": "rgb(var(--rgb-surface-muted) / <alpha-value>)",
        ink: "rgb(var(--rgb-ink) / <alpha-value>)",
        "ink-muted": "rgb(var(--rgb-ink-muted) / <alpha-value>)",
        border: "rgb(var(--rgb-border) / <alpha-value>)",
        brand: {
          DEFAULT: "rgb(var(--rgb-brand) / <alpha-value>)",
          hover: "rgb(var(--rgb-brand-hover) / <alpha-value>)",
          ink: "rgb(var(--rgb-brand-ink) / <alpha-value>)",
        },
        highlight: "rgb(var(--rgb-highlight) / <alpha-value>)",
        accent: {
          DEFAULT: "var(--color-accent)",
          soft: "var(--color-accent-soft)",
        },
        status: {
          official: "var(--color-status-official)",
          strong: "var(--color-status-strong)",
          good: "var(--color-status-good)",
          early: "var(--color-status-early)",
          unverified: "var(--color-status-unverified)",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "var(--font-bengali)", "system-ui", "sans-serif"],
        bengali: ["var(--font-bengali)", "system-ui", "sans-serif"],
      },
      minHeight: {
        tap: "44px",
      },
      minWidth: {
        tap: "44px",
      },
    },
  },
  plugins: [],
};

export default config;
