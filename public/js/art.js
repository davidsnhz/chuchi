// Dibujos en SVG (inline, para que funcionen sin conexión)

const RICE = "#F6F7F2";
const RICE_SHADE = "#DCE2DA";
const NORI = "#2E4A3D";
const SALMON = "#FF7657";
const SALMON_LINE = "#FFC2B2";

const rice = (x, y, w, h, r) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${RICE}"/>` +
  `<path d="M${x + 14} ${y + h - 11}h7M${x + w / 2 - 4} ${y + h - 9}h7M${x + w - 24} ${y + h - 12}h7" stroke="${RICE_SHADE}" stroke-width="4" stroke-linecap="round"/>`;

const ART = {
  pieza:
    rice(22, 58, 76, 30, 15) +
    `<path d="M16 60c2-19 20-28 44-28s42 9 44 28c1 8-6 11-13 9-9-3-17-5-31-5s-22 2-31 5c-7 2-14-1-13-9z" fill="${SALMON}"/>` +
    `<path d="M38 37c-5 7-7 15-7 24M60 33c-4 9-5 18-4 29M81 37c-2 8-2 15 1 24" stroke="${SALMON_LINE}" stroke-width="4.5" stroke-linecap="round" fill="none"/>`,
  maki:
    `<circle cx="60" cy="60" r="40" fill="${NORI}"/>` +
    `<circle cx="60" cy="60" r="31" fill="${RICE}"/>` +
    `<path d="M40 50h6M76 46l4 4M44 76l4 3M74 76h6M60 36h5" stroke="${RICE_SHADE}" stroke-width="4" stroke-linecap="round"/>` +
    `<circle cx="60" cy="60" r="14" fill="${SALMON}"/>` +
    `<path d="M53 58c4-4 9-4 13-1" stroke="${SALMON_LINE}" stroke-width="4" stroke-linecap="round" fill="none"/>`
};

export function art(id, size = 120) {
  return `<svg viewBox="0 0 120 120" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${ART[id] || ART.pieza}</svg>`;
}

const line = (d) =>
  `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;

export const ICON = {
  undo: line('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H8"/>'),
  gear: line('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>'),
  x: line('<path d="M18 6 6 18M6 6l12 12"/>'),
  plus: line('<path d="M12 5v14M5 12h14"/>'),
  minus: line('<path d="M5 12h14"/>'),
  share: line('<path d="M12 15V3M7.5 7 12 3l4.5 4"/><path d="M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>'),
  crown: line('<path d="M4 18h16M4 15 3 7l5 4 4-6 4 6 5-4-1 8z"/>'),
  check: line('<path d="m5 12 5 5 9-10"/>'),
  qr: line('<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2M20 14v6h-6v-1M18 18h.01"/>')
};
