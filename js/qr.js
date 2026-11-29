// QR الحضور: كود لكل طالب، وماسح بالكاميرا (jsQR من CDN، بيشتغل على آيفون وأندرويد والكمبيوتر)
const libs = {};
function loadScript(src) {
  if (!libs[src]) libs[src] = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src; s.async = true; s.onload = res; s.onerror = () => { delete libs[src]; rej(new Error("load")); };
    document.head.appendChild(s);
  });
  return libs[src];
}
const QR_GEN = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js";
const QR_READ = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js";

// محتوى الكود: رقم الطالب الداخلي (مش الكود الظاهر) عشان محدش يعمل QR لزميله من الكود بتاعه
export const qrPayload = (tenantId, studentId) => `AKD1:${tenantId}:${studentId}`;
export function parsePayload(text, tenantId) {
  const m = /^AKD1:([^:]+):([^:]+)$/.exec((text || "").trim());
  if (!m) return { error: "bad" };
  if (m[1] !== tenantId) return { error: "tenant" };
  return { studentId: m[2] };
}

export async function qrSvg(text, cell = 6) {
  await loadScript(QR_GEN);
  const q = window.qrcode(0, "M");
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: cell, margin: 2, scalable: true });
}

// الماسح: بيرجع دالة stop. onCode بتتنادي مرة لكل كود (ومش بتتكرر لنفس الكود خلال 3 ثواني)
export async function startScanner(box, onCode) {
  await loadScript(QR_READ);
  box.innerHTML = `<div class="scan-frame"><video playsinline muted></video><div class="scan-target"></div></div>`;
  const video = box.querySelector("video");
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
  } catch (e) { box.innerHTML = ""; throw e; }
  video.srcObject = stream;
  await video.play().catch(() => {});
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let running = true, last = "", lastAt = 0;
  const tick = () => {
    if (!running) return;
    if (video.readyState >= 2 && video.videoWidth) {
      const w = Math.min(640, video.videoWidth), h = Math.round(video.videoHeight * (w / video.videoWidth));
      canvas.width = w; canvas.height = h;
      ctx.drawImage(video, 0, 0, w, h);
      const code = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
      const now = Date.now();
      if (code && code.data && (code.data !== last || now - lastAt > 3000)) {
        last = code.data; lastAt = now;
        try { navigator.vibrate?.(80); } catch (e) { /* مش مهم */ }
        onCode(code.data);
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return () => { running = false; stream.getTracks().forEach((tr) => tr.stop()); box.innerHTML = ""; };
}
