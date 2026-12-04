import type { Config } from "tailwindcss"

const config: Config = {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./components/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        soft: "#f5f6f8",
        gold: { DEFAULT: "#d9a441" },
        mission: { green: "#247a58" },
      },
    },
  },
  plugins: [],
}

export default config