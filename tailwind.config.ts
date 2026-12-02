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

/**
 * Brand identity (logo: black shield, white outline, red field): neutral greys
 * instead of the blue-tinted "slate"/"gray" scales, so the UI reads as
 * red · white · black in both themes.
 */
const SOURCE_FAMILY: Partial<Record<(typeof FAMILIES)[number], string>> = { slate: "zinc", gray: "zinc" };

const themedColors: Record<string, Record<string, string>> = {};
const darkVars: Record<string, string> = {};
const lightVars: Record<string, string> = {};
for (const family of FAMILIES) {
  themedColors[family] = {};
  SHADES.forEach((shade, i) => {
    const varName = `--c-${family}-${shade}`;
    themedColors[family][shade] = `rgb(var(${varName}) / <alpha-value>)`;
    const source = palette[SOURCE_FAMILY[family] ?? family];
    darkVars[varName] = hexToRgb(source[shade]);
    lightVars[varName] = hexToRgb(source[SHADES[SHADES.length - 1 - i]]);
  });
}

const brandDark: Record<string, string> = {
  "--uec-bg": "10 10 12",
  "--uec-surface": "20 20 23",
  "--uec-elevated": "28 28 32",
  "--uec-border": "39 39 44",
  "--uec-border-light": "58 58 66",
  "--uec-text": "250 250 250",
  "--uec-muted": "161 161 170",
  "--uec-brand": "204 15 24",
  "--uec-brand-strong": "165 12 20",
  "--c-white": "255 255 255",
  "--c-black": "0 0 0",
};
const brandLight: Record<string, string> = {
  "--uec-bg": "247 247 248",
  "--uec-surface": "255 255 255",
  "--uec-elevated": "244 244 245",
  "--uec-border": "228 228 231",
  "--uec-border-light": "212 212 216",
  "--uec-text": "24 24 27",
  "--uec-muted": "113 113 122",
  "--uec-brand": "204 15 24",
  "--uec-brand-strong": "165 12 20",
  "--c-white": "24 24 27",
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
          red: v("--uec-brand"),
          redHover: v("--uec-brand-strong"),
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
        "spin-slow": "spin 1.4s linear infinite",
        shimmer: "shimmer 1.6s ease-in-out infinite",
        "fade-up": "fade-up 0.35s ease-out both",
        "logo-breathe": "logo-breathe 1.8s ease-in-out infinite",
      },
      keyframes: {
        shimmer: { "0%": { backgroundPosition: "-400px 0" }, "100%": { backgroundPosition: "400px 0" } },
        "fade-up": { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "none" } },
        "logo-breathe": { "0%,100%": { transform: "scale(1)" }, "50%": { transform: "scale(0.94)" } },
      },
      boxShadow: {
        brand: "0 10px 30px -10px rgb(var(--uec-brand) / 0.45)",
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
