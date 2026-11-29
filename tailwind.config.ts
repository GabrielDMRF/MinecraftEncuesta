import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        space: "#09090b",
        violet: { neon: "#8b5cf6" }
      },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "Arial", "sans-serif"]
      },
      boxShadow: {
        glow: "0 0 42px rgba(139, 92, 246, 0.24)"
      }
    }
  },
  plugins: []
};

export default config;
