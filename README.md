![typetop — Just your type. Font Manager for Windows x64](cover.png)

<p align="center">
  <a href="https://github.com/marcomartins20/typetop-app/releases/latest"><strong>Get the latest release for Windows x64</strong></a>
  &nbsp; · &nbsp; <a href="#take-a-tour">Screenshots</a>
  &nbsp; · &nbsp; <a href="#install-and-update">Installation</a>
  &nbsp; · &nbsp; <a href="CATALOGS.md">Catalog guide</a>
</p>

# typetop — Font Manager

[Windows source](app/) · [Build guide](BUILD.md) · [Privacy](PRIVACY.md)

**Upgrading from tiptop?** Close the tray app and install this build manually once. Back up your local files first. This build retains the existing Windows profile. Download any online-only fonts before switching.

Type a line of copy once and compare it across your library. Keep the fonts you need active in Windows, group families by project and check for newer styles without changing the version a project already uses. Your local library works offline, with or without an account.

**[Download typetop 0.6.0](https://github.com/marcomartins20/typetop-app/releases/download/v0.6.0/typetop-0.6.0-setup.exe)** · [Release notes](https://github.com/marcomartins20/typetop-app/releases/tag/v0.6.0) · [SHA-256](SHA256SUMS.txt)

[![The typetop library previews Letters from Lisbon in several typefaces](screenshots/library.png)](screenshots/library.png)

## What’s new in 0.6.0

- Organize your fonts locally and choose a backup folder on your PC, OneDrive, Dropbox or Google Drive.
- Sign in with Google to view your account and plan. All accounts use the same installer and backup options.
- Check for signed Windows updates without signing in to GitHub.
- Upgrade from tiptop by closing it in the tray and running this installer once. Keep a copy of your fonts before upgrading. Existing Windows profiles and local libraries are preserved.

## Take a tour

| Compare a shortlist | Browse a family |
| --- | --- |
| [![Four typefaces in Compare](screenshots/compare.png)](screenshots/compare.png) | [![Four styles in the Georgia family](screenshots/family.png)](screenshots/family.png) |
| **Check a version and its Windows status** | **Adjust variable axes and copy glyphs** |
| [![Bahnschrift version, activation and preview](screenshots/details.png)](screenshots/details.png) | [![Weight, width and character picker](screenshots/glyphs.png)](screenshots/glyphs.png) |

**Build your library.** Use **Add files** or **Import folder** to copy fonts into typetop. **Watch folder** follows changes where your files already live. Right-click a watched folder to stop monitoring it.

**Organize a project.** Mark favorites and use **Details → Collections** to group fonts. Enter `Editorial/Covers` to create a nested collection. Preview WOFF and WOFF2 files or activate TTF and OTF fonts for your Windows user.

**Manage versions.** Look for **Latest** and **Older** when multiple versions are in your library. Automatic online checks cover matching Google Fonts styles only. A missing update badge does not guarantee you have the latest release from the foundry.

**Shortcuts** &nbsp; <kbd>Ctrl</kbd> + <kbd>F</kbd> Search &nbsp; · &nbsp; <kbd>Ctrl</kbd> + <kbd>,</kbd> Settings &nbsp; · &nbsp; <kbd>F5</kbd> Rescan

## Discover fonts

[![Google Fonts with preview text and a style selector for each family](screenshots/google-fonts.png)](screenshots/google-fonts.png)

Browse Google Fonts, choose a style or add an entire family. **Find online** can return in-app downloads, links to publishers and name matches. Check the publisher’s license before using or sharing a font.

| Font websites | External catalogs |
| --- | --- |
| [![Featured providers and website search settings](screenshots/websites.png)](screenshots/websites.png) | [![A sample catalog with five families and local matching turned off](screenshots/catalogs.png)](screenshots/catalogs.png) |

Imported website searches and local catalog matching are off by default. Website searches send your query to the selected sites. Catalog matching runs on your PC. [See the JSON formats and examples](CATALOGS.md).

## Install and update

1. Open the [latest stable release](https://github.com/marcomartins20/typetop-app/releases/latest) and download the **setup.exe** file under **Assets**.
2. Run the installer and select a parent folder on a local NTFS drive. The default destination is `C:\Program Files\typetop - Font Manager`.
3. Review the destination and approve the Windows administrator prompt. Setup installs typetop for all users. Each Windows user has a separate library inside the installation folder.

**Already using typetop?** Choose **Settings → Updates → Check for updates → Install and restart** to upgrade without repeating the wizard. Automatic installation is optional. Windows may still ask for administrator approval.

The updater verifies the signed manifest and the installer’s SHA-256 digest. The standalone installer does not have an Authenticode signature. Public updates work without a GitHub account.

| Startup and font activation | App and font update controls |
| --- | --- |
| [![General settings and Adobe apps](screenshots/settings.png)](screenshots/settings.png) | [![Separate checks for font versions and app updates](screenshots/updates.png)](screenshots/updates.png) |

## Your library and privacy

Google sign-in is optional. For backups, choose a folder under **Settings → Cloud sync**. You can use a folder that OneDrive, Dropbox or Google Drive already syncs. Only back up files you have permission to store.

| Action | What changes |
| --- | --- |
| Sign out | Removes the saved session from this PC. Your local library stays available. |
| Reset preferences | Restores defaults and turns off startup with Windows. Your library, account and sync settings stay in place. |
| Delete the local database | Removes local library data, credentials and font registrations for this Windows user. External originals and remote backups remain. |
| Delete everywhere | Review the confirmation carefully. It can include watched originals and connected backups. |
| Uninstall | Keeps the library by default. You can choose to remove local data during uninstall. |

<details>
<summary><strong>Account and reset screens</strong></summary>

| Sign in or continue as a guest | Review local reset options |
| --- | --- |
| [![Optional Google sign-in](screenshots/account.png)](screenshots/account.png) | [![Reset preferences or delete the local database](screenshots/reset.png)](screenshots/reset.png) |

To start over, back up local-only files and close apps using your fonts. Open **Settings → Privacy & terms → Advanced → Review reset**. Select **Delete the entire local database and sign out** only if you want an empty library. Type `RESET` and confirm.

</details>

Read the [Privacy Policy](PRIVACY.md) and [Terms of Use](TERMS.md). When sharing typetop, send the official installer link. Your installation folder can contain personal files.

## Why typetop?

A library in *tip-top shape* makes it easy to find the right font when you reopen a project. The two lowercase t’s pair white and lime on violet. **Just your type.** is a nod to the type you set and the things that suit you.

[Report an issue](https://github.com/marcomartins20/typetop-app/issues) with your typetop version, Windows version and steps to reproduce it. Please leave out private paths, credentials and font files.

*Screenshots show the 0.6.0 interface with a demonstration library and sample data. The example fonts are not bundled with the installer.*
