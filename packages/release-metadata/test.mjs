import assert from "node:assert/strict";

import release from "./index.js";

assert.equal(release.productName, "智能中枢-Agent Central Brain");
assert.equal(release.version, "1.1.0");
assert.equal(release.platform, "macos-arm64");
assert.match(release.sha256, /^[a-f0-9]{64}$/);
assert.equal(
  release.downloadUrl,
  "https://github.com/daxiangnaoyang/agent-hub-desktop/releases/download/v1.1.0/Agent-Central-Brain_1.1.0_aarch64.dmg",
);
assert.equal(release.signed, false);
assert.equal(release.notarized, false);

console.log("release metadata verified");
