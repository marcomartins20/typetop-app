# Build typetop for Windows x64

Use Windows x64 with Node.js 24 or 26, npm, PowerShell and the .NET Framework 4.x C# compiler. Run these commands from the repository root in PowerShell.

```powershell
Set-Location app
npm ci
node node_modules/electron/install.js
node --test test-*.cjs
.\build.ps1
```

The unpacked app is in `work/package-0.6.1` under the repository root. Start `tiptop.exe` there. The internal executable and profile names preserve compatibility with existing installations. Use a separate Windows test account to avoid sharing a live profile.

To package the installer, run `.\build.ps1 setup` from `app`. The installer is written to the repository root. Official update manifests are signed separately. Signing credentials and personal libraries are outside this repository.

The source is available for inspection. No open-source license is granted for typetop. Third-party components retain their own licenses.

## macOS 13+ preview (Apple Silicon only)

Open the DMG and drag typetop into Applications. Eject the disk, then open typetop from Applications. This preview is ad hoc signed and has no Apple notarization. macOS may require confirmation in System Settings → Privacy & Security. Only approve a build you trust. No Terminal commands are required for installation.

To rebuild on Apple Silicon, use Node 24, npm, Python 3 and Xcode command line tools. Run `bash app/build-mac.sh` from the repository root. The disk image is written to `work/`. GitHub Actions also checks the mounted image, copies the app and tests two launches. Updates are manual. Font activation writes to ~/Library/Fonts/typetop. Deactivate managed fonts before uninstalling.
