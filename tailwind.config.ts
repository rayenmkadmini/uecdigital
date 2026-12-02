import type { Config } from "tailwindcss";
import defaultColors from "tailwindcss/colors";
import plugin from "tailwindcss/plugin";

/**
 * THEMING STRATEGY (dark / light)
 * --------------------------------
 * The UI was designed dark-first. Every Tailwind colour family is exposed through
 * CSS variables. In dark mode the variables hold the stock Tailwind values; in
 * light mode (`html.light`) each scale is mirrored (50↔950, 100↔900, …) so
 * "bg-slate-800 text-slate-300" becomes "slate-200 / slate-700" automatically.
 * Brand tokens (`uec-*`) get hand-tuned values for both themes.
 * `text-on-accent` stays white on coloured (red / blue / green) surfaces.
 */

const FAMILIES = [
  "slate", "gray", "zinc", "neutral", "stone", "red", "orange", "amber", "yellow", "lime", "green",
  "emerald", "teal", "cyan", "sky", "blue", "indigo", "violet", "purple", "fuchsia", "pink", "rose",
] as const;
const SHADES = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"] as const;

function hexToRgb(hex: string): string {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

const palette = defaultColors as unknown as Record<string, Record<string, string>>;

const themedColors: Record<string, Record<string, string>> = {};
const darkVars: Record<string, string> = {};
const lightVars: Record<string, string> = {};
for (const family of FAMILIES) {
  themedColors[family] = {};
  SHADES.forEach((shade, i) => {
    const varName = `--c-${family}-${shade}`;
    themedColors[family][shade] = `rgb(var(${varName}) / <alpha-value>)`;
    darkVars[varName] = hexToRgb(palette[family][shade]);
    lightVars[varName] = hexToRgb(palette[family][SHADES[SHADES.length - 1 - i]]);
  });
}

const brandDark: Record<string, string> = {
  "--uec-bg": "11 16 32",
  "--uec-surface": "17 24 39",
  "--uec-elevated": "23 32 51",
  "--uec-border": "31 41 55",
  "--uec-border-light": "39 53 79",
  "--uec-text": "248 250 252",
  "--uec-muted": "148 163 184",
  "--c-white": "255 255 255",
  "--c-black": "0 0 0",
};
const brandLight: Record<string, string> = {
  "--uec-bg": "244 246 250",
  "--uec-surface": "255 255 255",
  "--uec-elevated": "241 245 249",
  "--uec-border": "226 232 240",
  "--uec-border-light": "203 213 225",
  "--uec-text": "15 23 42",
  "--uec-muted": "100 116 139",
  "--c-white": "15 23 42",
  "--c-black": "0 0 0",
};

const v = (name: string) => `rgb(var(${name}) / <alpha-value>)`;

const config: Config = {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ...themedColors,
        white: v("--c-white"),
        black: v("--c-black"),
        "on-accent": "#FFFFFF",
        uec: {
          bg: v("--uec-bg"),
          surface: v("--uec-surface"),
          elevated: v("--uec-elevated"),
          border: v("--uec-border"),
          borderLight: v("--uec-border-light"),
          red: "#D62839",
          redHover: "#B91C1C",
          blue: "#2563EB",
          blueHover: "#1D4ED8",
          cyan: "#22D3EE",
          text: v("--uec-text"),
          muted: v("--uec-muted"),
          gold: "#F59E0B",
          success: "#10B981",
          warning: "#F59E0B",
          danger: "#EF4444",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        arabic: ["var(--font-cairo)", "system-ui", "sans-serif"],
      },
      animation: {
        "pulse-subtle": "pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite",
      },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({
        ":root": { ...darkVars, ...brandDark, colorScheme: "dark" },
        "html.light": { ...lightVars, ...brandLight, colorScheme: "light" },
      });
    }),
  ],
};

export default config;
