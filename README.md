# 💥 Comic Book Maker

A simple, kid-friendly comic book maker that runs in a web browser. Big buttons, bright
colors, and no reading-heavy menus, so a young author can make comics on a tablet or computer.

## What it can do

- **📚 Many comics.** Each comic is saved automatically in the browser and shows up on the home screen.
- **🔲 Panel layouts.** Pick from 13 page layouts (cover, 2/3/4/5/6 boxes, "Action!", blank, and more).
- **📷 Take photos.** Uses the live camera, with a flip button and a 3-2-1 selfie timer. If the browser
  can't open the camera, it falls back to the device's camera app.
- **🖼️ Add pictures.** Use any picture from the device. Drag it to move it inside its box, and
  zoom it with Bigger/Smaller (or the mouse wheel).
- **✏️ Draw.** Pen in 16 colors and 3 sizes, an eraser, and 🪣 Paint to fill a whole box with color.
  Strokes stay inside the box you start drawing in.
- **💬 Bubbles.** Talk, think, shout and story boxes. Drag the orange dot to point the tail at a
  character, and drag the blue dot to resize. Text shrinks to fit automatically.
- **🎤 Say it.** In browsers that support speech recognition (Chrome, Edge, Safari), kids can
  speak their words instead of typing.
- **💥 Sound effects** (POW! BOOM! ZAP! or your own) and **😀 stickers**.
- **Pages.** Add, reorder and delete pages. ↩️ Undo / ↪️ Redo for everything.
- **📖 Read mode** shows the comic full screen to read it page by page.
- **💾 Save.** Download a page as a picture, 🖨️ print the whole comic (each page on its own
  sheet), or make a backup file that can be opened on another device.

## How to run it

There is nothing to install or build. It is plain HTML, CSS and JavaScript.

- **Quickest:** open `index.html` in Chrome, Edge, Firefox or Safari.
- **On a tablet (recommended):** host it somewhere with `https://` (for example GitHub Pages:
  repo **Settings → Pages → Deploy from branch**). Then open it on the tablet and use
  **Add to Home Screen**, and it works like an app, even offline.
- **Local web server:** `python3 -m http.server 8000`, then visit <http://localhost:8000>.

> The live camera only works on `https://`, `localhost`, or a local file. The browser asks for
> permission the first time.

## Where comics are stored

Comics are saved in the browser's own storage (IndexedDB) on that device. They are not uploaded
anywhere. Clearing the browser's site data deletes them, so use **💾 Save → Make a backup file**
for comics you want to keep forever.

## Project layout

| File | What it does |
| --- | --- |
| `index.html` | All screens and pop-ups |
| `css/style.css` | Look and feel, plus print styles |
| `js/layouts.js` | Page size and panel layouts |
| `js/render.js` | Draws pages: panels, photos, drawings, bubbles, sound effects, stickers |
| `js/camera.js` | Camera pop-up and picture resizing |
| `js/storage.js` | Saving comics in IndexedDB |
| `js/app.js` | Editor: tools, dragging, undo, pages, library, export |
| `sw.js`, `manifest.webmanifest` | Lets it install as an app and work offline |
| `fonts/` | Comic Neue and Bangers (SIL Open Font License, see the `OFL-*.txt` files) |
