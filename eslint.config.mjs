import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // The plain next/link loads every linked page in advance: 15 to 20 server calls per page view (see SmartLink).
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/components/SmartLink.tsx"],
    rules: { "no-restricted-imports": ["error", { paths: [{ name: "next/link", message: "Use @/components/SmartLink: it loads a page in advance only when the visitor points at the link." }] }] },
  },
  globalIgnores([".next/**", "out/**", "next-env.d.ts", "skills_install/**", "playwright-report/**", "test-results/**"]),
]);
