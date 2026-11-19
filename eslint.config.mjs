import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript", "plugin:jsx-a11y/recommended"),
  {
    rules: {
      // These wrap a real <input> or <select>, so a <label> around them labels it; and a checkbox's label text
      // often sits two spans down (a bold name and a line of detail).
      "jsx-a11y/label-has-associated-control": [
        "error",
        { controlComponents: ["PasswordInput", "PaidSelect", "WorksLikeSelect", "PersonSelect"], depth: 3 },
      ],
      // A region that scrolls sideways must take focus so keyboard users can scroll it.
      "jsx-a11y/no-noninteractive-tabindex": ["error", { tags: [], roles: ["tabpanel", "region"] }],
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
    ],
  },
];

export default eslintConfig;
