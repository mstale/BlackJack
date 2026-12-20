import { SUIT_SYMBOLS, formatChipLabel } from '../engine/constants.js';

function getSuitColor(suit, cardStyle) {
  if (cardStyle === 'fourcolor') {
    return {
      S: '#14191f',
      H: '#c81e2c',
      D: '#1d4ed8',
      C: '#15803d'
    }[suit];
  }
  return (suit === 'H' || suit === 'D') ? '#b91c1c' : '#14171c';
}

// Standard balanced playing-card pip positions inside (x: 18..82, y: 20..120)
const PIP_LAYOUTS = {
  '2': [[50, 28, 0], [50, 112, 1]],
  '3': [[50, 28, 0], [50, 70, 0], [50, 112, 1]],
  '4': [[32, 28, 0], [68, 28, 0], [32, 112, 1], [68, 112, 1]],
  '5': [[32, 28, 0], [68, 28, 0], [50, 70, 0], [32, 112, 1], [68, 112, 1]],
  '6': [[32, 28, 0], [68, 28, 0], [32, 70, 0], [68, 70, 0], [32, 112, 1], [68, 112, 1]],
  '7': [[32, 28, 0], [68, 28, 0], [50, 49, 0], [32, 70, 0], [68, 70, 0], [32, 112, 1], [68, 112, 1]],
  '8': [[32, 28, 0], [68, 28, 0], [50, 49, 0], [32, 70, 0], [68, 70, 0], [50, 91, 1], [32, 112, 1], [68, 112, 1]],
  '9': [[32, 26, 0], [68, 26, 0], [32, 55, 0], [68, 55, 0], [50, 70, 0], [32, 85, 1], [68, 85, 1], [32, 114, 1], [68, 114, 1]],
  '10': [[32, 26, 0], [68, 26, 0], [50, 41, 0], [32, 55, 0], [68, 55, 0], [32, 85, 1], [68, 85, 1], [50, 99, 1], [32, 114, 1], [68, 114, 1]]
};

function renderCourtArt(rank, suit, color, goldAccent) {
  const sym = SUIT_SYMBOLS[suit];
  const crown = rank === 'K'
    ? `<path d="M31 48 L36 33 L44 42 L50 28 L56 42 L64 33 L69 48 Z" fill="${goldAccent}" stroke="${color}" stroke-width="1.6" stroke-linejoin="round"/>`
    : rank === 'Q'
      ? `<path d="M33 48 L39 34 L45 43 L50 31 L55 43 L61 34 L67 48 Z" fill="${goldAccent}" stroke="${color}" stroke-width="1.5" stroke-linejoin="round"/><circle cx="50" cy="30" r="2.2" fill="${color}"/><circle cx="38" cy="33" r="1.8" fill="${color}"/><circle cx="62" cy="33" r="1.8" fill="${color}"/>`
      : `<path d="M35 48 C35 37 65 37 65 48 Z" fill="${goldAccent}" stroke="${color}" stroke-width="1.5"/><path d="M40 38 L50 28 L60 38" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>`;

  return `
    <rect x="22" y="19" width="56" height="102" rx="4" fill="none" stroke="${goldAccent}" stroke-width="1.3" opacity="0.85"/>
    <rect x="25" y="22" width="50" height="96" rx="3" fill="${color}" opacity="0.06"/>
    ${crown}
    <circle cx="50" cy="70" r="17" fill="${goldAccent}" opacity="0.18" stroke="${goldAccent}" stroke-width="1.2"/>
    <text x="50" y="79" text-anchor="middle" font-size="25" font-family="Georgia, serif" font-weight="700" fill="${color}">${rank}</text>
    <text x="50" y="108" text-anchor="middle" font-size="22" font-family="Georgia, serif" fill="${color}">${sym}</text>
    <circle cx="30" cy="27" r="2.2" fill="${goldAccent}"/>
    <circle cx="70" cy="113" r="2.2" fill="${goldAccent}"/>
  `;
}

