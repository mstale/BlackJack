import { RANKS, SUITS } from './constants.js';

function defaultRandomInt(maxExclusive) {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    const limit = Math.floor(0xffffffff / maxExclusive) * maxExclusive;
    let val = 0;
    do {
      globalThis.crypto.getRandomValues(arr);
      val = arr[0];
    } while (val >= limit);
    return val % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

export function makeCard(rank, suit, deckIndex = 0, serial = 0) {
  return {
    id: `${rank}${suit}-${deckIndex}-${serial}`,
    rank,
    suit
  };
}

export function buildDeckSet(deckCount) {
  const cards = [];
  let serial = 0;
  for (let d = 0; d < deckCount; d++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        cards.push(makeCard(rank, suit, d, serial++));
      }
    }
  }
  return cards;
}

export class Shoe {
  constructor(deckCount = 6, options = {}) {
    this.deckCount = deckCount;
    this.randomInt = options.randomInt || defaultRandomInt;
    this.presetCards = options.presetCards ? [...options.presetCards] : null;
    this.cards = [];
    this.totalCards = 0;
    this.burnedCard = null;
    this.cutCardRemaining = 0;
    this.needsShuffle = false;
    this.shuffle();
  }

  setDeckCount(deckCount) {
    if (this.deckCount !== deckCount) {
      this.deckCount = deckCount;
      this.shuffle();
    }
  }

  shuffle() {
    if (this.presetCards) {
      this.cards = this.presetCards.map((c, idx) => ({
        id: c.id || `${c.rank}${c.suit}-preset-${idx}`,
        rank: c.rank,
        suit: c.suit
      }));
      this.totalCards = this.cards.length;
      this.burnedCard = null;
      this.cutCardRemaining = 0;
      this.needsShuffle = false;
      return;
    }

    const deck = buildDeckSet(this.deckCount);
    // Cryptographically fair Fisher-Yates shuffle
    for (let i = deck.length - 1; i > 0; i--) {
      const j = this.randomInt(i + 1);
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
    this.cards = deck;
    this.totalCards = deck.length;

    // Authentic casino burn card off the top of every fresh shoe
    this.burnedCard = this.cards.shift() || null;

    // Cut card placement (~75% penetration on 4-8 decks, ~62% on 1-2 decks)
    const remainingRatio = this.deckCount >= 4 ? 0.25 : 0.38;
    this.cutCardRemaining = Math.max(10, Math.floor(this.totalCards * remainingRatio));
    this.needsShuffle = false;
  }

  get remaining() {
    return this.cards.length;
  }

  get dealtCount() {
    return Math.max(0, this.totalCards - this.cards.length);
  }

  get penetrationRatio() {
    if (this.totalCards === 0) return 0;
    return this.dealtCount / this.totalCards;
  }

  draw() {
    if (this.cards.length === 0) {
      // Emergency safeguard (e.g., if a very deep single-deck hand runs dry)
      this.shuffle();
    }
    const card = this.cards.shift();
    if (this.cards.length <= this.cutCardRemaining) {
      this.needsShuffle = true;
    }
    return card;
  }

  checkAndShuffleIfNeeded() {
    if (this.needsShuffle || this.cards.length < 16) {
      this.shuffle();
      return true;
    }
    return false;
  }
}
