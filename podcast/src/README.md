# Podcast recorder: source notes

`studio.js` is the studio layout (transport, camera multiview, tracks with the live timeline, knobs, editor, right-hand tabs).
It needs the app's private names, so it is placed **inside** the main script of `../app/index.html`, between the markers
`/* ==== studio layout (studio.js) ==== */` and `/* ==== end of studio layout ==== */`.

After editing `studio.js`, run:

    python3 sync_studio.py ../app

(`sync_studio.py` copies `studio.js` from the folder it is given; copy `studio.js` next to `index.html` first, or edit the path.)