export function renderCardFaceSVG(card, cardStyle = 'classic') {
  const { rank, suit } = card;
  const color = getSuitColor(suit, cardStyle);
  const sym = SUIT_SYMBOLS[suit];
  const bg = cardStyle === 'classic' ? '#fcf7ea' : '#ffffff';
  const strokeCol = cardStyle === 'classic' ? 'rgba(170,138,70,0.42)' : 'rgba(15,23,42,0.14)';
  const goldAccent = '#cfa446';

  let centerHTML = '';
  if (cardStyle === 'minimal') {
    centerHTML = `
      <text x="50" y="88" text-anchor="middle" font-size="${rank === 'A' ? '52' : '46'}" font-family="-apple-system, Georgia, serif" font-weight="700" fill="${color}">${sym}</text>
    `;
  } else if (rank === 'A') {
    if (suit === 'S') {
      centerHTML = `
        <circle cx="50" cy="70" r="27" fill="none" stroke="${goldAccent}" stroke-width="1.5" stroke-dasharray="3 2.5" opacity="0.75"/>
        <circle cx="50" cy="70" r="21" fill="none" stroke="${goldAccent}" stroke-width="0.9" opacity="0.6"/>
        <text x="50" y="88" text-anchor="middle" font-size="52" font-family="Georgia, serif" fill="${color}">${sym}</text>
        <polygon points="50,62 54,67 50,72 46,67" fill="${goldAccent}"/>
      `;
    } else {
      centerHTML = `
        <circle cx="50" cy="70" r="24" fill="${color}" opacity="0.06"/>
        <text x="50" y="88" text-anchor="middle" font-size="52" font-family="Georgia, serif" fill="${color}">${sym}</text>
      `;
    }
  } else if (rank === 'J' || rank === 'Q' || rank === 'K') {
    centerHTML = renderCourtArt(rank, suit, color, goldAccent);
  } else if (PIP_LAYOUTS[rank]) {
    centerHTML = PIP_LAYOUTS[rank].map(([x, y, flip]) => {
      const tr = flip ? ` transform="rotate(180 ${x} ${y})"` : '';
      return `<text x="${x}" y="${y + 7}" text-anchor="middle" font-size="21" font-family="Georgia, serif" fill="${color}"${tr}>${sym}</text>`;
    }).join('');
  }

  const rankFontSize = cardStyle === 'minimal' ? (rank === '10' ? 19 : 22) : (rank === '10' ? 16 : 19);
  const rankFont = cardStyle === 'minimal' ? '-apple-system, BlinkMacSystemFont, sans-serif' : 'Georgia, serif';

  const cornerTop = `
    <g fill="${color}" font-family="${rankFont}">
      <text x="11" y="23" text-anchor="middle" font-size="${rankFontSize}" font-weight="800" letter-spacing="-0.8">${rank}</text>
      <text x="11" y="38" text-anchor="middle" font-size="14">${sym}</text>
    </g>
  `;
  const cornerBottom = cardStyle === 'minimal' ? '' : `
    <g fill="${color}" font-family="${rankFont}" transform="rotate(180 50 70)">
      <text x="11" y="23" text-anchor="middle" font-size="${rankFontSize}" font-weight="800" letter-spacing="-0.8">${rank}</text>
      <text x="11" y="38" text-anchor="middle" font-size="14">${sym}</text>
    </g>
  `;

  const innerFrame = cardStyle === 'classic'
    ? `<rect x="4" y="4" width="92" height="132" rx="6" fill="none" stroke="${strokeCol}" stroke-width="1"/>`
    : '';

  return `<svg viewBox="0 0 100 140" class="card-svg" aria-label="${rank}${sym}">
    <rect x="0.75" y="0.75" width="98.5" height="138.5" rx="8" fill="${bg}" stroke="rgba(0,0,0,0.22)" stroke-width="1.2"/>
    ${innerFrame}
    ${cornerTop}
    ${centerHTML}
    ${cornerBottom}
  </svg>`;
}

export function renderCardBackSVG(theme = 'emerald') {
  const palettes = {
    emerald: { frame: '#f5ecd8', bg1: '#8b1e24', bg2: '#550d12', line: '#e0bb5c', center: '#d4af37' },
    midnight: { frame: '#e5ccaa', bg1: '#1d2028', bg2: '#0c0e12', line: '#dfc19a', center: '#dfc19a' },
    crimson: { frame: '#f4e6cf', bg1: '#1b3158', bg2: '#0d1b33', line: '#e5c16a', center: '#f2d382' },
    teal: { frame: '#e6f1f6', bg1: '#124c5c', bg2: '#082833', line: '#9ec8da', center: '#d6e9f2' }
  };
  const p = palettes[theme] || palettes.emerald;
  const pid = `bp-${theme}`;

  return `<svg viewBox="0 0 100 140" class="card-svg" aria-hidden="true">
    <defs>
      <linearGradient id="${pid}-bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${p.bg1}"/>
        <stop offset="100%" stop-color="${p.bg2}"/>
      </linearGradient>
      <pattern id="${pid}-pat" width="10" height="10" patternUnits="userSpaceOnUse">
        <path d="M5 0 L10 5 L5 10 L0 5 Z" fill="none" stroke="${p.line}" stroke-width="0.7" opacity="0.55"/>
      </pattern>
    </defs>
    <rect x="0.75" y="0.75" width="98.5" height="138.5" rx="8" fill="${p.frame}" stroke="rgba(0,0,0,0.28)" stroke-width="1.2"/>
    <rect x="6" y="6" width="88" height="128" rx="5" fill="url(#${pid}-bg)"/>
    <rect x="9" y="9" width="82" height="122" rx="4" fill="url(#${pid}-pat)" stroke="${p.line}" stroke-width="1.2" opacity="0.95"/>
    <polygon points="50,48 66,70 50,92 34,70" fill="${p.bg2}" stroke="${p.center}" stroke-width="1.6"/>
    <polygon points="50,56 60,70 50,84 40,70" fill="none" stroke="${p.center}" stroke-width="1" opacity="0.8"/>
    <circle cx="50" cy="70" r="3.5" fill="${p.center}"/>
  </svg>`;
}

