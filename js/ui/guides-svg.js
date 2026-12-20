// Visual Rule Guide Content & Crisp Inline Mini-Card Diagrams for every Mode & Situation

function miniCard(rank, suit, x = 0, y = 0, rot = 0, faceDown = false, badge = null) {
  const tr = `translate(${x},${y}) rotate(${rot} 18 25)`;
  if (faceDown) {
    return `<g transform="${tr}">
      <rect x="0" y="0" width="36" height="50" rx="4" fill="#f5ecd8" stroke="#1e293b" stroke-width="1"/>
      <rect x="3" y="3" width="30" height="44" rx="2.5" fill="#7f1d1d"/>
      <path d="M8 10 L28 40 M28 10 L8 40 M18 6 L30 25 L18 44 L6 25 Z" fill="none" stroke="#e5c16a" stroke-width="0.9" opacity="0.85"/>
    </g>`;
  }
  const isRed = suit === '♥' || suit === '♦';
  const col = isRed ? '#b91c1c' : '#111827';
  return `<g transform="${tr}">
    <rect x="0" y="0" width="36" height="50" rx="4" fill="#fcf7ea" stroke="rgba(0,0,0,0.28)" stroke-width="1"/>
    <text x="5" y="13" font-size="11" font-weight="800" font-family="-apple-system, sans-serif" fill="${col}">${rank}</text>
    <text x="18" y="35" text-anchor="middle" font-size="19" font-family="Georgia, serif" fill="${col}">${suit}</text>
    ${badge ? `<rect x="-3" y="38" width="42" height="14" rx="7" fill="#e5c16a"/><text x="18" y="48" text-anchor="middle" font-size="8" font-weight="900" font-family="-apple-system, sans-serif" fill="#18181b">${badge}</text>` : ''}
  </g>`;
}

function miniChip(label, color, x, y, r = 15) {
  return `<g transform="translate(${x},${y})">
    <circle cx="0" cy="0" r="${r}" fill="${color}" stroke="#f8fafc" stroke-width="1.5"/>
    <circle cx="0" cy="0" r="${r - 3.5}" fill="none" stroke="#fef3c7" stroke-width="2" stroke-dasharray="3 4"/>
    <text x="0" y="3.5" text-anchor="middle" font-size="${label.length > 3 ? 7.5 : 9}" font-weight="800" font-family="-apple-system, sans-serif" fill="#fff">${label}</text>
  </g>`;
}

