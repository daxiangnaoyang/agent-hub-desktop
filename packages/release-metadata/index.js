const repositoryUrl = "https://github.com/daxiangnaoyang/agent-hub-desktop";
const version = "1.1.0";
const assetName = "Agent-Central-Brain_1.1.0_aarch64.dmg";

export const release = Object.freeze({
  productName: "智能中枢-Agent Central Brain",
  version,
  repositoryUrl,
  releaseUrl: `${repositoryUrl}/releases/tag/v${version}`,
  platform: "macos-arm64",
  assetName,
  downloadUrl: `${repositoryUrl}/releases/download/v${version}/${assetName}`,
  sha256: "5e42cda021c29aeff96a2a158a4c35ab919334d81267522fcd214017db6a3c9e",
  signed: false,
  notarized: false,
});

export default release;
