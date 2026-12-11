// Label palettes (Figma "03 · Palettes"): main label is Blaze on Cream, holiday is the Christmas run
const BLAZE = '#ff6a00';
const CREAM = '#fff1d6';
const GOLD = '#ffc21a';
const GREEN = '#0a9b4b';

// Round sticker like the "BATCH DATE" artboard: outlined letters around the rim, date in the middle.
export async function drawSticker(canvas, kind) {
  try { await document.fonts.load('40px "Archivo Black"'); await document.fonts.load('80px "Anton"'); } catch (_) { /* fall back */ }
  const g = canvas.getContext('2d');
  const S = canvas.width, C = S / 2;
  const holiday = kind === 'holiday';
  const fill = holiday ? GREEN : CREAM;
  const ink = holiday ? GOLD : BLAZE;
  g.clearRect(0, 0, S, S);
  g.fillStyle = fill;
  g.beginPath(); g.arc(C, C, C - 4, 0, Math.PI * 2); g.fill();

  const ring = holiday ? 'HOLIDAY RUN ★ HOLIDAY RUN ★ ' : 'BATCH DATE BATCH DATE ';
  g.font = '54px "Archivo Black", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 4; g.strokeStyle = ink; g.fillStyle = fill;
  const chars = [...ring];
  const step = (Math.PI * 2) / chars.length;
  chars.forEach((ch, i) => {
    const a = -Math.PI / 2 + i * step;
    g.save();
    g.translate(C + Math.cos(a) * (C - 52), C + Math.sin(a) * (C - 52));
    g.rotate(a + Math.PI / 2);
    g.strokeText(ch, 0, 0);
    g.restore();
  });

  // hand-scrawled date in the middle
  g.save();
  g.translate(C, C + 6);
  g.rotate(-0.12);
  g.fillStyle = ink;
  g.font = holiday ? '150px "Anton", sans-serif' : '128px "Anton", sans-serif';
  g.fillText(holiday ? "’26" : '12/14', 0, 0);
  g.restore();
}
