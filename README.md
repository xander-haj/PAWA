# Freestyle for the web

## Required Terminal Commands

**GitHub Pages requires no local commands.** Use the contents of `web-app-port` as the root of the GitHub
repository. Include the hidden `.github` folder. The workflow must appear at
`.github/workflows/pages.yml` at the top of the repository.

1. In **Settings → Pages → Build and deployment**, choose **GitHub Actions** as the source.
2. Publish the files on `main`. If they are already there, open **Actions → Publish Freestyle → Run workflow**
   and choose `main`.
3. Wait for **build** and **deploy** to succeed. Open the URL in the **github-pages** deployment.
   Use the deployment URL for browser access and installation.

For an optional local preview, use Node.js 24 with npm and Python 3. From the workspace containing the
two app folders, run the following. Skip the first line if you already have the standalone web repository open.

```sh
cd web-app-port
npm ci --ignore-scripts
npm run build
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

## Command Explanations

1. `cd web-app-port` enters the directory containing the web package and workflow.
2. `npm ci --ignore-scripts` installs the pinned Lucide SVG package into `node_modules` without package
   lifecycle scripts. Keep the committed lockfile. No API keys or environment files are needed.
3. `npm run build` runs `build.mjs`. It writes `dist/index.html` and a versioned directory of modules,
   styles, icons and the icon license. It also generates install icons, a manifest and a service worker. Repeat after editing the web source. Relative paths support Pages
   project URLs. The workflow publishes only `dist`.
4. The Python command serves that build on [localhost](http://127.0.0.1:8080/) until you press Control-C.
   Open the link in a recent browser. Reload after rebuilding. Opening the source HTML directly bypasses
   the build and the HTTP origin required for module loading.

## GitHub Pages security

The standalone repository needs the following administrator settings before release.

- Require two-factor authentication for maintainers. Secure individual accounts with a passkey or another
  strong second factor. Limit write and administration access.
- Protect `main` with required reviews and a successful **build** check. Block force pushes and deletion.
  Review dependency, lockfile and workflow changes, including Dependabot pull requests. Enable dependency
  alerts and secret scanning with push protection where available.
- Restrict the **github-pages** environment to `main` and use required reviewers where supported.
  The workflow gives deployment permissions only to the deploy job. Pull requests build without publishing.
  The build uses pinned action commits, checks for common embedded credentials and runs npm audit.
  These checks cannot detect every secret or a compromised maintainer. Keep private material out of source.
- Enable [Enforce HTTPS](https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https).
  Use a dedicated Pages owner or a verified custom subdomain. A different path on a shared hostname
  does not isolate browser storage from scripts on that origin. **Export and verify a backup before
  changing the hostname or project path.** Freestyle uses the path in its database name.
- Standard Pages hosting limits custom response headers. The document uses a meta CSP and declines
  framed startup. Header-only `frame-ancestors`, dedicated worker CSP, Permissions Policy and cross-origin
  isolation require a host or proxy that sets those headers. A page-level check provides weaker protection.
  See [MDN on frame-ancestors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors).

## User Guide

### Install and use offline

Open the HTTPS Pages URL online and choose **Settings → Install Freestyle**. When the browser handles
installation itself, use its Install app menu or Safari’s **Share → Add to Home Screen** or **Add to Dock**.
Installation depends on the browser. Wait for offline setup, close all Freestyle windows and reopen.
The browser and installed version receive the same code. GitHub receives ordinary requests for app
files and updates, including visitor IP addresses. Freestyle processes photos and projects locally.

The service worker checks the release file list against SHA-256 digests before accepting an update.
Integrity checks detect mismatched downloads. The site publishing the worker remains trusted.
Save work and close every window to switch releases. Use **Storage & Backup → Refresh offline files**
online to replace missing or damaged app files. This leaves the library in place. If the app cannot
start, reconnect and reopen the original URL. Never clear site data as a first recovery step.


### Projects and collections

Open **Projects → New Project**. Choose a preset or enter whole numbers from 1 to 4096 pixels per side.
The default naming rule uses **Untitled** for an empty name. **Create** saves the new project and opens its canvas.

Projects and Recently Deleted read up to 20 project records per page. Sorting applies across pages.
The first open after a database upgrade may take longer while Freestyle indexes existing records.

Use **Add Photo → Photos or Files** to choose device images. The browser supplies their order.
The first batch on a blank page leaves the whole image active. Tap any photo to select its layer.
Choose up to 512 images totaling at most 512 MiB. Each file must be smaller than 100 MB. Decoding depends on the browser. Try JPEG, PNG or WebP if a file
is unreadable. Imports are oriented and limited to a 2048-pixel longest edge. The editor limits retained
image assets to 192 MiB. A large batch can exceed that budget even when the files are compressed.

At Home, open **Collections → New Collection**, enter a name, and use **Add Photos**. In the editor, choose
**Add Photo → Collections**. Select pictures in order and tap **Add**. The numbered badges show the order.
Single-image tools take one selection. Each project keeps its own copy.

### Settings

Open the gear on **Projects** or **Collections**. Changes save locally. **Appearance & App Icon** offers
color presets, a wheel, hex input, icon styles, themes, interface size and reduced animation.
With matching on, the in-app mark and browser tab icon use your accent. Monochrome stays gray.
**Editor Workspace** changes the area around the canvas, transparency checks and left-handed controls.
**Customize Toolbar** previews each strip below the Canvas, Photo and Text tabs. Swipe the preview to
see more. Star or move a tool to update it. The editor hides tools that don’t apply to the selection.

Under **New Projects**, choose a starting size, background and naming rule. Save a size as a named preset.
**Text & Typography** controls typing and new captions. Use **Styles → Save current style** in the editor
to reuse lettering. Remembered sizes, text styles and exports take precedence over their defaults.
Use **Color Palettes**, **Imported Fonts** and **Saved Stickers** to manage reusable assets.

**Projects & Collections** controls startup, sorting, tile size, project details and deletion preferences.
**Storage & Backup** estimates temporary cache from the size of currently loaded font files.
Clearing it unloads the fonts and keeps the saved files. The library total excludes this memory.
Back up active projects and their imported fonts. **Restore projects as copies** keeps existing projects.
The backup excludes collections, the sticker library and Recently Deleted. Export settings and palettes separately.
Use **Restore projects as copies** for web project files and **Import All Data** for full archives. **Reset Preferences** clears
custom presets and saved text styles while keeping projects and library assets.

### Storage, backups and passwords

In **Settings → Storage & Backup**, use **show browser vs local data** under the metrics to see what
will survive clearing site data. The IndexedDB row uses decimal MB or GB. The browser may report an
origin-wide estimate. Where no breakdown exists, Freestyle estimates its own saved record sizes before
database and encryption overhead. Offline file totals can use cached response bodies. Usage, remaining
space and quota are estimates and include other storage at this origin. The optional app limit is separate.
Request persistent storage to reduce eviction risk. A browser can refuse. Neither persistence nor
installation prevents manual deletion. Clearing only history or cached files normally leaves IndexedDB
intact. Clearing website data can erase the entire library. A private session may be temporary.

**Export All Data** saves a ZIP including active and deleted projects, collections, stickers, imported
fonts and preferences. Keep a verified copy outside the browser. When prompted, confirm only after the
download finishes. The full-backup date and reminders use that confirmation or a completed direct save.
Some browsers need temporary private storage for the download. A full browser quota can prevent that
method. The editor still offers flattened image download. Restore from Home with **Import All Data**.
The app validates and stages a second copy, then asks before replacement. Allow space for both copies.
A restore keeps the destination library’s encryption setting. Restoring a backup into an unencrypted
library creates unencrypted records. Project-only restores append copies. The archive limit is 256 GiB
expanded with at most one million ZIP entries. Browser memory, individual file limits and quota also apply.

Use **Encrypt backup files** to create a password-protected `.locked` file. Use the corresponding full
or project restore button to open it. Ordinary ZIP and new web project checksums detect accidental
corruption. They provide no protection against deliberate replacement. Earlier web project files may
lack checksums. Image and standalone preference downloads remain unencrypted.

Before using **Encrypt local library**, verify a separate backup, close other Freestyle windows and allow
room for conversion. The password has no recovery service. Keep it separately from backup passwords.
**Lock now** or the editor lock button hides the current window. Inactivity locking defaults to 15 minutes.
Lock each open window. Drafts and decoded content can remain in memory. Active operations can finish
behind the lock. Close windows after saving to end all sessions.

The vault uses Web Crypto, PBKDF2-HMAC-SHA-256 with 600,000 iterations and a random 16-byte salt,
and nonextractable AES-256-GCM keys with random 12-byte IVs. Keys and plaintext passwords are not
saved by Freestyle. Record identifiers, ordering, dates, sizes and storage policy remain visible.
Turning off encryption stages plaintext. Browser cleanup cannot guarantee forensic erasure of previous
copies, temporary files or downloads. Encryption cannot defend an unlocked app against compromised code,
a malicious extension or a compromised device. Use current browsers with Web Locks for restores and
protection changes. Keep an independent backup throughout migration.

### Editing

- Drag a layer to move it. Pinch and twist with two fingers, or drag the circular rotate and resize handles.
  A degree readout follows the actual rotation with alignment on or off. Dotted guides become solid when the layer snaps. The trash handle removes the selected layer.
- With the canvas focused, use the arrow keys to move, **+** and **−** to scale, **R** to rotate,
  and **[** or **]** to change text width. **Enter** edits a selected caption. **Escape** clears selection.
- Scroll the tool strip for more controls. **Layers** lists the front layer first. Select a row, toggle
  visibility or locking, or open **More** for ordering, duplication, merge and deletion. Drag rows with a mouse
  to reorder. **Merge Down** requires two visible, unlocked layers.
- **Text** creates a caption. Use **Edit Text** or double-tap already-selected text to change its words.
  By default the app requests spellcheck with manual capitalization. Drag the right-side handle to wrap words.
  **Font** accepts a single-face TTF or OTF up to 20 MB. **Stroke**, **Shadow**, **Spacing**, **Highlight**,
  **Curve** and **Styles** change the lettering. Browser typefaces and text shaping vary by device.
- **Crop** on a photo uses the original image. Drag the grid, adjust the edges, choose a ratio, or use
  **Rotate** and **Perspective**. **Reset** restores the original crop. **Enlarge** resamples cropped pixels.
- **Cutout** opens erase, restore, freehand, shape, photo mask and color removal tools. **Save Sticker**
  stores the visible layer artwork under **Sticker → Mine**. You can also create stickers from photos.
- **Draw** adds a drawing layer. Select it again to keep painting. **Retouch → Clone** uses the first tap
  as its source. The other retouch tools include cleanup, trails, dispersion and local distortions.
- **Apply** accepts a draft. **Cancel** discards it. In the main toolbar **Apply** or **Finish** returns to
  whole-image editing. Tapping the surrounding desk clears selection. Tap exposed paper to edit **Background**.
- **Tools → Crop** changes the visible window while retaining the layers. Reopen Crop to reset the window.
  **Tools → Resize** changes the output size. **Collage** arranges visible unlocked photo layers.
- Use **Effects**, **Adjust** or **Blur** on a selected photo or the whole picture. **Advanced** in Adjust
  exposes the stack. Select a step to change it, use **Add** to stack another, or **Mask / Erase** to
  limit its coverage. Whole-image effects run after layer blending. Browser filters approximate Apple’s
  Core Image rendering and may produce different pixels.

### Saving and export

Committed changes autosave. **Home** waits for saving before leaving. Tap a project thumbnail to reopen it.
Undo and redo cover up to 50 session edits within the image budget. Hold a project tile or use its trash
button. By default, confirm **Delete Project** and recover the project in **Settings → Recently Deleted**
for up to 30 days. Changes to retention affect future deletions. **Clear Canvas** removes all
layers, including locked ones, after confirmation.

The **Download** arrow saves a flattened picture and leaves the editor open. Choose **PNG** for transparency
or **JPEG** with a backing color and quality setting. Choose resolution and filename, then tap **Download**.
Set defaults, size preview and duplicate numbering under **Settings → Export Preferences**. Patterns accept
`{project}`, `{date}`, `{width}` and `{height}`. Set **Background → Transparent** for clear paper. An empty
white project has Download disabled. Check the browser downloads for the resulting file.

Projects, collections, custom fonts and stickers live in this browser’s IndexedDB. Sharing the site URL
shares the editor only. Other browsers, devices and the iOS app have separate libraries. Clearing site
data, browser eviction or closing a private session can remove local work. If storage fails, download
the picture before leaving. The download does not contain editable layers.

## Verification

Check the hosted URL in a phone browser and a desktop browser. Create a portrait project, import two photos,
add text, crop, undo, and return Home. Reopen and edit the text. Download a transparent PNG and a JPEG and
check dimensions and backing. Confirm that canceling project deletion leaves the project present.
Change the accent and check the icon. Reload and check the theme and toolbar order. Rotate a layer with
alignment on and off. Restore a deleted sample and open a separate project copy from a backup.
Use disposable data to verify migration, a 21-project gallery, stale saves across two tabs, near-quota
warnings, failed save retry, cancellation, a damaged archive, incorrect passwords and both restore modes.
Check locked and unlocked libraries. Reopen offline and verify that refreshing app files preserves data.
Check browser storage estimates and the disclosure after installation. Verify an update waits for open
windows. Test site-data deletion only in a disposable browser profile.

For a build failure, retain the failing Actions step and complete log, or the local working directory,
command, Node and npm versions, exit status and full output. Remove credentials before sharing diagnostics.

## Sources

- [Service worker lifecycle](https://web.dev/articles/service-worker-lifecycle) covers waiting and activation.
- [Browser storage quotas](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)
  explains origin storage, eviction and estimates.
- [OWASP password guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
  and [Web Crypto AES-GCM parameters](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams)
  cover derivation cost and IV requirements.
- [GitHub Pages custom workflows][pages] describes the artifact and deployment steps.
- [Lucide Static](https://v0.lucide.dev/guide/packages/lucide-static) supplies the toolbar SVGs.
  The build copies version 0.468.0 icons unchanged with the [Lucide and Feather license](https://lucide.dev/license).
  The stacked photo mark comes from this project's original Freestyle icon.

[pages]: https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages
