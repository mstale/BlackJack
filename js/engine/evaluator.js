import { RANK_NUMERIC_VALUE, RANK_ORDER } from './constants.js';

export function cardPointValue(card) {
  return RANK_NUMERIC_VALUE[card.rank];
}

export function isTenValueCard(card) {
  return cardPointValue(card) === 10;
}

export function evaluateHand(cards, { isSplitHand = false } = {}) {
  let sum = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.rank === 'A') {
      sum += 11;
      aces += 1;
    } else {
      sum += RANK_NUMERIC_VALUE[c.rank];
    }
  }
  const hardTotal = cards.reduce((acc, c) => acc + (c.rank === 'A' ? 1 : RANK_NUMERIC_VALUE[c.rank]), 0);
  let softAces = aces;
  while (sum > 21 && softAces > 0) {
    sum -= 10;
    softAces -= 1;
  }

  const isSoft = softAces > 0;
  const isBust = sum > 21;
  const isTwentyOne = sum === 21;
  const isNaturalBlackjack = !isSplitHand && cards.length === 2 && sum === 21;

  let displayLabel = String(sum);
  if (isNaturalBlackjack) {
    displayLabel = 'BJ';
  } else if (isSoft && sum < 21 && cards.length >= 2) {
    displayLabel = `${sum - 10} / ${sum}`;
  }

  return {
    total: sum,
    softTotal: isSoft ? sum : null,
    hardTotal,
    isSoft,
    isBust,
    isTwentyOne,
    isNaturalBlackjack,
    displayLabel
  };
}

export function canCardsSplit(c1, c2, splitSameValue = true) {
  if (!c1 || !c2) return false;
  if (splitSameValue) {
    return cardPointValue(c1) === cardPointValue(c2);
  }
  return c1.rank === c2.rank;
}

// Side Bet: Perfect Pairs (Mixed 6:1, Colored 12:1, Perfect 25:1)
export function evaluatePerfectPairs(c1, c2) {
  if (!c1 || !c2 || c1.rank !== c2.rank) {
    return { name: null, multiplier: 0 };
  }
  if (c1.suit === c2.suit) {
    return { name: 'Perfect Pair', multiplier: 25 };
  }
  const red = new Set(['H', 'D']);
  if (red.has(c1.suit) === red.has(c2.suit)) {
    return { name: 'Colored Pair', multiplier: 12 };
  }
  return { name: 'Mixed Pair', multiplier: 6 };
}

// Side Bet: 21+3 (player first 2 cards + dealer upcard)
export function evaluate21Plus3(c1, c2, dealerUp) {
  if (!c1 || !c2 || !dealerUp) return { name: null, multiplier: 0 };
  const trio = [c1, c2, dealerUp];
  const isFlush = trio[0].suit === trio[1].suit && trio[1].suit === trio[2].suit;
  const isTrips = trio[0].rank === trio[1].rank && trio[1].rank === trio[2].rank;

  // Check straight (Ace can be low 1 or high 14)
  const vals = trio.map((c) => RANK_ORDER[c.rank]).sort((a, b) => a - b);
  const lowStraight = (vals[1] === vals[0] + 1 && vals[2] === vals[1] + 1);
  const aceHighVals = trio.map((c) => (c.rank === 'A' ? 14 : RANK_ORDER[c.rank])).sort((a, b) => a - b);
  const highStraight = (aceHighVals[1] === aceHighVals[0] + 1 && aceHighVals[2] === aceHighVals[1] + 1);
  const isStraight = lowStraight || highStraight;

  if (isTrips && isFlush) return { name: 'Suited Trips', multiplier: 100 };
  if (isStraight && isFlush) return { name: 'Straight Flush', multiplier: 40 };
  if (isTrips) return { name: 'Three of a Kind', multiplier: 30 };
  if (isStraight) return { name: 'Straight', multiplier: 10 };
  if (isFlush) return { name: 'Flush', multiplier: 5 };
  return { name: null, multiplier: 0 };
}

