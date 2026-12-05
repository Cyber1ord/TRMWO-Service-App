// Add a camera, close it, add it again (a fake camera; no native engine).
exports.minutes = 2;
exports.run = async (R, { startApp, wait }) => {
  const app = await startApp({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], permissions: ["camera", "microphone"] });
  const D = (f, a) => app.D(f, a);
  try {
    await wait(2500);
    const add = async () => { await D(() => document.getElementById("addCam").click()); await wait(1200);
      const st = await D(() => [...document.querySelectorAll("#camList label")].map(l => l.textContent + (l.className ? " [" + l.className + "]" : "") + (l.querySelector("input").disabled ? " (disabled)" : "")));
      await D(() => { const c = document.querySelector("#camList input:not(:disabled)"); if (c) c.checked = true; });
      await D(() => document.getElementById("camAddOk").click()); await wait(1500);
      return { st, n: await D(() => document.querySelectorAll("#inputs .tile").length), msg: await D(() => document.getElementById("camMsg").textContent) }; };
    const a = await add(); console.log("first", JSON.stringify(a));
    const closeCam = async () => { await D(() => { const t = [...document.querySelectorAll("#inputs .tile")].find(t => /fake_device/i.test(t.textContent)); const x = t.querySelector(".x"); x.click(); if (x.classList.contains("armed")) x.click(); }); await wait(800); };
    const cams = () => D(() => document.querySelectorAll("#inputs .tile").length);
    await closeCam(); console.log("after close", await cams());
    const b = await add(); console.log("second", JSON.stringify(b));
    await closeCam(); const c = await add(); console.log("third", JSON.stringify(c));
    R.ok("a camera can be added again after closing it", /fake_device/.test(b.st[0]||"") && !/added/.test(b.st[0]||"") && b.n === a.n && c.n === a.n, JSON.stringify([a.n, b.n, c.n, b.st]));
  } finally { await app.close(); }
};
