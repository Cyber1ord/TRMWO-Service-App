// Faults found by pressing every control in the app (each of these failed before it was fixed):
//  - the app's own files (sounds, photos, the stinger, the settings backup) were listed as Bible versions, with a Delete button
//  - a camera with brackets in its name could not be used behind the Bible
//  - the old Offering button threw an error when no account was added
exports.minutes = 2;
exports.run = async (R, { startApp, fakeCameras, wait }) => {
  const app = await startApp(), D = (fn, a) => app.D(fn, a);
  try {
    await D(async () => { const db = await new Promise((r, j) => { const q = indexedDB.open("servicemix", 1); q.onupgradeneeded = () => q.result.createObjectStore("bibles"); q.onsuccess = () => r(q.result); q.onerror = j; });
      const put = (k, v) => new Promise(r => { const t = db.transaction("bibles", "readwrite"); t.objectStore("bibles").put(v, k); t.oncomplete = () => r(); });
      for (const [k, v] of [["stinger", { name: "s" }], ["snd:0", "x"], ["nm:abc", "data:"], ["bk:latest", "{}"], ["bgfile:verse", {}], ["myver", JSON.stringify(Array.from({ length: 66 }, () => [["In the beginning"]]))]]) await put(k, v); db.close(); });
    await app.page.reload(); await wait(8000);
    const v = await D(() => [...document.querySelectorAll('#verSel optgroup[label="Offline"] option')].map(o => o.value));
    R.ok("the Bible list holds only Bible versions (an imported one too), not sounds, photos, the stinger or the backup", v.includes("myver") && !v.some(x => /:|stinger/.test(x)), v.join(", "));
    await fakeCameras(app, [["Camera (2) <b>", 200]]); await wait(1200);
    const c = await D(() => { const s = document.getElementById("bbCam"); s.dispatchEvent(new Event("focus")); const o = [...s.options].pop(); s.value = o.value; s.dispatchEvent(new Event("change")); return { text: o.textContent, saved: JSON.parse(localStorage.getItem("smx:bbCam")) }; });
    R.ok("a camera with brackets in its name is listed and chosen by its real name", c.text === "Camera (2) <b>" && c.saved === "Camera (2) <b>", JSON.stringify(c));
    await D(() => { document.getElementById("btnOF").click(); document.getElementById("btnSO").click(); }); await wait(300);
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
