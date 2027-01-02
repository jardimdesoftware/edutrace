import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const readJson = (path: string) => JSON.parse(readFileSync(join(root, path), "utf8"));

describe("package license metadata", () => {
  it("declares the Apache-2.0 license from the LICENSE file in both packages", () => {
    const license = readFileSync(join(root, "LICENSE"), "utf8");
    assert.match(license, /Apache License\s+Version 2\.0/);

    for (const path of ["back/package.json", "front/package.json"]) {
      assert.equal(readJson(path).license, "Apache-2.0", path);
    }
  });
});
