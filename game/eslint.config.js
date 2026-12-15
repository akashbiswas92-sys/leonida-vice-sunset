import globals from "globals";

/* Catches what breaks a game module at run time: names that were never
   declared (a typo, or a global another file no longer provides),
   assignments to undeclared names (an error in strict-mode modules),
   duplicate keys and unreachable code. Style is left alone. */
export default [
  { ignores: ["dist/**", "node_modules/**"] },
  {
    files: ["js/**/*.js", "src/**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: { ...globals.browser, THREE: "writable", LVS: "writable", fflate: "readonly" },
    },
    rules: {
      "no-undef": "error",
      "no-dupe-keys": "error",
      "no-unreachable": "error",
      "no-const-assign": "error",
      "no-redeclare": "off",
    },
  },
];
