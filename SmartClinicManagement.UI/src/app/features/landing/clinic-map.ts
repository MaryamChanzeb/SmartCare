// Isometric clinic illustration for the landing hero, generated as SVG
// so it stays crisp at any size and hotspots line up with the buildings.

export interface MapShape { kind: 'poly' | 'circle'; points?: string; cx?: number; cy?: number; r?: number; fill: string; }
export interface MapGroup { id: string; shapes: MapShape[]; depth: number; }
export interface MapSpot { id: string; label: string; icon: string; text: string; left: number; top: number; }
export interface ClinicMap { viewBox: string; groups: MapGroup[]; spots: MapSpot[]; }

const U = 16;
const C30 = Math.cos(Math.PI / 6);
type P = [number, number];
const proj = (x: number, y: number, z: number): P => [(x - y) * C30 * U, (x + y) * 0.5 * U - z * U];
const pts = (list: P[]) => list.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');

interface Tone { top: string; left: string; right: string; win?: string; }
const TONES: Record<string, Tone> = {
  base: { top: '#d5e6dc', left: '#a9c7b7', right: '#93b8a5' },
  teal: { top: '#99f6e4', left: '#2dd4bf', right: '#0d9488', win: 'rgba(255,255,255,.6)' },
  sky: { top: '#bae6fd', left: '#38bdf8', right: '#0284c7', win: 'rgba(255,255,255,.6)' },
  rose: { top: '#ffe4e6', left: '#fb7185', right: '#e11d48', win: 'rgba(255,255,255,.65)' },
  white: { top: '#ffffff', left: '#e2e8f0', right: '#c4d0dc', win: 'rgba(13,148,136,.38)' },
  violet: { top: '#ede9fe', left: '#a78bfa', right: '#7c3aed', win: 'rgba(255,255,255,.55)' }
};

function box(id: string, x: number, y: number, w: number, d: number, h: number, tone: Tone, z0 = 0.6, windows = true): MapGroup {
  const z1 = z0 + h;
  const shapes: MapShape[] = [
    { kind: 'poly', fill: tone.left, points: pts([proj(x, y + d, z0), proj(x + w, y + d, z0), proj(x + w, y + d, z1), proj(x, y + d, z1)]) },
    { kind: 'poly', fill: tone.right, points: pts([proj(x + w, y, z0), proj(x + w, y + d, z0), proj(x + w, y + d, z1), proj(x + w, y, z1)]) },
    { kind: 'poly', fill: tone.top, points: pts([proj(x, y, z1), proj(x + w, y, z1), proj(x + w, y + d, z1), proj(x, y + d, z1)]) }
  ];
  if (windows && tone.win) {
    const rows = Math.max(1, Math.floor((h - 0.4) / 1.4));
    const addRow = (len: number, at: (u: number, v: number) => P) => {
      const cols = Math.max(1, Math.floor(len / 1.35));
      const gap = (len - cols * 0.7) / (cols + 1);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const u = gap + c * (0.7 + gap), v = 0.55 + r * 1.4;
          shapes.push({ kind: 'poly', fill: tone.win!, points: pts([at(u, v), at(u + 0.7, v), at(u + 0.7, v + 0.75), at(u, v + 0.75)]) });
        }
      }
    };
    addRow(w, (u, v) => proj(x + u, y + d, z0 + v));
    addRow(d, (u, v) => proj(x + w, y + u, z0 + v));
  }
  return { id, shapes, depth: x + w / 2 + y + d / 2 };
}

function flat(cx: number, cy: number, z: number, hw: number, hd: number, fill: string): MapShape {
  return { kind: 'poly', fill, points: pts([proj(cx - hw, cy - hd, z), proj(cx + hw, cy - hd, z), proj(cx + hw, cy + hd, z), proj(cx - hw, cy + hd, z)]) };
}

function disc(cx: number, cy: number, z: number, r: number, fill: string): MapShape {
  const list: P[] = [];
  for (let i = 0; i < 24; i++) { const t = (i / 24) * Math.PI * 2; list.push(proj(cx + r * Math.cos(t), cy + r * Math.sin(t), z)); }
  return { kind: 'poly', fill, points: pts(list) };
}

