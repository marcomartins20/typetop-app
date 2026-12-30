# Build typetop for Windows x64

Use Windows x64 with Node.js 24 or 26, npm, PowerShell and the .NET Framework 4.x C# compiler. Run these commands from the repository root in PowerShell.

```powershell
Set-Location app
npm ci
node node_modules/electron/install.js
Copy-Item accounts.example.json accounts.json
node --test test-*.cjs
.\build.ps1
```

The unpacked app is in `work/package-0.6.0` under the repository root. Start `tiptop.exe` there. The internal executable and profile names preserve compatibility with existing installations. Use a separate Windows test account to avoid sharing a live profile.

The empty configuration disables sign-in. Account features require a compatible Supabase backend. Only the project reference and a publishable client key belong in the local, ignored `accounts.json`. The backend supplies account roles. Never put a privileged key in the app.

To package an installer with a configured client, run `.\build.ps1 setup` from `app`. The installer is written to the repository root. Official update manifests are signed separately. The production backend, signing credentials and personal libraries are outside this repository.

The source is available for inspection. No open-source license is granted for typetop. Third-party components retain their own licenses.
