// Every sound the page mixes is also offered to the engine's master clock (the side bus), except a live sound input that is the engine's own mixer device
// (it would be heard twice). Checked on the page's wiring only; the native engine itself is covered by engine.test.js.
exports.minutes = 2;
exports.run = async (R, { startApp, wait }) => {
  const app = await startApp({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], permissions: ["microphone", "camera"] });
  const D = (f, a) => app.D(f, a);
  try {
    await wait(2500);
    const r = await D(async () => {
      const T = window.TRMWO_DEBUG; T.ensureAudio();
      const a = await T.addAudioInput("", "Fake Mixer USB"), b = await T.addAudioInput("", "Other Sound Card");
      const out = { file: !!a.pcg, startAudioin: a.pcg.gain.value, other: b.pcg.gain.value };
      // the engine's mixer device is "Fake Mixer USB": that input is held off, the other one is let through
      const sel = document.getElementById("streamMixer"); sel.append(new Option("Fake Mixer USB", "Fake Mixer USB")); sel.value = "Fake Mixer USB";
      a.devLabel = "Fake Mixer USB (1234:5678)"; b.devLabel = "Other Sound Card (aaaa:bbbb)";
      window.TRMWO_ENG.pcGates(); out.sameAfter = a.pcg.gain.value; out.otherAfter = b.pcg.gain.value;
      sel.value = ""; window.TRMWO_ENG.pcGates(); out.freedAfter = a.pcg.gain.value;
      return out;
    });
    R.ok("a live sound input gets a gate onto the side bus", r.file && r.startAudioin === 0, JSON.stringify(r));
    R.ok("the engine's own mixer device is kept off it", r.sameAfter === 0, JSON.stringify(r));
    R.ok("another sound card is let through", r.otherAfter === 1, JSON.stringify(r));
    R.ok("…and the device is let through again when it is no longer the engine's mixer", r.freedAfter === 1, JSON.stringify(r));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
