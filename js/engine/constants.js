export const SUITS = ['S', 'H', 'D', 'C'];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export const SUIT_SYMBOLS = {
  S: '♠',
  H: '♥',
  D: '♦',
  C: '♣'
};

export const RANK_NUMERIC_VALUE = {
  A: 11,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  J: 10,
  Q: 10,
  K: 10
};

export const RANK_ORDER = {
  A: 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  J: 11,
  Q: 12,
  K: 13
};

export const STARTING_BANKROLL_CENTS = 100000; // $1,000
export const REBUY_AMOUNT_CENTS = 100000; // $1,000 free house rebuy

export const DEFAULT_CUSTOM_RULES = {
  decks: 6,
  hitSoft17: false,          // S17 default
  blackjackPayout: 1.5,      // 3:2 default (1.2 = 6:5)
  holeCard: true,            // true = US Peek (OBO), false = European No Hole Card (ENHC)
  doubleRule: 'any2',        // 'any2' | '9-11' | '10-11'
  doubleAfterSplit: true,    // DAS
  resplitAces: true,         // RSA
  maxHands: 4,
  splitSameValue: true,      // true = K-Q allowed; false = exact rank only
  surrender: 'late',         // 'none' | 'late'
  freeBet: false,            // Free Bet doubles (hard 9/10/11) & splits (non-10 pairs)
  push22: false,             // Dealer 22 pushes active non-natural hands
  allowInsurance: true,
  sideBetsEnabled: false,    // Optional Perfect Pairs & 21+3
  sidewaysDouble: true       // Place doubled card sideways at 90°
};

export const GAME_MODES = [
  {
    id: 'vegas',
    name: 'Vegas Strip',
    subtitle: 'Classic High-Roller Standard',
    feltBanner: 'BLACKJACK PAYS 3 TO 2',
    feltSub: 'DEALER STANDS ON ALL 17s',
    badges: ['6 Decks', 'S17', '3:2', 'US Peek', 'DAS', 'RSA', 'Late Surr.'],
    rules: {
      decks: 6,
      hitSoft17: false,
      blackjackPayout: 1.5,
      holeCard: true,
      doubleRule: 'any2',
      doubleAfterSplit: true,
      resplitAces: true,
      maxHands: 4,
      splitSameValue: true,
      surrender: 'late',
      freeBet: false,
      push22: false,
      allowInsurance: true
    }
  },
  {
    id: 'downtown',
    name: 'Downtown Vegas',
    subtitle: 'Intimate Double-Deck Pitch',
    feltBanner: 'BLACKJACK PAYS 3 TO 2',
    feltSub: 'DEALER HITS SOFT 17',
    badges: ['2 Decks', 'H17', '3:2', 'US Peek', 'DAS', 'No RSA'],
    rules: {
      decks: 2,
      hitSoft17: true,
      blackjackPayout: 1.5,
      holeCard: true,
      doubleRule: 'any2',
      doubleAfterSplit: true,
      resplitAces: false,
      maxHands: 4,
      splitSameValue: true,
      surrender: 'none',
      freeBet: false,
      push22: false,
      allowInsurance: true
    }
  },
  {
    id: 'atlantic',
    name: 'Atlantic City',
    subtitle: '8-Deck S17 & Late Surrender',
    feltBanner: 'BLACKJACK PAYS 3 TO 2',
    feltSub: 'DEALER STANDS ON ALL 17s',
    badges: ['8 Decks', 'S17', '3:2', 'US Peek', 'DAS', 'RSA', 'Late Surr.'],
    rules: {
      decks: 8,
      hitSoft17: false,
      blackjackPayout: 1.5,
      holeCard: true,
      doubleRule: 'any2',
      doubleAfterSplit: true,
      resplitAces: true,
      maxHands: 4,
      splitSameValue: true,
      surrender: 'late',
      freeBet: false,
      push22: false,
      allowInsurance: true
    }
  },
  {
    id: 'european',
    name: 'European (ENHC)',
    subtitle: 'Classic No-Hole-Card Tension',
    feltBanner: 'BLACKJACK PAYS 3 TO 2',
    feltSub: 'NO HOLE CARD · DOUBLE 9–11',
    badges: ['6 Decks', 'S17', '3:2', 'No Hole Card', 'D 9–11', 'No DAS'],
    rules: {
      decks: 6,
      hitSoft17: false,
      blackjackPayout: 1.5,
      holeCard: false,
      doubleRule: '9-11',
      doubleAfterSplit: false,
      resplitAces: false,
      maxHands: 4,
      splitSameValue: true,
      surrender: 'none',
      freeBet: false,
      push22: false,
      allowInsurance: true
    }
  },
  {
    id: 'freebet',
    name: 'Free Bet Blackjack',
    subtitle: 'House-Funded Doubles & Splits',
    feltBanner: 'FREE DOUBLES & SPLITS',
    feltSub: 'DEALER 22 PUSHES · H17',
    badges: ['6 Decks', 'H17', '3:2', 'Free Dbl 9–11', 'Free Split', 'Push 22'],
    rules: {
      decks: 6,
      hitSoft17: true,
      blackjackPayout: 1.5,
      holeCard: true,
      doubleRule: 'any2',
      doubleAfterSplit: true,
      resplitAces: false,
      maxHands: 4,
      splitSameValue: true,
      surrender: 'none',
      freeBet: true,
      push22: true,
      allowInsurance: true
    }
  },
  {
    id: 'custom',
    name: 'Custom Rules',
    subtitle: 'Build Your Own House Table',
    feltBanner: 'CUSTOM TABLE RULES',
    feltSub: 'CONFIGURED IN RULES BUILDER',
    badges: ['Custom Decks', 'S17 / H17', '3:2 or 6:5', 'Side Bets'],
    rules: { ...DEFAULT_CUSTOM_RULES }
  }
];