const DIAGRAMS = {
  blackjack32: `<svg viewBox="0 0 260 72" class="guide-svg">
    ${miniCard('A', '♠', 14, 11, -5)}
    ${miniCard('K', '♦', 44, 11, 5)}
    <text x="106" y="41" text-anchor="middle" font-size="16" fill="#e5c16a" font-weight="800">→</text>
    ${miniChip('$10', '#1e2228', 144, 36)}
    <text x="172" y="41" text-anchor="middle" font-size="13" fill="#e5c16a" font-weight="800">+</text>
    ${miniChip('$15', '#157347', 202, 36)}
    <text x="239" y="33" text-anchor="middle" font-size="10" fill="#e5c16a" font-weight="800">3:2</text>
    <text x="239" y="46" text-anchor="middle" font-size="8.5" fill="#d1fae5">WIN</text>
  </svg>`,

  soft17Stand: `<svg viewBox="0 0 260 72" class="guide-svg">
    ${miniCard('A', '♣', 20, 11, -3)}
    ${miniCard('6', '♥', 50, 11, 3)}
    <text x="122" y="30" text-anchor="middle" font-size="11" font-weight="800" fill="#f8f1d7">SOFT 17</text>
    <text x="122" y="45" text-anchor="middle" font-size="9" fill="#bbf7d0">S17 → STANDS</text>
    <rect x="174" y="18" width="70" height="36" rx="18" fill="rgba(22,163,74,0.28)" stroke="#4ade80" stroke-width="1.4"/>
    <text x="209" y="40" text-anchor="middle" font-size="11" font-weight="800" fill="#bbf7d0">STAND</text>
  </svg>`,

  soft17Hit: `<svg viewBox="0 0 260 72" class="guide-svg">
    ${miniCard('A', '♣', 14, 11, -3)}
    ${miniCard('6', '♥', 42, 11, 2)}
    <text x="98" y="41" text-anchor="middle" font-size="16" fill="#f59e0b" font-weight="800">+</text>
    ${miniCard('4', '♦', 114, 11, 4)}
    <text x="204" y="31" text-anchor="middle" font-size="11" font-weight="800" fill="#fde68a">H17 → HITS</text>
    <text x="204" y="47" text-anchor="middle" font-size="9.5" fill="#fca5a5">Dealer hits A+6</text>
  </svg>`,

  enhc: `<svg viewBox="0 0 260 72" class="guide-svg">
    ${miniCard('10', '♠', 20, 11, 0)}
    <rect x="66" y="11" width="36" height="50" rx="4" fill="none" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="4 3"/>
    <text x="84" y="40" text-anchor="middle" font-size="16" font-weight="800" fill="#f59e0b">?</text>
    <text x="180" y="29" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fde68a">NO HOLE CARD</text>
    <text x="180" y="43" text-anchor="middle" font-size="8.7" fill="#f8fafc">2nd card drawn AFTER you play.</text>
    <text x="180" y="55" text-anchor="middle" font-size="8.5" fill="#fca5a5">Avoid doubling vs 10 or A!</text>
  </svg>`,

  freebet: `<svg viewBox="0 0 260 72" class="guide-svg">
    ${miniCard('5', '♠', 10, 11, -3)}
    ${miniCard('6', '♥', 36, 11, 3)}
    ${miniChip('FREE', '#ca8a04', 94, 36, 16)}
    <text x="135" y="41" text-anchor="middle" font-size="13" fill="#e5c16a" font-weight="800">|</text>
    <rect x="148" y="16" width="102" height="40" rx="8" fill="rgba(234,179,8,0.18)" stroke="#eab308" stroke-width="1.2"/>
    <text x="199" y="33" text-anchor="middle" font-size="10.5" font-weight="900" fill="#fde047">DEALER 22</text>
    <text x="199" y="47" text-anchor="middle" font-size="9" font-weight="700" fill="#fef9c3">PUSHES HANDS</text>
  </svg>`,

  splitAces: `<svg viewBox="0 0 260 72" class="guide-svg">
    ${miniCard('A', '♠', 14, 11, -4)}
    ${miniCard('10', '♣', 38, 11, 4)}
    <text x="95" y="41" text-anchor="middle" font-size="11" fill="#e5c16a" font-weight="800">vs</text>
    ${miniCard('A', '♥', 114, 11, -4)}
    ${miniCard('8', '♦', 138, 11, 4)}
    <text x="215" y="31" text-anchor="middle" font-size="10" font-weight="800" fill="#f8f1d7">1 CARD EACH</text>
    <text x="215" y="45" text-anchor="middle" font-size="8.7" fill="#fde68a">Split A+10 = 21</text>
    <text x="215" y="57" text-anchor="middle" font-size="8.5" fill="#bbf7d0">(pays 1:1, not 3:2)</text>
  </svg>`,

  surrender: `<svg viewBox="0 0 260 72" class="guide-svg">
    ${miniCard('10', '♣', 14, 11, -3)}
    ${miniCard('6', '♠', 42, 11, 3)}
    <text x="96" y="41" text-anchor="middle" font-size="11" fill="#f8f1d7">vs</text>
    ${miniCard('10', '♥', 112, 11, 0)}
    <text x="166" y="41" text-anchor="middle" font-size="15" fill="#e5c16a" font-weight="800">→</text>
    ${miniChip('50%', '#b4232c', 202, 36, 16)}
    <text x="237" y="33" text-anchor="middle" font-size="9" font-weight="800" fill="#fde68a">BACK</text>
    <text x="237" y="46" text-anchor="middle" font-size="8.2" fill="#e2e8f0">e.g. $2.50</text>
  </svg>`,

  insurance: `<svg viewBox="0 0 260 72" class="guide-svg">
    ${miniCard('A', '♠', 14, 11, 0)}
    ${miniCard('?', '♠', 44, 11, 0, true)}
    <text x="108" y="31" text-anchor="middle" font-size="10" font-weight="800" fill="#fde68a">INSURANCE</text>
    <text x="108" y="45" text-anchor="middle" font-size="8.6" fill="#f8fafc">Half-bet side wager</text>
    <text x="108" y="57" text-anchor="middle" font-size="8.6" fill="#86efac">Pays 2:1 on Dealer BJ</text>
    ${miniChip('2:1', '#157347', 216, 36, 17)}
  </svg>`,

  doubleDown: `<svg viewBox="0 0 260 72" class="guide-svg">
    ${miniCard('5', '♦', 16, 11, -3)}
    ${miniCard('6', '♣', 44, 11, 2)}
    <g transform="translate(86,38) rotate(-90 18 25)">
      ${miniCard('10', '♠', 0, 0, 0)}
    </g>
    <text x="190" y="30" text-anchor="middle" font-size="10.5" font-weight="800" fill="#f8f1d7">DOUBLE = 2× BET</text>
    <text x="190" y="44" text-anchor="middle" font-size="8.8" fill="#fde68a">Exactly 1 final card</text>
    <text x="190" y="56" text-anchor="middle" font-size="8.3" fill="#bbf7d0">(dealt sideways at 90°)</text>
  </svg>`,

  shoeCut: `<svg viewBox="0 0 260 72" class="guide-svg">
    <rect x="20" y="18" width="120" height="36" rx="5" fill="#1e293b" stroke="#94a3b8" stroke-width="1.2"/>
    <rect x="22" y="20" width="88" height="32" rx="4" fill="#0f766e" opacity="0.8"/>
    <rect x="110" y="13" width="5" height="46" rx="2" fill="#facc15"/>
    <text x="66" y="40" text-anchor="middle" font-size="9.5" font-weight="800" fill="#fff">75% PLAYABLE</text>
    <text x="200" y="31" text-anchor="middle" font-size="10" font-weight="800" fill="#fde047">CUT CARD</text>
    <text x="200" y="45" text-anchor="middle" font-size="8.5" fill="#e2e8f0">Reshuffles cleanly</text>
    <text x="200" y="57" text-anchor="middle" font-size="8.5" fill="#e2e8f0">BETWEEN hands.</text>
  </svg>`
};

