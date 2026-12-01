// L5: packages dist/desktop (built ON Windows) into a portable .zip and, with
// NSIS (makensis; the CI installs NSIS 3.13 with Chocolatey), a per-user
// installer: no administrator rights, Start menu shortcut, uninstaller in
// "Installed apps". Projects in %APPDATA% are never touched by it.
// Unsigned: Windows SmartScreen warns until a code-signing certificate is
// used. Usage: pnpm build:desktop && node scripts/package-windows.mjs
// WCF_SKIP_INSTALLER=1 builds only the .zip (no NSIS on this computer).
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

if (process.platform !== "win32") throw new Error("Windows only.");
const root = process.cwd();
const desktop = join(root, "dist", "desktop");
if (!existsSync(join(desktop, "main.mjs")))
  throw new Error("Run pnpm build:desktop first.");

const product = "Web Content Flow";
const version = JSON.parse(
  readFileSync(join(root, "package.json"), "utf8"),
).version;
const release = join(root, "dist", "release");
const appDir = join(release, `${product}-win32-x64`);

rmSync(release, { recursive: true, force: true });
mkdirSync(release, { recursive: true });

console.warn("1/3 app directory");
cpSync(join(root, "node_modules", "electron", "dist"), appDir, {
  recursive: true,
});
renameSync(join(appDir, "electron.exe"), join(appDir, `${product}.exe`));
rmSync(join(appDir, "resources", "default_app.asar"), { force: true });
cpSync(desktop, join(appDir, "resources", "app"), { recursive: true });

console.warn("2/3 zip");
const zip = join(release, `web-content-flow-${version}-win32-x64.zip`);
execFileSync(
  "powershell.exe",
  [
    "-NoProfile",
    "-Command",
    `Compress-Archive -Path '${appDir}' -DestinationPath '${zip}' -Force`,
  ],
  { stdio: "inherit" },
);
console.warn(`Ready: ${zip}`);

if (process.env.WCF_SKIP_INSTALLER === "1") process.exit(0);
console.warn("3/3 installer");
const makensis = [
  "makensis",
  join(
    process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)",
    "NSIS",
    "makensis.exe",
  ),
  join(process.env.ProgramFiles ?? "C:\\Program Files", "NSIS", "makensis.exe"),
].find((candidate) => {
  try {
    execFileSync(candidate, ["-VERSION"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
});
if (!makensis) throw new Error("NSIS not found (or set WCF_SKIP_INSTALLER=1).");
const setup = join(release, `web-content-flow-${version}-win32-x64-setup.exe`);
const script = join(release, "installer.nsi");
// makensis cannot open paths over 260 characters, and Next's traced
// node_modules are deep: read the app through a short virtual drive.
const drive = ["W", "V", "U", "T", "S", "R", "Q", "P"].find(
  (letter) => !existsSync(`${letter}:\\`),
);
if (!drive) throw new Error("No free drive letter for the installer build.");
execFileSync("subst", [`${drive}:`, release]);
try {
  writeFileSync(
    script,
    installerScript({
      appDir: `${drive}:\\${product}-win32-x64`,
      setup,
      version,
      product,
    }),
    "utf8",
  );
  execFileSync(makensis, ["/V2", "/INPUTCHARSET", "UTF8", script], {
    stdio: "inherit",
  });
} finally {
  execFileSync("subst", [`${drive}:`, "/D"]);
  rmSync(script, { force: true });
}
console.warn(`Ready: ${setup}`);

function installerScript({ appDir, setup, version, product }) {
  const key = `Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\WebContentFlow`;
  return `Unicode true
SetCompressor /SOLID lzma
Name "${product}"
OutFile "${setup}"
; A short folder keeps the deepest app file (about 200 characters) under
; Windows' 260-character limit; long paths also work where Windows allows.
InstallDir "$LOCALAPPDATA\\Programs\\WCF"
ManifestLongPathAware true
RequestExecutionLevel user
ShowInstDetails nevershow
VIProductVersion "${version}.0"
VIAddVersionKey "ProductName" "${product}"
VIAddVersionKey "ProductVersion" "${version}"
VIAddVersionKey "FileVersion" "${version}"
VIAddVersionKey "FileDescription" "${product} installer"
VIAddVersionKey "LegalCopyright" ""
Page directory
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

Section
  ; Upgrade in place: replace the application files only. Projects live in
  ; %APPDATA%\\${product} and are not part of this directory.
  RMDir /r "$INSTDIR\\resources\\app"
  SetOutPath "$INSTDIR"
  File /r "${appDir}\\*"
  WriteUninstaller "$INSTDIR\\Uninstall ${product}.exe"
  CreateShortcut "$SMPROGRAMS\\${product}.lnk" "$INSTDIR\\${product}.exe"
  WriteRegStr HKCU "${key}" "DisplayName" "${product}"
  WriteRegStr HKCU "${key}" "DisplayVersion" "${version}"
  WriteRegStr HKCU "${key}" "Publisher" "${product}"
  WriteRegStr HKCU "${key}" "DisplayIcon" "$INSTDIR\\${product}.exe"
  WriteRegStr HKCU "${key}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${key}" "UninstallString" '"$INSTDIR\\Uninstall ${product}.exe"'
  WriteRegStr HKCU "${key}" "QuietUninstallString" '"$INSTDIR\\Uninstall ${product}.exe" /S'
  WriteRegDWORD HKCU "${key}" "NoModify" 1
  WriteRegDWORD HKCU "${key}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  ; Removes the application only. Projects in %APPDATA%\\${product} stay.
  Delete "$SMPROGRAMS\\${product}.lnk"
  RMDir /r "$INSTDIR\\resources"
  RMDir /r "$INSTDIR\\locales"
  Delete "$INSTDIR\\*.*"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${key}"
SectionEnd
`;
}
