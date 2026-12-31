import js from "@eslint/js";
import globals from "globals";
export default [
  { ignores: ["node_modules/**", "vscode/dist/**", "artifacts/**", "nim/**", "deploy/**", "bakeoff/**", "cases/**", "fixtures/**"] },
  js.configs.recommended,
  { languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: { ...globals.node, ...globals.browser } } },
];
