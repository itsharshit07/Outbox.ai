import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: { ink: "#17212b", mist: "#f5f7f8", teal: "#0f766e" },
      boxShadow: { panel: "0 1px 2px rgba(15, 23, 42, .06), 0 8px 24px rgba(15, 23, 42, .04)" },
    },
  },
  plugins: [],
} satisfies Config;