function tree(id: string, x: number, y: number): MapGroup {
  const [bx, by] = proj(x, y, 0.6);
  const [tx, ty] = proj(x, y, 2.1);
  return {
    id, depth: x + y,
    shapes: [
      { kind: 'poly', fill: '#7c5a3a', points: pts([[bx - 1.5, by], [bx + 1.5, by], [tx + 1.5, ty + 6], [tx - 1.5, ty + 6]]) },
      { kind: 'circle', cx: tx, cy: ty, r: 9, fill: '#34d399' },
      { kind: 'circle', cx: tx - 2.5, cy: ty - 2.5, r: 5, fill: '#6ee7b7' }
    ]
  };
}

export function buildClinicMap(): ClinicMap {
  const base = box('base', 0, 0, 20, 20, 0.6, TONES['base'], 0, false);
  base.depth = -1;
  base.shapes.push(flat(10, 16.5, 0.61, 1.1, 3.5, '#f1f5f9'), flat(16.5, 10, 0.61, 3.5, 1.1, '#f1f5f9'));
  base.shapes.push(disc(10, 10, 0.61, 4.6, '#c3dccf'));

  const lobby = box('lobby', 7, 7, 6, 6, 6.5, TONES['white']);
  lobby.shapes.push(flat(10, 10, 7.11, 0.55, 1.9, '#0d9488'), flat(10, 10, 7.12, 1.9, 0.55, '#0d9488'));

  const consult = box('consultation', 13.5, 1.5, 5.5, 6.5, 4.5, TONES['teal']);
  const pharmacy = box('pharmacy', 1.5, 13.5, 6.5, 5.5, 3.4, TONES['sky']);
  const lab = box('lab', 1.5, 1.5, 4.5, 4.5, 2.6, TONES['violet']);

  const er = box('emergency', 13.5, 13.5, 5.5, 5, 3, TONES['rose']);
  er.shapes.push(disc(16.25, 16, 3.61, 1.7, '#ffffff'), flat(16.25, 16, 3.62, 0.3, 1.05, '#e11d48'), flat(16.25, 16, 3.63, 1.05, 0.3, '#e11d48'));

  const groups = [base, lab, lobby, consult, pharmacy, er,
    tree('t1', 8.6, 3), tree('t2', 3.2, 9.2), tree('t3', 11.9, 17.6), tree('t4', 19, 12.6), tree('t5', 10.9, 2.2)]
    .sort((a, b) => a.depth - b.depth);

  // View box from every projected point.
  const all: P[] = [];
  groups.forEach(g => g.shapes.forEach(s => {
    if (s.points) s.points.split(' ').forEach(p => { const [a, b] = p.split(',').map(Number); all.push([a, b]); });
    else all.push([s.cx! - s.r!, s.cy! - s.r!], [s.cx! + s.r!, s.cy! + s.r!]);
  }));
  const pad = 14;
  const minX = Math.min(...all.map(p => p[0])) - pad, maxX = Math.max(...all.map(p => p[0])) + pad;
  const minY = Math.min(...all.map(p => p[1])) - pad - 26, maxY = Math.max(...all.map(p => p[1])) + pad;
  const vw = maxX - minX, vh = maxY - minY;
  const pct = (x: number, y: number, z: number) => { const [a, b] = proj(x, y, z); return { left: ((a - minX) / vw) * 100, top: ((b - minY) / vh) * 100 }; };

  const spots: MapSpot[] = [
    { id: 'consultation', label: 'Consultation', icon: 'bi-clipboard2-pulse', text: 'Doctors work a live queue with full visit history.', ...pct(16.25, 4.75, 5.1) },
    { id: 'pharmacy', label: 'Pharmacy', icon: 'bi-capsule-pill', text: 'Issued prescriptions arrive automatically, checked against stock.', ...pct(4.75, 16.25, 4) },
    { id: 'emergency', label: 'Emergency Triage', icon: 'bi-heart-pulse', text: 'Red, Yellow, Green triage with live bay occupancy.', ...pct(16.25, 16.25, 3.6) }
  ];

  return { viewBox: `${minX.toFixed(1)} ${minY.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`, groups, spots };
}
