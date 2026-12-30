import PDFDocument from 'pdfkit';
import sharp from 'sharp';

/** Draws simple sheets and documents for the demo company, so previews show something that belongs to the project. */
export interface Sheet { project: string; number: string; title: string; revision: string; scale: string; kind: 'elevation' | 'plan' | 'foundation' | 'viaduct' | 'portal' | 'services'; blue?: boolean; a?: number; b?: number }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const line = (x1: number, y1: number, x2: number, y2: number, w = 2, extra = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${w}" ${extra}/>`;
const rect = (x: number, y: number, w: number, h: number, s = 2, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" stroke-width="${s}" fill="none" ${extra}/>`;
const label = (x: number, y: number, t: string, size = 16, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" stroke="none" class="t" ${extra}>${esc(t)}</text>`;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const grid = (xs: number[], y1: number, y2: number, first = 1) => xs.map((x, i) => line(x, y1, x, y2, 1, 'stroke-dasharray="18 6 4 6" opacity=".5"') + `<circle cx="${x}" cy="${y1 - 20}" r="18" fill="none" stroke-width="1.5"/>` + label(x, y1 - 14, String(i + first), 16, 'text-anchor="middle"')).join('');
const dimension = (x1: number, x2: number, y: number, t: string) => line(x1, y, x2, y, 1) + line(x1, y - 8, x1, y + 8, 1.5) + line(x2, y - 8, x2, y + 8, 1.5) + label((x1 + x2) / 2, y - 8, t, 15, 'text-anchor="middle"');

function elevation(floors: number, bays: number): string {
  const [x0, base, w] = [330, 850, 860]; const h = Math.min(95, 640 / floors); const bw = w / bays;
  let s = line(140, base, 1390, base, 4) + grid(range(bays + 1).map((i) => x0 + i * bw), base - floors * h - 45, base);
  for (const f of range(floors)) {
    const y = base - (f + 1) * h; s += rect(x0, y, w, h, 1.5);
    if (f && f % 2 === 0) s += line(x0 + w, y + h, x0 + w + 60, y + h, 1) + label(x0 + w + 66, y + h + 5, `+${((f * 3.15)).toFixed(2)}`, 13);
    for (const b of range(bays)) s += b % 2 ? rect(x0 + b * bw + bw * .12, y + h * .2, bw * .76, h * .6, 1.2) : rect(x0 + b * bw + bw * .2, y + h * .24, bw * .26, h * .5, 1) + rect(x0 + b * bw + bw * .54, y + h * .24, bw * .26, h * .5, 1);
  }
  return s + rect(x0 + w * .4, base - floors * h - 34, w * .2, 34, 2) + dimension(x0, x0 + w, base + 44, `${(bays * 4200).toLocaleString('en-IN')} mm`);
}
function plan(): string {
  const wall = (x: number, y: number, w: number, h: number) => rect(x, y, w, h, 7);
  const door = (x: number, y: number, r: number) => `<path d="M${x} ${y} v${-r} a${r} ${r} 0 0 1 ${r} ${r}" fill="none" stroke-width="1.4"/>`;
  let s = grid([250, 560, 780, 1010, 1300], 120, 850);
  s += wall(250, 170, 310, 260) + wall(560, 170, 220, 260) + wall(780, 170, 230, 170) + wall(1010, 170, 290, 260) + wall(250, 430, 420, 330) + wall(670, 520, 210, 240) + wall(880, 430, 420, 330);
  s += door(300, 430, 50) + door(600, 430, 50) + door(830, 340, 45) + door(1060, 430, 50) + door(700, 520, 50) + door(910, 760, 50);
  s += rect(290, 200, 120, 150, 1.5) + rect(290, 200, 120, 40, 1) + rect(1120, 200, 130, 150, 1.5) + rect(1120, 200, 130, 40, 1) + rect(290, 620, 200, 70, 1.5) + rect(350, 540, 90, 50, 1.5) + rect(980, 560, 180, 90, 1.5) + range(4).map((i) => rect(990 + i * 44, 535, 26, 20, 1.2) + rect(990 + i * 44, 655, 26, 20, 1.2)).join('');
  s += range(8).map((i) => line(690 + i * 24, 600, 690 + i * 24, 690, 1.2)).join('') + rect(690, 600, 168, 90, 1.5);
  s += ([['BEDROOM 1', 405, 400], ['BATH', 670, 320], ['KITCHEN', 895, 270], ['BEDROOM 2', 1155, 400], ['LIVING', 460, 500], ['STAIR', 775, 725], ['DINING', 1090, 500]] as const).map(([t, x, y]) => label(x, y, t, 18, 'text-anchor="middle"')).join('');
  return s + dimension(250, 1300, 830, '15,750 mm') + dimension(250, 560, 800, '4,650') + dimension(1010, 1300, 800, '4,350');
}
function foundation(cols: number, rows: number): string {
  const xs = range(cols).map((i) => 260 + (i * 1040) / (cols - 1)); const ys = range(rows).map((i) => 210 + (i * 560) / (rows - 1));
  return grid(xs, 130, 830) + ys.map((y) => line(200, y, 1360, y, 1, 'stroke-dasharray="18 6 4 6" opacity=".5"')).join('')
    + xs.flatMap((x, i) => ys.map((y, j) => rect(x - 36, y - 36, 72, 72, 2) + rect(x - 12, y - 12, 24, 24, 2, 'class="f"') + label(x + 42, y - 24, `F${((i + j) % 3) + 1}`, 14))).join('') + dimension(xs[0]!, xs[xs.length - 1]!, 850, `${(cols - 1) * 7500} mm`);
}
function viaduct(piers: number): string {
  const step = 1080 / (piers - 1); let s = rect(150, 330, 1230, 46, 3) + line(150, 318, 1380, 318, 2) + line(130, 760, 1400, 760, 3);
  for (const i of range(piers)) { const x = 220 + i * step; s += `<path d="M${x - 62} 376 h124 l-34 62 h-56 z" fill="none" stroke-width="2.5"/>` + rect(x - 24, 438, 48, 322, 2.5) + rect(x - 56, 760, 112, 36, 2.5) + range(3).map((p) => rect(x - 48 + p * 38, 796, 20, 60, 1.5)).join('') + label(x, 300, `P${i + 14}`, 17, 'text-anchor="middle"'); }
  return s + range(piers - 1).map((i) => dimension(220 + i * step, 220 + (i + 1) * step, 700, '28,000')).join('') + label(240, 240, 'RAIL LEVEL +14.250', 16);
}
function portal(): string {
  const base = 740; let s = line(140, base, 1400, base, 4);
  for (const i of [0, 1]) { const x = 220 + i * 560; s += `<path d="M${x} ${base} V430 L${x + 280} 320 L${x + 560} 430 V${base}" fill="none" stroke-width="7"/>` + `<path d="M${x + 14} ${base} V442 L${x + 280} 338 L${x + 546} 442 V${base}" fill="none" stroke-width="1.5"/>` + range(9).map((p) => line(x + 30 + p * 62, 421 - (p < 5 ? p * 24 : (8 - p) * 24), x + 30 + p * 62, 409 - (p < 5 ? p * 24 : (8 - p) * 24), 5)).join('') + dimension(x, x + 560, 800, '24,000 mm'); }
  return s + label(1360, 432, '+9.000', 15) + grid([220, 780, 1340], 250, 740);
}
function services(): string {
  return plan() + range(6).map((i) => { const x = 330 + i * 175; const y = i % 2 ? 300 : 600; return `<circle cx="${x}" cy="${y}" r="12" fill="none" stroke-width="2.5"/>` + line(x - 8, y - 8, x + 8, y + 8, 2) + line(x - 8, y + 8, x + 8, y - 8, 2); }).join('') + range(5).map((i) => { const [x, y, to] = [330 + i * 175, i % 2 ? 300 : 600, i % 2 ? 600 : 300]; return `<path d="M${x} ${y} Q${x + 130} ${(y + to) / 2 + 40} ${x + 175} ${to}" fill="none" stroke-width="2" stroke-dasharray="10 6"/>`; }).join('');
}

export function drawSheet(s: Sheet): Promise<Buffer> {
  const body = { elevation: () => elevation(s.a ?? 12, s.b ?? 6), plan, foundation: () => foundation(s.a ?? 6, s.b ?? 4), viaduct: () => viaduct(s.a ?? 5), portal, services }[s.kind]();
  const [paper, ink] = s.blue ? ['#17457c', '#e4eefb'] : ['#fdfdfb', '#1c2733'];
  const cells = [['PROJECT', s.project], ['TITLE', s.title], ['DRAWING NO.', s.number], ['REVISION', s.revision], ['SCALE', s.scale]] as const;
  const block = rect(1450, 40, 310, 1040, 2) + label(1470, 90, 'SAHYADRI CONSTRUCTIONS', 19, 'font-weight="700"') + cells.map(([k, v], i) => line(1450, 620 + i * 92, 1760, 620 + i * 92, 1.5) + label(1470, 646 + i * 92, k, 13) + label(1470, 680 + i * 92, v.length > 29 ? `${v.slice(0, 28)}…` : v, 18, 'font-weight="600"')).join('');
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1120" stroke="${ink}" font-family="Arial, Helvetica, sans-serif"><style>.t{fill:${ink}}.f{fill:${ink}}</style><rect width="1800" height="1120" fill="${paper}" stroke="none"/>${rect(20, 20, 1760, 1080, 3)}${rect(40, 40, 1720, 1040, 1)}<g transform="translate(0 60)">${body}</g>${block}</svg>`)).png({ compressionLevel: 9, palette: true }).toBuffer();
}

export function writePdf(title: string, meta: [string, string][], sections: [string, string][]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: title } });
    const parts: Buffer[] = [];
    doc.on('data', (c: Buffer) => parts.push(c)).on('end', () => resolve(Buffer.concat(parts))).on('error', reject);
    doc.fontSize(9).fillColor('#5b6b7c').text('Sahyadri Constructions Pvt. Ltd. (demo document)');
    doc.moveDown(1.5).font('Helvetica-Bold').fontSize(18).fillColor('#10263f').text(title).moveDown(0.8);
    for (const [k, v] of meta) doc.font('Helvetica-Bold').fontSize(10).fillColor('#33414f').text(`${k}: `, { continued: true }).font('Helvetica').text(v);
    for (const [h, t] of sections) doc.moveDown(1).font('Helvetica-Bold').fontSize(12).fillColor('#10263f').text(h).moveDown(0.3).font('Helvetica').fontSize(10.5).fillColor('#222').text(t, { lineGap: 3 });
    doc.end();
  });
}
