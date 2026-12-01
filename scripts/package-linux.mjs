// L5: packages dist/desktop (built ON Linux) into a .tar.gz, a .deb and (x64)
// an AppImage. Same approach as package-macos.mjs: copy Electron, rename, ship
// the app as built. Electron's chrome-sandbox must be setuid root, which the
// .deb sets; the AppImage cannot, so it drops the helper and Chromium uses the
// user-namespace sandbox instead (never --no-sandbox).
// LF-23: appimagetool and its runtime are pinned GitHub release assets (MIT),
// checked against SHA-256 before use and cached in node_modules/.cache.
// Usage: pnpm build:desktop && node scripts/package-linux.mjs
// WCF_SKIP_APPIMAGE=1 builds only the .tar.gz and the .deb.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

if (process.platform !== "linux") throw new Error("Linux only.");
const root = process.cwd();
const desktop = join(root, "dist", "desktop");
if (!existsSync(join(desktop, "main.mjs")))
  throw new Error("Run pnpm build:desktop first.");

const name = "web-content-flow";
const product = "Web Content Flow";
const version = JSON.parse(
  readFileSync(join(root, "package.json"), "utf8"),
).version;
const arch = process.arch === "arm64" ? "arm64" : "x64";
const debArch = arch === "arm64" ? "arm64" : "amd64";
const release = join(root, "dist", "release");
const appDir = join(release, `${name}-linux-${arch}`);
const run = (command, args, cwd) =>
  execFileSync(command, args, { stdio: "inherit", cwd });

rmSync(release, { recursive: true, force: true });
mkdirSync(release, { recursive: true });

console.warn("1/4 app directory");
cpSync(join(root, "node_modules", "electron", "dist"), appDir, {
  recursive: true,
  verbatimSymlinks: true,
});
renameSync(join(appDir, "electron"), join(appDir, name));
rmSync(join(appDir, "resources", "default_app.asar"), { force: true });
cpSync(desktop, join(appDir, "resources", "app"), {
  recursive: true,
  verbatimSymlinks: true,
});

console.warn("2/4 tar.gz");
run(
  "tar",
  [
    "-czf",
    join(release, `${name}-${version}-linux-${arch}.tar.gz`),
    `${name}-linux-${arch}`,
  ],
  release,
);

console.warn("3/4 .deb");
const deb = join(release, "deb");
const installDir = join(deb, "opt", name);
cpSync(appDir, installDir, { recursive: true, verbatimSymlinks: true });
mkdirSync(join(deb, "usr", "share", "applications"), { recursive: true });
writeFileSync(
  join(deb, "usr", "share", "applications", `${name}.desktop`),
  `[Desktop Entry]\nName=${product}\nExec=/opt/${name}/${name} %U\nTerminal=false\nType=Application\nCategories=Office;\n`,
);
// L8: polkit action for the owner password reset (auth_self).
mkdirSync(join(deb, "usr", "share", "polkit-1", "actions"), {
  recursive: true,
});
cpSync(
  join(root, "src", "desktop", "linux", "com.webcontentflow.desktop.policy"),
  join(
    deb,
    "usr",
    "share",
    "polkit-1",
    "actions",
    "com.webcontentflow.desktop.policy",
  ),
);
mkdirSync(join(deb, "DEBIAN"), { recursive: true });
writeFileSync(
  join(deb, "DEBIAN", "control"),
  [
    `Package: ${name}`,
    `Version: ${version}`,
    `Architecture: ${debArch}`,
    "Maintainer: Web Content Flow <support@webcontentflow.com>",
    "Depends: libgtk-3-0, libnss3, libxss1, libasound2 | libasound2t64, libsecret-1-0",
    "Section: office",
    "Priority: optional",
    `Description: ${product} desktop edition (local-first, local AI)`,
    "",
  ].join("\n"),
);
writeFileSync(
  join(deb, "DEBIAN", "postinst"),
  `#!/bin/sh\nset -e\nchown root:root /opt/${name}/chrome-sandbox\nchmod 4755 /opt/${name}/chrome-sandbox\n`,
);
chmodSync(join(deb, "DEBIAN", "postinst"), 0o755);
run("dpkg-deb", [
  "--root-owner-group",
  "--build",
  deb,
  join(release, `${name}_${version}_${debArch}.deb`),
]);
rmSync(deb, { recursive: true, force: true });

if (process.env.WCF_SKIP_APPIMAGE === "1" || arch !== "x64") {
  console.warn(`Ready: ${release} (no AppImage)`);
  process.exit(0);
}
console.warn("4/4 AppImage");
const tools = {
  appimagetool: {
    url: "https://github.com/AppImage/appimagetool/releases/download/1.9.1/appimagetool-x86_64.AppImage",
    sha256: "ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0",
  },
  runtime: {
    url: "https://github.com/AppImage/type2-runtime/releases/download/20251108/runtime-x86_64",
    sha256: "2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d",
  },
};
const cache = join(root, "node_modules", ".cache", "wcf-appimage");
mkdirSync(cache, { recursive: true });
const tool = {};
for (const [key, { url, sha256 }] of Object.entries(tools)) {
  const file = join(cache, `${key}-${sha256.slice(0, 12)}`);
  if (!existsSync(file)) {
    // GitHub's release CDN fails now and then: retry before giving up.
    let response;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      response = await fetch(url).catch(() => undefined);
      if (response?.ok) break;
      await new Promise((resolve) => setTimeout(resolve, attempt * 5000));
    }
    if (!response?.ok)
      throw new Error(`${key}: HTTP ${response?.status ?? "no response"}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (digest !== sha256) throw new Error(`${key}: SHA-256 mismatch`);
    writeFileSync(file, bytes, { mode: 0o755 });
  }
  const digest = createHash("sha256").update(readFileSync(file)).digest("hex");
  if (digest !== sha256) throw new Error(`${key}: cached file changed`);
  tool[key] = file;
}
const appImageDir = join(release, `${product}.AppDir`);
cpSync(appDir, join(appImageDir, "usr", "lib", name), {
  recursive: true,
  verbatimSymlinks: true,
});
// A non-setuid chrome-sandbox makes Chromium abort; without it Chromium
// uses the unprivileged user-namespace sandbox.
rmSync(join(appImageDir, "usr", "lib", name, "chrome-sandbox"));
writeFileSync(
  join(appImageDir, "AppRun"),
  `#!/bin/sh\nHERE="$(dirname "$(readlink -f "$0")")"\nexec "$HERE/usr/lib/${name}/${name}" "$@"\n`,
  { mode: 0o755 },
);
writeFileSync(
  join(appImageDir, `${name}.desktop`),
  `[Desktop Entry]\nName=${product}\nExec=${name} %U\nIcon=${name}\nTerminal=false\nType=Application\nCategories=Office;\n`,
);
cpSync(
  join(root, "public", "brand", "social", "apple-touch-icon.png"),
  join(appImageDir, `${name}.png`),
);
symlinkSync(`${name}.png`, join(appImageDir, ".DirIcon"));
const appImage = join(release, `${name}-${version}-linux-x64.AppImage`);
execFileSync(
  tool.appimagetool,
  ["--no-appstream", "--runtime-file", tool.runtime, appImageDir, appImage],
  {
    stdio: "inherit",
    // The CI runners have no FUSE: run the tool from its extracted files.
    env: { ...process.env, ARCH: "x86_64", APPIMAGE_EXTRACT_AND_RUN: "1" },
  },
);
rmSync(appImageDir, { recursive: true, force: true });
console.warn(`Ready: ${release}`);
