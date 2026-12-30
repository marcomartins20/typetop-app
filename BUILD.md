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
