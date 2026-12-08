import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const readJson = (path) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const manifest = readJson("../static/module.json");
const pkg = readJson("../package.json");

assert.match(
  pkg.version,
  /^2\.\d+\.\d+$/,
  "Foundry v13 requires a 2.x Crew Tools version",
);
assert.equal(
  manifest.version,
  pkg.version,
  "Package and manifest versions must match",
);
assert.deepEqual(manifest.compatibility, {
  minimum: "13",
  verified: "13",
  maximum: "13",
});
assert.equal(
  manifest.manifest,
  "https://raw.githubusercontent.com/GMPneuma/PneumaCrewTools/foundry-v13/static/module.json",
);
assert.equal(
  manifest.download,
  `https://github.com/GMPneuma/PneumaCrewTools/releases/download/v${pkg.version}/pneuma-crewtools.zip`,
);