export const MODE_GUIDES = {
  vegas: {
    title: 'Vegas Strip Blackjack',
    tagline: 'The gold-standard 6-deck casino game with player-friendly S17 & Late Surrender.',
    diagram: DIAGRAMS.soft17Stand,
    diagramCaption: 'Dealer stands on Soft 17 (A+6), keeping the house edge very low.',
    bullets: [
      '<strong>6-Deck Shoe · 3:2 Blackjack:</strong> Natural Ace + 10/J/Q/K pays $15 on a $10 bet.',
      '<strong>Dealer Stands on All 17s (S17):</strong> Dealer stops at A+6 instead of chasing a higher hand.',
      '<strong>US Hole-Card Peek:</strong> Dealer checks underneath 10s & Aces before you double or split—protecting extra bets.',
      '<strong>DAS, RSA & Late Surrender:</strong> Double after splitting, resplit Aces up to 4 hands, or fold bad opening hands for 50% back.'
    ],
    tip: 'Best overall classic ruleset for learning and practicing optimal casino play.'
  },
  downtown: {
    title: 'Downtown Vegas (2-Deck Pitch)',
    tagline: 'Classic old-school double-deck feel—faster shuffles and H17 intensity.',
    diagram: DIAGRAMS.soft17Hit,
    diagramCaption: 'Dealer hits Soft 17 (A+6), turning weak 17s into stronger hands.',
    bullets: [
      '<strong>Only 2 Decks:</strong> Fewer cards in play means pairs and Aces cycle noticeably differently.',
      '<strong>Dealer Hits Soft 17 (H17):</strong> Adds ~0.22% to the house edge compared to S17.',
      '<strong>No Resplit Aces (No RSA):</strong> Split Aces receive exactly 1 card each and immediately stand.',
      '<strong>No Surrender:</strong> You must play out every 15 or 16 against a strong dealer upcard.'
    ],
    tip: 'Because there are only 2 decks, Downtown remains one of the lowest house-edge games in Vegas!'
  },
  atlantic: {
    title: 'Atlantic City Blackjack',
    tagline: 'Deep 8-deck shoe with S17, Late Surrender, and generous resplit rules.',
    diagram: DIAGRAMS.surrender,
    diagramCaption: 'Late Surrender refunds exact 50% ($2.50 on a $5 bet) after the dealer peeks.',
    bullets: [
      '<strong>8-Deck Shoe:</strong> Deepest shoe with cut card placed at ~75% penetration.',
      '<strong>S17 + 3:2 + US Peek:</strong> Dealer stands on Soft 17 and protects doubled/split bets against hidden Blackjack.',
      '<strong>Full Flexibility:</strong> Double on any 2 cards, Double After Split (DAS), and Resplit Aces (RSA) up to 4 hands.',
      '<strong>Late Surrender Enabled:</strong> Bail out of hard 16 vs Dealer 9/10/A to save half your wager.'
    ],
    tip: 'Surrender is a smart move against tough dealer upcards like 10 or Ace when holding hard 16.'
  },
  european: {
    title: 'European Blackjack (ENHC)',
    tagline: 'Dramatic No-Hole-Card rules played across Monte Carlo & European casinos.',
    diagram: DIAGRAMS.enhc,
    diagramCaption: 'The dealer does NOT draw a second card until after you finish every action.',
    bullets: [
      '<strong>No Hole Card (ENHC):</strong> If the dealer later flips a Natural Blackjack against a 10 or A, you lose <em>all</em> doubled & split bets too.',
      '<strong>Double on Hard 9, 10, or 11 Only:</strong> No doubling on soft hands or hard 8/12.',
      '<strong>No DAS, No RSA, No Surrender:</strong> Stricter classic European table rules.',
      '<strong>3:2 Blackjack Still Paid:</strong> Natural 21 still rewards full 3:2 payout.'
    ],
    tip: 'Strategy tip: In ENHC, avoid doubling 11 against a Dealer 10 or Ace, and never split 8s vs a Dealer 10/Ace.'
  },
  freebet: {
    title: 'Free Bet Blackjack',
    tagline: 'House buys your eligible Doubles & Splits—balanced by the famous Dealer 22 Push!',
    diagram: DIAGRAMS.freebet,
    diagramCaption: 'Gold FREE BET coins cost $0 real money, but Dealer 22 pushes active hands.',
    bullets: [
      '<strong>FREE Double Down:</strong> On any 2-card Hard 9, 10, or 11, the house matches your bet with a gold FREE coin. Win = you keep real + free profit!',
      '<strong>FREE Split:</strong> Split any pair (except 10s/J/Q/K) for free—up to 4 hands.',
      '<strong>Dealer 22 Pushes:</strong> If the dealer lands on exact 22, remaining non-busted player hands push (Natural Blackjacks are already paid!).',
      '<strong>H17 & 3:2:</strong> Dealer hits Soft 17, and Natural Blackjacks still pay full 3:2.'
    ],
    tip: 'Always take the Free Double on hard 9/10/11 and Free Split on pairs like 2s–9s (except 5s—Free Double 10 instead!).'
  },
  custom: {
    title: 'Custom Rules Builder',
    tagline: 'Mix and match decks, payouts, peek rules, side bets & hints to design your own casino table.',
    diagram: DIAGRAMS.blackjack32,
    diagramCaption: 'Watch the live House Edge % update as you toggle 3:2 vs 6:5, S17 vs H17, and more.',
    bullets: [
      '<strong>Decks:</strong> Switch from Single-Deck (1D) up to 8 Decks (8D).',
      '<strong>3:2 vs 6:5 Payout:</strong> Notice how 6:5 adds a whopping <strong>+1.39%</strong> house edge!',
      '<strong>Optional Side Bets:</strong> Enable <em>Perfect Pairs</em> (up to 25:1) and <em>21+3</em> poker combos (up to 100:1).',
      '<strong>Basic Strategy Hint:</strong> Toggle a subtle coach pill on the table to practice optimal decisions.'
    ],
    tip: 'Use Custom Rules to test how real casino rule changes shift the house edge.'
  }
};

