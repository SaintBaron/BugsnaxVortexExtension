# Bugsnax Support for Vortex

![Bugsnax](gameart.png)

Install and manage **Bugsnax** mods with [Vortex](https://www.nexusmods.com/about/vortex/). The extension detects your game installation and puts ZIP mods where Bugsnax expects them: **in the game folder, next to `Bugsnax.exe`**.

## What it does

- Finds Bugsnax installations from Steam, Epic Games Store and Xbox/Microsoft Store.
- Installs mod ZIPs straight into the Bugsnax folder — no `Mods` subfolder needed.
- Handles downloads that contain one or more ZIP mods.
- Packs loose mod files into a ZIP when needed.
- Checks for duplicate filenames and unsafe file paths.

## Installation

1. Download the extension ZIP from the [Releases](../../releases) page. **Don't use GitHub's “Source code (zip)” download.**
2. Open **Vortex → Extensions** and install the downloaded ZIP.
3. Restart Vortex.
4. Find **Bugsnax** in Vortex. If it isn't detected automatically, point Vortex to the folder containing `Bugsnax.exe`.

## Installing mods

Download and install a Bugsnax mod through Vortex, then deploy it as usual.

ZIP mods should end up in your game folder like this:

```text
Bugsnax/
├── Bugsnax.exe
├── MyMod.zip
├── AnotherMod.zip
└── ...
```

If a download already contains mod ZIPs, the extension leaves those ZIPs intact. If the download contains unpacked mod files, it attempts to bundle them into a ZIP instead.

**Check the mod author's instructions.** Some mods need a particular folder structure inside the ZIP, and mods that replace game files directly may need to be installed manually.

## Having trouble?

**Vortex says “Failed to download”**  
Download the extension ZIP manually from Releases and install it through the Extensions page. This error can come from Vortex or Nexus Mods before the extension starts.

**Bugsnax isn't found**  
Make sure the selected game folder contains `Bugsnax.exe`. Xbox/Microsoft Store installs may need their location selected manually.

**The mod installs but doesn't work**  
Check that the mod ZIP is beside `Bugsnax.exe`, not in a `Mods` folder. If it's in the right place, check the paths *inside* the ZIP and the mod's installation instructions.

**Vortex rejects a mod**  
Some downloads contain unsupported files or conflicting filenames. Try the installation method recommended by the mod author.