export const VIP_ROOMS = [
  {
    id: 'main',
    name: 'Main Floor',
    tier: 'Low-Limit',
    unlockPeakCents: 0,
    minBetCents: 500,        // $5
    maxBetCents: 25000,      // $250
    chipsCents: [500, 2500, 5000, 10000],
    accentColor: '#d9b55c'
  },
  {
    id: 'velvet',
    name: 'Velvet Lounge',
    tier: 'Mid-Roller',
    unlockPeakCents: 250000, // $2,500
    minBetCents: 2500,       // $25
    maxBetCents: 100000,     // $1,000
    chipsCents: [2500, 5000, 10000, 50000],
    accentColor: '#e5957a'
  },
  {
    id: 'salon',
    name: 'Gold Salon',
    tier: 'High-Limit',
    unlockPeakCents: 1000000, // $10,000
    minBetCents: 10000,       // $100
    maxBetCents: 500000,      // $5,000
    chipsCents: [10000, 50000, 100000, 250000],
    accentColor: '#f1cc6b'
  },
  {
    id: 'penthouse',
    name: 'Penthouse Suite',
    tier: 'Executive VIP',
    unlockPeakCents: 5000000, // $50,000
    minBetCents: 50000,       // $500
    maxBetCents: 2500000,     // $25,000
    chipsCents: [50000, 100000, 500000, 1000000],
    accentColor: '#b9d4ee'
  },
  {
    id: 'prive',
    name: 'Monte Carlo Privé',
    tier: 'Whale Room',
    unlockPeakCents: 25000000, // $250,000
    minBetCents: 250000,       // $2,500
    maxBetCents: 10000000,     // $100,000
    chipsCents: [250000, 500000, 2500000, 5000000],
    accentColor: '#f7d996'
  }
];

export const THEMES = {
  emerald: {
    id: 'emerald',
    name: 'Monte Carlo Emerald',
    shortName: 'Emerald',
    description: 'Deep wool felt, mahogany rail & brushed gold',
    themeColor: '#0d4a32',
    bgColor: '#07291c'
  },
  midnight: {
    id: 'midnight',
    name: 'Midnight High-Roller VIP',
    shortName: 'Midnight',
    description: 'OLED obsidian slate & warm champagne gold',
    themeColor: '#13161b',
    bgColor: '#08090c'
  },
  crimson: {
    id: 'crimson',
    name: 'Royal Bellagio Crimson',
    shortName: 'Crimson',
    description: 'Burgundy velvet, dark walnut & antique brass',
    themeColor: '#4b121c',
    bgColor: '#28080e'
  },
  teal: {
    id: 'teal',
    name: 'Atlantic Ocean Teal',
    shortName: 'Teal',
    description: 'Calm navy-teal felt & silver platinum trim',
    themeColor: '#0e3a4b',
    bgColor: '#071e28'
  }
};

export function formatMoney(cents) {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  const formattedDollars = dollars.toLocaleString('en-US');
  const suffix = rem === 0 ? '' : '.' + String(rem).padStart(2, '0');
  return `${negative ? '-' : ''}$${formattedDollars}${suffix}`;
}

export function formatChipLabel(cents) {
  const d = cents / 100;
  if (d >= 1000 && d % 1000 === 0) return `$${d / 1000}K`;
  if (d >= 1000) return `$${(d / 1000).toFixed(1)}K`;
  return `$${d}`;
}

export function getModeById(modeId) {
  return GAME_MODES.find((m) => m.id === modeId) || GAME_MODES[0];
}

export function getRoomById(roomId) {
  return VIP_ROOMS.find((r) => r.id === roomId) || VIP_ROOMS[0];
}

export function resolveActiveRules(modeId, customRules, globalOverrides = {}) {
  const base = modeId === 'custom'
    ? { ...DEFAULT_CUSTOM_RULES, ...(customRules || {}) }
    : { ...getModeById(modeId).rules };
  return {
    ...base,
    sideBetsEnabled: globalOverrides.sideBetsEnabled ?? base.sideBetsEnabled ?? false,
    sidewaysDouble: globalOverrides.sidewaysDouble ?? base.sidewaysDouble ?? true
  };
}
