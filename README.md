# Freestyle for the web

## Required Terminal Commands

**GitHub Pages requires no local commands.** Use the contents of `web-app-port` as the root of the GitHub
repository. Include the hidden `.github` folder. The workflow must appear at
`.github/workflows/pages.yml` at the top of the repository.

1. In **Settings → Pages → Build and deployment**, choose **GitHub Actions** as the source.
2. Publish the files on `main`. If they are already there, open **Actions → Publish Freestyle → Run workflow**
   and choose `main`.
3. Wait for **build** and **deploy** to succeed. Open the URL in the **github-pages** deployment.
   Share that URL with your friend.

For an optional local preview, use Node.js 24 with npm and Python 3. From the workspace containing the
two app folders, run the following. Skip the first line if you already have the standalone web repository open.

```sh
cd web-app-port
npm install --ignore-scripts
npm run build
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

## Command Explanations

1. `cd web-app-port` enters the directory containing the web package and workflow.
2. `npm install --ignore-scripts` installs the pinned Lucide SVG package into `node_modules` without package
   lifecycle scripts. npm may create a local lockfile. No API keys or environment files are needed.
3. `npm run build` runs `build.mjs`. It writes `dist/index.html` and a versioned directory of modules,
   styles, icons and the icon license. Repeat after editing the web source. Relative paths support Pages
   project URLs. The workflow publishes only `dist`.
4. The Python command serves that build on [localhost](http://127.0.0.1:8080/) until you press Control-C.
   Open the link in a recent browser. Reload after rebuilding. Opening the source HTML directly bypasses
   the build and the HTTP origin required for module loading.

## User Guide

### Projects and collections

Open **Projects → New Project**. Choose a preset or enter whole numbers from 1 to 4096 pixels per side.
An empty name becomes **Untitled**. **Create** saves the new project and opens its canvas.

Use **Add Photo → Photos or Files** to choose device images. The browser supplies their order.
The first batch on a blank page leaves the whole image active. Tap any photo to select its layer.
Each file must be smaller than 100 MB. Decoding depends on the browser. Try JPEG, PNG or WebP if a file
is unreadable. Imports are oriented and limited to a 2048-pixel longest edge. The editor limits retained
image assets to 192 MiB. A large batch can exceed that budget even when the files are compressed.

At Home, open **Collections → New Collection**, enter a name, and use **Add Photos**. In the editor, choose
**Add Photo → Collections**. Select pictures in order and tap **Add**. The numbered badges show the order.
Single-image tools take one selection. Each project keeps its own copy.

### Editing

- Drag a layer to move it. Pinch and twist with two fingers, or drag the circular rotate and resize handles.
  Dotted guides become solid when the layer snaps. The trash handle removes the selected layer.
- With the canvas focused, use the arrow keys to move, **+** and **−** to scale, **R** to rotate,
  and **[** or **]** to change text width. **Enter** edits a selected caption. **Escape** clears selection.
- Scroll the tool strip for more controls. **Layers** lists the front layer first. Select a row, toggle
  visibility or locking, or open **More** for ordering, duplication, merge and deletion. Drag rows with a mouse
  to reorder. **Merge Down** requires two visible, unlocked layers.
- **Text** creates a caption. Use **Edit Text** or double-tap already-selected text to change its words.
  The keyboard requests spellcheck with manual capitalization. Drag the right-side handle to wrap words.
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
button and confirm **Delete Project** to remove that project permanently. **Clear Canvas** removes all
layers, including locked ones, after confirmation.

The **Download** arrow saves a flattened picture and leaves the editor open. Choose **PNG** for transparency
or **JPEG** for a white backing. Set **Background → Transparent** first if you want clear paper. An empty
white project has Download disabled. Check the browser downloads for the resulting file.

Projects, collections, custom fonts and stickers live in this browser’s IndexedDB. Sharing the site URL
shares the editor only. Other browsers, devices and the iOS app have separate libraries. Clearing site
data, browser eviction or closing a private session can remove local work. If storage fails, download
the picture before leaving. The download does not contain editable layers.

## Verification

Check the hosted URL in a phone browser and a desktop browser. Create a portrait project, import two photos,
add text, crop, undo, and return Home. Reopen and edit the text. Download a transparent PNG and a JPEG and
check dimensions and backing. Confirm that canceling project deletion leaves the project present.
For a build failure, retain the failing Actions step and complete log, or the local working directory,
command, Node and npm versions, exit status and full output. Remove credentials before sharing diagnostics.

## Sources

- [GitHub Pages custom workflows][pages] describes the artifact and deployment steps.
- [Lucide Static](https://v0.lucide.dev/guide/packages/lucide-static) supplies the toolbar SVGs.
  The build copies version 0.468.0 icons unchanged with the [Lucide and Feather license](https://lucide.dev/license).
  The stacked photo mark comes from this project's original Freestyle icon.

[pages]: https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages
