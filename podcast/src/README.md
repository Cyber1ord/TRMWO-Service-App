# Podcast recorder: source notes

`studio.js` (the studio layout) and `virality.js` (virality engine v2) are (transport, camera multiview, tracks with the live timeline, knobs, editor, right-hand tabs).
They need the app's private names, so they are placed **inside** the main script of `../app/index.html`, between the markers
`/* ==== studio layout (studio.js) ==== */` and `/* ==== end of studio layout ==== */`.

After editing either file, run:

    python3 sync_studio.py ../app

(`sync_studio.py` copies both files from the folder it is given; put them next to `index.html` first, or edit the path.)
