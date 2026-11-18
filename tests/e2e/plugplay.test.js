// Plug and play: a new camera / capture card / sound device plugged in is offered ("Add it?") or added by itself; a capture card's
// sound comes with it; a device already in use reconnects into its own input instead of being offered; sound inputs reconnect.
// The USB ports are pretend: the browser has two fake cameras and fake sound devices, and some are hidden until "plugged in".
exports.minutes = 4;
exports.run = async (R, { startApp, wait }) => {
  const app = await startApp({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream=device-count=2"], permissions: ["camera", "microphone"],
    init: () => { window.__hide = new Set(); const md = navigator.mediaDevices, orig = md.enumerateDevices.bind(md);
      // fake_device_1 and Fake Audio Input 2 are one capture card (same group), like an HDMI capture card with its sound
      md.enumerateDevices = async () => (await orig()).filter(d => !window.__hide.has(d.label)).map(d => (d.label === "fake_device_1" || d.label === "Fake Audio Input 2") ? { kind: d.kind, label: d.label, deviceId: d.deviceId, groupId: "capturecard1", toJSON() { return this; } } : d); } });
  const p = app.page;
  try {
    await app.D(async () => { const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }); s.getTracks().forEach(t => t.stop()); });
    const plug = (labels, on) => app.D(([l, on]) => { for (const x of l) on ? window.__hide.delete(x) : window.__hide.add(x); navigator.mediaDevices.dispatchEvent(new Event("devicechange")); }, [labels, on]);
    const card = () => app.D(() => { const c = document.getElementById("ppCard"); return c && !c.hidden ? c.innerText : ""; });
    const ins = () => app.D(() => window.TRMWO_DEBUG.inputs.filter(i => i.type === "camera" || i.type === "audioin").map(i => i.type + ":" + i.name));
    // start with the capture card and a USB microphone "unplugged"
    await plug(["fake_device_1", "Fake Audio Input 2", "Fake Audio Input 1"], false); await wait(2500);
    await app.D(() => window.TRMWO_PLUG.changed()); await wait(500);
    // the capture card: one card, with its sound
    await plug(["fake_device_1", "Fake Audio Input 2"], true); await wait(2500);
    const c1 = await card();
    R.ok("capture card plugged in: “New camera plugged in” card", /New camera plugged in/.test(c1) && /fake_device_1/.test(c1), c1);
    R.ok("its sound is offered with it (one card, not two)", /With its sound/.test(c1));
    await p.click("#ppAdd"); await wait(3000);
    const i1 = await ins();
    R.ok("Add it: the camera is added", i1.includes("camera:fake_device_1"), i1.join(", "));
    R.ok("its sound is turned on", await app.D(() => { const i = window.TRMWO_DEBUG.inputs.find(x => x.type === "camera"); return !!(i && i.aStream); }));
    R.ok("nothing was put on Program", await app.D(() => { const i = window.TRMWO_DEBUG.inputs.find(x => x.type === "camera"); return window.TRMWO_DEBUG.programId !== i.id; }));
    R.ok("no second card for the capture card's sound", !(await card()));
    // a USB sound device
    await plug(["Fake Audio Input 1"], true); await wait(2500);
    const c2 = await card();
    R.ok("sound device plugged in: “New sound device” card", /New sound device/.test(c2) && /Fake Audio Input 1/.test(c2), c2);
    await p.click("#ppAdd"); await wait(2500);
    R.ok("Add it: added as a sound input", (await ins()).includes("audioin:Fake Audio Input 1"), (await ins()).join(", "));
    // a sound input that drops out comes back by itself
    await app.D(() => { const i = window.TRMWO_DEBUG.inputs.find(x => x.type === "audioin"); i.astream.getTracks().forEach(t => t.stop()); }); await wait(4500);
    R.ok("a sound input that dropped out comes back by itself", await app.D(() => window.TRMWO_DEBUG.inputs.find(x => x.type === "audioin").astream.getAudioTracks()[0].readyState === "live"));
    // the capture card unplugged and plugged back: no card (it reconnects into its own input)
    await plug(["fake_device_1"], false); await wait(2000); await plug(["fake_device_1"], true); await wait(2500);
    R.ok("a device already in use is not offered again when replugged", !(await card()));
    // Not now / Always add
    await plug(["fake_device_0"], false); await wait(2000); await plug(["fake_device_0"], true); await wait(2500);
    R.ok("another new camera: card", /fake_device_0/.test(await card()));
    await p.click("#ppNo"); await wait(500); R.ok("Not now: the card goes, nothing added", !(await card()) && !(await ins()).includes("camera:fake_device_0"));
    await plug(["fake_device_0"], false); await wait(2000); await plug(["fake_device_0"], true); await wait(2500); await p.click("#ppAlways"); await wait(3000);
    R.ok("Always add new cameras: added", (await ins()).includes("camera:fake_device_0"), (await ins()).join(", "));
    R.ok("and remembered", await app.D(() => window.TRMWO_PLUG.C.autoCam === true));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
