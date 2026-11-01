// Mac: an ad-hoc signature, so macOS (especially Apple silicon) opens the unsigned app after "right-click → Open"
const { execFileSync } = require("child_process"), path = require("path");
exports.default = async ctx => {
  if (ctx.electronPlatformName !== "darwin") return;
  const app = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + ".app");
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", app], { stdio: "inherit" });
};
