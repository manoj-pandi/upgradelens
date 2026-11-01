import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Sample code the scanner reads in tests. It's old-style on purpose, so don't lint it.
    "tests/fixtures/**",
    // The example app for the "Try an example" button. Also old-style on purpose.
    "examples/**",
  ]),
]);

export default eslintConfig;
