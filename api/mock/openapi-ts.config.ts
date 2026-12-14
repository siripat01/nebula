import { defineConfig } from "@hey-api/openapi-ts";

export default defineConfig({
  input: "../openapi.yaml",
  output: { path: "src/gen", clean: true },
  plugins: ["@hey-api/typescript"],
});
