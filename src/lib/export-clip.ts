// Browser-only: render a vertical 9:16 clip with burned-in captions using canvas + MediaRecorder.
import { captionAt, type TimedWord } from "./clips";

export type ExportOptions = {
  src: string;
  start: number;
  end: number;
  cropX: number; // 0..100 horizontal focus
  words: TimedWord[];
  captions: boolean;
  onProgress?: (p: number) => void;
  signal?: AbortSignal;
};

const W = 1080;
const H = 1920;

function pickMime() {
  const options = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  return options.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ?? "";
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

export async function exportClip(opts: ExportOptions): Promise<{ blob: Blob; ext: string }> {
  const mime = pickMime();
  if (!mime) throw new Error("Seu navegador não suporta exportar vídeo. Tente no Chrome.");

  const video = document.createElement("video");
  video.src = opts.src;
  video.crossOrigin = "anonymous";
  video.playsInline = true;
  video.preload = "auto";
  await new Promise<void>((res, rej) => {
    video.onloadedmetadata = () => res();
    video.onerror = () => rej(new Error("Não consegui abrir o vídeo."));
  });
  video.currentTime = opts.start;
  await new Promise<void>((res) => (video.onseeked = () => res()));

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  const audioCtx = new AudioContext();
  const source = audioCtx.createMediaElementSource(video);
  const dest = audioCtx.createMediaStreamDestination();
  source.connect(dest);

  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
  const parts: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && parts.push(e.data);

  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const scale = Math.max(W / vw, H / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  const dx = -(dw - W) * (opts.cropX / 100);
  const dy = -(dh - H) / 2;

  const draw = () => {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(video, dx, dy, dw, dh);
    if (opts.captions) {
      const text = captionAt(opts.words, video.currentTime).toUpperCase();
      if (text) {
        ctx.font = "800 92px 'Bricolage Grotesque', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";
        const lines = wrap(ctx, text, W - 160);
        const lh = 104;
        const y0 = H * 0.7 - ((lines.length - 1) * lh) / 2;
        lines.forEach((l, i) => {
          ctx.lineWidth = 16;
          ctx.strokeStyle = "rgba(0,0,0,0.9)";
          ctx.strokeText(l, W / 2, y0 + i * lh);
          ctx.fillStyle = i === 0 ? "#d7f75b" : "#ffffff";
          ctx.fillText(l, W / 2, y0 + i * lh);
        });
      }
    }
  };

  return new Promise((resolve, reject) => {
    let raf = 0;
    const finish = () => {
      cancelAnimationFrame(raf);
      video.pause();
      if (recorder.state !== "inactive") recorder.stop();
    };
    recorder.onstop = () => {
      void audioCtx.close();
      stream.getTracks().forEach((t) => t.stop());
      if (opts.signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
      resolve({ blob: new Blob(parts, { type: mime.split(";")[0] ?? mime }), ext: mime.includes("mp4") ? "mp4" : "webm" });
    };
    opts.signal?.addEventListener("abort", finish);

    const loop = () => {
      draw();
      const t = video.currentTime;
      opts.onProgress?.(Math.min(1, (t - opts.start) / (opts.end - opts.start)));
      if (t >= opts.end || video.ended) return finish();
      raf = requestAnimationFrame(loop);
    };
    draw();
    recorder.start(250);
    video
      .play()
      .then(() => {
        raf = requestAnimationFrame(loop);
      })
      .catch((e) => {
        finish();
        reject(e);
      });
  });
}
