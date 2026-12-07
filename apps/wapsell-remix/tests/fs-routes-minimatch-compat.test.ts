import { readFileSync } from "node:fs";
import { Minimatch } from "../vendor/react-router-fs-routes/node_modules/minimatch/dist/esm/index.js";
import { describe, expect, it } from "vitest";

describe("React Router fs-routes minimatch 11 compatibility", () => {
  it("preserves hidden-file and custom ignored-route patterns", () => {
    const patterns = ["**/.*", "**/*.test.tsx"].map(
      (pattern) => new Minimatch(pattern),
    );
    const isIgnored = (file: string) =>
      patterns.some((matcher) => matcher.match(file));

    expect(isIgnored("routes/.hidden.tsx")).toBe(true);
    expect(isIgnored("routes/nested/.hidden.tsx")).toBe(true);
    expect(isIgnored("routes/private.test.tsx")).toBe(true);
    expect(isIgnored("routes/about.tsx")).toBe(false);

    const implementation = readFileSync(
      new URL("../vendor/react-router-fs-routes/dist/index.js", import.meta.url),
      "utf8",
    );
    expect(implementation).toContain('import { Minimatch } from "minimatch";');
    expect(implementation).toContain("matcher.match(relativePath)");
  });
});