export function chipColorsForDenom(cents) {
  const d = cents / 100;
  if (d <= 5) return { bg: '#b4232c', rim: '#f8fafc', ring: '#7a1118', text: '#ffffff' };       // $5 Red
  if (d <= 25) return { bg: '#157347', rim: '#f8fafc', ring: '#0b442a', text: '#ffffff' };      // $25 Green
  if (d <= 50) return { bg: '#1d4ed8', rim: '#f1f5f9', ring: '#1e3a8a', text: '#ffffff' };      // $50 Royal Blue
  if (d <= 100) return { bg: '#1e2228', rim: '#f0cf7b', ring: '#0b0d10', text: '#f6df9e' };     // $100 Black/Gold
  if (d <= 500) return { bg: '#6d28d9', rim: '#fde68a', ring: '#4c1d95', text: '#fef3c7' };     // $500 Purple
  if (d <= 1000) return { bg: '#c2410c', rim: '#fef3c7', ring: '#7c2d12', text: '#fff7ed' };    // $1K Amber/Flame
  if (d <= 2500) return { bg: '#b45309', rim: '#fffbeb', ring: '#78350f', text: '#fffbeb' };    // $2.5K Gold
  if (d <= 5000) return { bg: '#831843', rim: '#fce7f3', ring: '#500724', text: '#fdf2f8' };    // $5K Royal Burgundy
  if (d <= 10000) return { bg: '#0f766e', rim: '#f0fdfa', ring: '#134e4a', text: '#f0fdfa' };   // $10K Jade
  if (d <= 25000) return { bg: '#334155', rim: '#e2c16b', ring: '#0f172a', text: '#fef3c7' };   // $25K Slate/Gold
  return { bg: '#7c1c21', rim: '#f8dfa0', ring: '#450a0a', text: '#fff6db' };                   // $50K Privé
}

export function renderChipSVG(cents, customLabel = null) {
  const c = chipColorsForDenom(cents);
  const label = customLabel || formatChipLabel(cents);
  const fs = label.length >= 5 ? 11.5 : (label.length === 4 ? 13 : 15);
  return `<svg viewBox="0 0 60 60" class="chip-svg" aria-hidden="true">
    <circle cx="30" cy="30" r="28" fill="${c.bg}" stroke="${c.ring}" stroke-width="2"/>
    <circle cx="30" cy="30" r="24" fill="none" stroke="${c.rim}" stroke-width="5.2" stroke-dasharray="7.5 11.3" stroke-dashoffset="3.5"/>
    <circle cx="30" cy="30" r="19.5" fill="${c.bg}" stroke="${c.rim}" stroke-width="1.2" opacity="0.85"/>
    <circle cx="30" cy="30" r="17.5" fill="none" stroke="${c.ring}" stroke-width="1" opacity="0.6"/>
    <text x="30" y="${30 + fs * 0.36}" text-anchor="middle" font-size="${fs}" font-weight="800" font-family="-apple-system, BlinkMacSystemFont, sans-serif" fill="${c.text}">${label}</text>
  </svg>`;
}

export function renderFreeBetCoinSVG() {
  return `<svg viewBox="0 0 56 56" class="chip-svg" aria-label="Free Bet">
    <defs>
      <linearGradient id="fb-gold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#fde68a"/>
        <stop offset="50%" stop-color="#eab308"/>
        <stop offset="100%" stop-color="#a16207"/>
      </linearGradient>
    </defs>
    <circle cx="28" cy="28" r="26" fill="url(#fb-gold)" stroke="#713f12" stroke-width="2"/>
    <circle cx="28" cy="28" r="21" fill="none" stroke="#fef9c3" stroke-width="1.2" stroke-dasharray="3 2"/>
    <text x="28" y="26" text-anchor="middle" font-size="10.5" font-weight="900" font-family="-apple-system, sans-serif" fill="#422006">FREE</text>
    <text x="28" y="37" text-anchor="middle" font-size="9.5" font-weight="800" font-family="-apple-system, sans-serif" fill="#422006">BET</text>
  </svg>`;
}
