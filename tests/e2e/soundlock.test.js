// Sound lock on a sound INPUT: a tone from a device that runs at 44.1 kHz (its own clock) goes through the lock into the mixer's 48 kHz.
// What comes out must be a clean 1000 Hz tone (no click), also while the page is deliberately frozen in bursts; it stops cleanly when the
// device is stopped, and it falls back to the usual way when switched off.
exports.minutes = 4;
exports.run = async (R, { startApp, wait }) => {
  const app = await startApp();
  try {
    const D = (fn, a) => app.D(fn, a);
    await D(() => { localStorage.setItem("smx:sndLock", "true"); }); await D(() => window.TRMWO_DEBUG.ensureAudio()); await wait(800);
    // a made-up device: a 44.1 kHz context playing 1 kHz into a stream
    await D(() => { const c2 = new AudioContext({ sampleRate: 44100 }), o = c2.createOscillator(), g = c2.createGain(), d = c2.createMediaStreamDestination();
      o.frequency.value = 1000; g.gain.value = .5; o.connect(g); g.connect(d); o.start(); window.__dev = { c2, s: d.stream }; c2.resume && c2.resume(); });
    const cap = (useLock, secs, freeze) => D(async ([useLock, secs, freeze]) => {
      const ctx = window.TRMWO_DEBUG.audio.ctx; await ctx.resume();
      const code = `class C extends AudioWorkletProcessor{constructor(){super();this.a=[];this.n=0;this.max=sampleRate*${secs}}process(i){const x=i[0][0];if(x){this.a.push(Float32Array.from(x));this.n+=x.length;if(this.n>=this.max){const o=new Float32Array(this.n);let p=0;for(const b of this.a){o.set(b,p);p+=b.length}this.port.postMessage(o,[o.buffer]);this.a=[];this.n=-1e12}}return true}}registerProcessor("cap${useLock ? 1 : 0}",C)`;
      const u = URL.createObjectURL(new Blob([code], { type: "text/javascript" })); await ctx.audioWorklet.addModule(u);
      const src = useLock ? await window.TRMWO_DEBUG.soundIn(window.__dev.s, "Test device") : ctx.createMediaStreamSource(window.__dev.s);
      const node = new AudioWorkletNode(ctx, "cap" + (useLock ? 1 : 0), { numberOfOutputs: 0 }); src.connect(node);
      const got = new Promise(r => node.port.onmessage = e => r(e.data));
      if (freeze) { const end = performance.now() + secs * 1000; (function spin() { const t = performance.now() + 120; while (performance.now() < t); if (performance.now() < end) setTimeout(spin, 160); })(); }
      const data = await got; src.disconnect(); node.disconnect();
      const o = Array.from(data), w = 2 * Math.PI * 1000 / ctx.sampleRate, c = 2 * Math.cos(w), from = Math.floor(o.length * .4);
      let worst = 0, zs = []; for (let i = from + 2; i < o.length; i++) { const e = Math.abs(o[i] - (c * o[i - 1] - o[i - 2])); if (e > worst) worst = e;
        if (o[i - 1] < 0 && o[i] >= 0) zs.push(i - 1 + (-o[i - 1]) / (o[i] - o[i - 1])); }
      const ws = []; for (let k = 0; k + 100 < zs.length; k += 100) ws.push(100 / ((zs[k + 100] - zs[k]) / ctx.sampleRate)); ws.sort((a, b) => a - b); const hz = ws[Math.floor(ws.length / 2)];   // the middle value: one click can't spoil it
      let clicks = 0; for (let i = from + 2; i < o.length; i++) { if (Math.abs(o[i] - (c * o[i - 1] - o[i - 2])) > .02) clicks++; }
      return { hz, worst, clicks, rate: ctx.sampleRate, info: window.TRMWO_DEBUG.M_soundlock.list() };
    }, [useLock, secs, freeze]);
    const lk = await cap(true, 30, false);
    R.note("(the first minute the lock is still finding the device's speed, so the pitch may be off by up to 0.15 %, about 2.6 cents)");
    R.note("(the made-up device and the mixer run on two real clocks that differ by a few hundred ppm here, so the pitch is allowed to follow it by up to 0.25 %)");
    R.ok("through the lock: a clean 1000 Hz tone from a 44.1 kHz device (at most one click in 30 s)", Math.abs(lk.hz - 1000) < 2.5 && lk.clicks <= 1, `${lk.hz.toFixed(2)} Hz, ${lk.clicks} clicks`);
    R.ok("the lock is really in use (a lock is listed and is running)", lk.info.length >= 1 && lk.info[0].state === "run" && !lk.info[0].failed, JSON.stringify(lk.info));
    const lf = await cap(true, 20, true);
    R.ok("page frozen 120 ms every 280 ms: the tone is still clean through the lock (at most two clicks in 20 s)", Math.abs(lf.hz - 1000) < 3 && lf.clicks <= 2, `${lf.hz.toFixed(2)} Hz, ${lf.clicks} clicks`);
    
    // the safety net: when the lock gives up, the input switches to the usual way behind the same node, and nothing else has to change
    const fb = await D(async () => { const c2 = new AudioContext({ sampleRate: 44100 }), o = c2.createOscillator(), d = c2.createMediaStreamDestination(); o.connect(d); o.start();
      const ctx = window.TRMWO_DEBUG.audio.ctx; const out = await window.TRMWO_DEBUG.soundIn(d.stream, "Fallback test");
      const before = out._src && out._src.constructor.name, locked = window.TRMWO_DEBUG.M_soundlock.list().length;
      const sink = ctx.createGain(); out.connect(sink); const sw = window.TRMWO_DEBUG.soundFail(out);
      const after = out._src && out._src.constructor.name, left = window.TRMWO_DEBUG.M_soundlock.list().length;
      out.disconnect(); d.stream.getTracks().forEach(t => t.stop());
      return { before, after, sw, locked, left }; });
    R.ok("the input is on the lock first, then on the usual way behind the same node", fb.before === "AudioWorkletNode" && fb.sw && fb.after === "MediaStreamAudioSourceNode" && fb.left === fb.locked - 1, JSON.stringify(fb));
    // stopping the device ends the lock and frees the copy of the track
    await D(() => { window.__dev.s.getTracks().forEach(t => t.stop()); }); await wait(2500);
    R.ok("device stopped: the lock lets go of it", (await D(() => window.TRMWO_DEBUG.M_soundlock.list().length)) === 0);
    // switched off: the usual way
    await D(() => { localStorage.setItem("smx:sndLock", "false"); });
    const off = await D(async () => { const c2 = new AudioContext({ sampleRate: 44100 }), o = c2.createOscillator(), d = c2.createMediaStreamDestination(); o.connect(d); o.start();
      const n = await window.TRMWO_DEBUG.M_soundlock.make(window.TRMWO_DEBUG.audio.ctx, d.stream, "x"); d.stream.getTracks().forEach(t => t.stop()); return window.TRMWO_DEBUG.M_soundlock.enabled() ? "on" : (n === null ? "null" : "node"); });
    R.ok("switched off in the settings store: the lock steps aside (the usual way is used)", off === "null", off);
    R.ok("it is off unless switched on", await D(() => { localStorage.removeItem("smx:sndLock"); return !window.TRMWO_DEBUG.M_soundlock.enabled(); }));
    R.ok("no script errors", app.errors.length === 0, app.errors.join(" | "));
  } finally { await app.close(); }
};
