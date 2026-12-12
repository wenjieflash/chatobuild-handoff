import { createRequire } from "node:module";
import js from "@eslint/js";
import globals from "globals";
import jsdoc from "eslint-plugin-jsdoc";
import promise from "eslint-plugin-promise";
import sonarjs from "eslint-plugin-sonarjs";
import tseslint from "typescript-eslint";

const require = createRequire(import.meta.url);
const qualityConfig = require("./quality/config.json");
const sTier = qualityConfig.tiers.S;

export const coreQualityRules = {
  complexity: ["error", sTier.maxComplexity],
  "sonarjs/cognitive-complexity": ["error", sTier.maxCognitiveComplexity],
  "max-depth": ["error", sTier.maxDepth],
  "max-params": ["error", sTier.maxParams],
  "max-statements": ["error", sTier.maxStatements],
  "max-lines-per-function": [
    "error",
    { max: sTier.maxFunctionLines, skipBlankLines: true, skipComments: true },
  ],
  "max-lines": [
    "error",
    { max: sTier.maxFileLines, skipBlankLines: true, skipComments: true },
  ],
  "@typescript-eslint/no-explicit-any": "error",
  "@typescript-eslint/ban-ts-comment": "error",
  "@typescript-eslint/no-floating-promises": "error",
  "@typescript-eslint/no-misused-promises": "error",
  "@typescript-eslint/await-thenable": "error",
  "jsdoc/require-jsdoc": ["error", { publicOnly: true }],
  "jsdoc/require-param": "error",
  "jsdoc/require-returns": "error",
};

const sharedPlugins = {
  "@typescript-eslint": tseslint.plugin,
  jsdoc,
  promise,
  sonarjs,
};

export default [
  {
    ignores: [
      "**/node_modules/**",
      "coverage/**",
      ".stryker-tmp/**",
      "build/**",
      ".agents/**",
      "skills/handoff-package/lib/**",
      "skills/handoff-package/schema/**",
      "skills/handoff-package/vendor/**",
      "reports/**",
      "test-vectors/**",
      "protocol/**",
      "quality/selftest/**",
      "quality/fixtures/**",
      "packages/handoff-core/src/quality-fixtures/**",
      "packages/dsh-handoff/client.js",
      "packages/dsh-handoff/vendor/**",
    ],
  },
  js.configs.recommended,
  {
    files: ["**/*.{js,mjs,cjs}"],
    languageOptions: {
      parser: tseslint.parser,
      ecmaVersion: 2024,
      sourceType: "module",
      parserOptions: {
        projectService: true,
        allowDefaultProject: ["*.cjs", "eslint.config.js"],
      },
      globals: globals.node,
    },
    plugins: sharedPlugins,
    rules: {
      ...coreQualityRules,
      "no-console": "error",
      "no-empty": ["error", { allowEmptyCatch: false }],
      "no-var": "error",
      "prefer-const": "error",
      eqeqeq: ["error", "always"],
      curly: ["error", "all"],
      "no-implicit-coercion": "error",
      "no-throw-literal": "error",
      "promise/catch-or-return": ["error", { allowFinally: false }],
      "promise/param-names": "error",
    },
  },
  {
    files: ["eslint.config.js", ".dependency-cruiser.cjs"],
    languageOptions: {
      parserOptions: { projectService: false },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "off",
      "@typescript-eslint/no-misused-promises": "off",
      "@typescript-eslint/await-thenable": "off",
    },
  },
  {
    files: ["quality/fixtures/**/*.js"],
    languageOptions: {
      parserOptions: { projectService: false },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "off",
      "@typescript-eslint/no-misused-promises": "off",
      "@typescript-eslint/await-thenable": "off",
      "jsdoc/require-jsdoc": "off",
    },
  },
  {
    files: ["packages/handoff-core/test/**/*.js"],
    rules: {
      complexity: "off",
      "sonarjs/cognitive-complexity": "off",
      "max-lines": "off",
      "max-lines-per-function": "off",
      "max-statements": "off",
      "jsdoc/require-jsdoc": "off",
    },
  },
  {
    files: [
      "test/skill/**/*.js",
      "test/release/**/*.js",
      "packages/dsh-probe/**/*.js",
      "test/probe/**/*.js",
      "skills/**/*.mjs",
    ],
    languageOptions: {
      parserOptions: { projectService: false },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "off",
      "@typescript-eslint/no-misused-promises": "off",
      "@typescript-eslint/await-thenable": "off",
      "jsdoc/require-jsdoc": "off",
    },
  },
  {
    files: ["scripts/**/*.mjs", ".dependency-cruiser.cjs"],
    rules: {
      complexity: "off",
      "sonarjs/cognitive-complexity": "off",
      "max-lines": "off",
      "max-lines-per-function": "off",
      "jsdoc/require-jsdoc": "off",
      "no-console": "off",
    },
  },
];