export const ALL_SITUATIONS_GUIDE = [
  { title: 'Natural Blackjack (3:2)', diagram: DIAGRAMS.blackjack32, text: 'Initial 2 cards totaling 21 (Ace + 10/J/Q/K). Beats any 3-card 21 or split 21.' },
  { title: 'Double Down (90° Sideways Card)', diagram: DIAGRAMS.doubleDown, text: 'Double your bet on opening 2 cards to draw 1 final card and auto-stand. If low on chips, authentic "Double for Less" lets you go all-in.' },
  { title: 'Split Aces Quirks', diagram: DIAGRAMS.splitAces, text: 'Split Aces receive 1 card each and auto-stand. An Ace + 10 after splitting counts as 21 (1:1), never a 3:2 Natural Blackjack.' },
  { title: 'Insurance & Even Money', diagram: DIAGRAMS.insurance, text: 'Offered when Dealer shows Ace. Costs half your bet and pays 2:1 if Dealer has Blackjack. With your own Natural, take Even Money for a guaranteed 1:1 win.' },
  { title: 'Late Surrender (Exact 50%)', diagram: DIAGRAMS.surrender, text: 'Give up a poor starting hand after Dealer peeks for Blackjack and reclaim half your bet (even exact $2.50 on $5 bets!).' },
  { title: 'Soft 17: Stand (S17) vs Hit (H17)', diagram: DIAGRAMS.soft17Hit, text: 'A Soft 17 contains an Ace counted as 11 (A+6). S17 tables make Dealer stand; H17 tables force Dealer to hit.' },
  { title: 'Shoe & Cut Card', diagram: DIAGRAMS.shoeCut, text: 'Every shoe burns 1 card off the top and places a yellow Cut Card near 75% depth. Shuffles happen cleanly between hands.' }
];