// Estimate approximate house edge (%) for Mode Picker & Custom Rules Builder
export function estimateHouseEdge(rules) {
  let edge = 0.56; // Baseline 6D, S17, 3:2, DOA, DAS, no RSA, no Surrender

  // Deck count adjustment
  const deckAdj = { 1: -0.48, 2: -0.24, 4: -0.06, 6: 0.0, 8: 0.02 };
  edge += deckAdj[rules.decks] ?? 0;

  // Soft 17
  if (rules.hitSoft17) edge += 0.22;

  // Blackjack payout (3:2 vs 6:5)
  if (rules.blackjackPayout < 1.5) edge += 1.39;

  // Hole card (ENHC)
  if (!rules.holeCard) edge += 0.11;

  // Double down restrictions
  if (rules.doubleRule === '9-11') edge += 0.09;
  if (rules.doubleRule === '10-11') edge += 0.18;

  // Double after split
  if (!rules.doubleAfterSplit) edge += 0.14;

  // Resplit Aces
  if (rules.resplitAces) edge -= 0.08;

  // Late Surrender
  if (rules.surrender === 'late') edge -= 0.08;

  // Free Bet Blackjack rule offset (Push 22 ~ +6.8% vs Free Doubles/Splits ~ -6.2%)
  if (rules.freeBet && rules.push22) {
    edge = 1.04 + (rules.hitSoft17 ? 0.0 : -0.22) + (rules.blackjackPayout < 1.5 ? 1.39 : 0);
  }

  return Math.max(0.05, Number(edge.toFixed(2)));
}

// Rule-aware Basic Strategy Coach Hint
export function getBasicStrategyHint(hand, dealerUpcard, legalActions, rules) {
  if (!hand || !dealerUpcard || !legalActions) return null;
  const ev = evaluateHand(hand.cards, { isSplitHand: hand.isSplitHand });
  const up = dealerUpcard.rank === 'A' ? 11 : cardPointValue(dealerUpcard);
  const can = (a) => Boolean(legalActions[a]);

  // Special Free Bet free-double/free-split priority
  if (rules.freeBet) {
    if (can('split') && legalActions.isFreeSplit) {
      const r = hand.cards[0].rank;
      if (r !== '5') return 'SPLIT';
    }
    if (can('double') && legalActions.isFreeDouble) {
      return 'DOUBLE';
    }
  }

  // Late Surrender checks (first 2 cards)
  if (can('surrender') && !ev.isSoft) {
    if (ev.total === 16 && (up === 9 || up === 10 || up === 11)) return 'SURRENDER';
    if (ev.total === 15 && (up === 10 || (rules.hitSoft17 && up === 11))) return 'SURRENDER';
  }

  // Pairs
  if (can('split') && hand.cards.length === 2) {
    const pv = cardPointValue(hand.cards[0]);
    if (pv === 11 || pv === 8) return 'SPLIT';
    if (pv === 10 || pv === 5) {
      // Never split 10s or 5s in basic strategy
    } else if (pv === 9 && ![7, 10, 11].includes(up)) {
      return 'SPLIT';
    } else if (pv === 7 && up >= 2 && up <= 7) {
      return 'SPLIT';
    } else if (pv === 6 && ((rules.doubleAfterSplit && up >= 2 && up <= 6) || (up >= 3 && up <= 6))) {
      return 'SPLIT';
    } else if (pv === 4 && rules.doubleAfterSplit && (up === 5 || up === 6)) {
      return 'SPLIT';
    } else if ((pv === 2 || pv === 3) && ((rules.doubleAfterSplit && up >= 2 && up <= 7) || (up >= 4 && up <= 7))) {
      return 'SPLIT';
    }
  }

  // Soft Totals
  if (ev.isSoft) {
    if (ev.total >= 20) return 'STAND';
    if (ev.total === 19) {
      if (rules.hitSoft17 && up === 6 && can('double')) return 'DOUBLE';
      return 'STAND';
    }
    if (ev.total === 18) {
      if (up >= 2 && up <= 6 && can('double')) return 'DOUBLE';
      if (up >= 9) return 'HIT';
      return 'STAND';
    }
    if (ev.total === 17) {
      if (up >= 3 && up <= 6 && can('double')) return 'DOUBLE';
      return 'HIT';
    }
    if (ev.total === 15 || ev.total === 16) {
      if (up >= 4 && up <= 6 && can('double')) return 'DOUBLE';
      return 'HIT';
    }
    if (ev.total === 13 || ev.total === 14) {
      if ((up === 5 || up === 6) && can('double')) return 'DOUBLE';
      return 'HIT';
    }
    return 'HIT';
  }

  // Hard Totals
  const t = ev.total;
  if (t >= 17) return 'STAND';
  if (t >= 13 && t <= 16) return up >= 2 && up <= 6 ? 'STAND' : 'HIT';
  if (t === 12) return up >= 4 && up <= 6 ? 'STAND' : 'HIT';
  if (t === 11) {
    if (can('double') && (rules.holeCard || up < 11)) return 'DOUBLE';
    return 'HIT';
  }
  if (t === 10) {
    if (can('double') && up >= 2 && up <= 9) return 'DOUBLE';
    return 'HIT';
  }
  if (t === 9) {
    if (can('double') && up >= 3 && up <= 6) return 'DOUBLE';
    return 'HIT';
  }
  return 'HIT';
}
