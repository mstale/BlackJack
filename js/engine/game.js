import { STARTING_BANKROLL_CENTS } from './constants.js';
import { Shoe } from './shoe.js';
import {
  canCardsSplit,
  cardPointValue,
  evaluate21Plus3,
  evaluateHand,
  evaluatePerfectPairs,
  getBasicStrategyHint,
  isTenValueCard
} from './evaluator.js';

export const PHASES = {
  BETTING: 'BETTING',
  INSURANCE_PROMPT: 'INSURANCE_PROMPT',
  PLAYER_TURN: 'PLAYER_TURN',
  DEALER_TURN: 'DEALER_TURN',
  ROUND_OVER: 'ROUND_OVER'
};

export class BlackjackGame {
  constructor(rules, options = {}) {
    this.rules = { ...rules };
    this.shoe = options.shoe || new Shoe(this.rules.decks, options.shoeOptions || {});
    this.bankrollCents = options.bankrollCents ?? STARTING_BANKROLL_CENTS;
    this.phase = PHASES.BETTING;
    this.dealerCards = [];
    this.dealerHoleHidden = false;
    this.playerHands = [];
    this.activeHandIndex = 0;
    this.mainBetCents = 0;
    this.insuranceBetCents = 0;
    this.insuranceOfferedEvenMoney = false;
    this.insuranceOutcome = null; // null | 'WIN' | 'LOSE' | 'EVEN_MONEY' | 'DECLINED'
    this.sideBets = {
      perfectPairsCents: 0,
      twentyOnePlusThreeCents: 0
    };
    this.sideBetResults = null;
    this.roundSummary = null;
    this.lastEvent = null;
    this.didShuffleBeforeDeal = false;
  }

  updateRules(newRules) {
    this.rules = { ...newRules };
    this.shoe.setDeckCount(this.rules.decks);
  }

  setBankroll(cents) {
    this.bankrollCents = Math.max(0, Math.round(cents));
  }

  createPlayerHand(cards, realBetCents, opts = {}) {
    return {
      cards: [...cards],
      realBetCents,
      freeBetCents: opts.freeBetCents || 0,
      isSplitHand: Boolean(opts.isSplitHand),
      isFromSplitAces: Boolean(opts.isFromSplitAces),
      isDoubled: false,
      isDoubleSideways: false,
      isSurrendered: false,
      isStood: false,
      outcome: null,         // 'BLACKJACK' | 'WIN' | 'PUSH' | 'PUSH_22' | 'LOSE' | 'BUST' | 'SURRENDER' | 'EVEN_MONEY'
      payoutCreditCents: 0,
      netDeltaCents: 0
    };
  }

  getActiveHand() {
    return this.playerHands[this.activeHandIndex] || null;
  }

  getDealerEvaluation(respectHidden = true) {
    if (respectHidden && this.dealerHoleHidden && this.dealerCards.length >= 2) {
      return evaluateHand([this.dealerCards[0]]);
    }
    return evaluateHand(this.dealerCards);
  }

  isFreeDoubleEligible(hand) {
    if (!this.rules.freeBet) return false;
    if (hand.cards.length !== 2) return false;
    if (hand.isFromSplitAces) return false;
    const ev = evaluateHand(hand.cards, { isSplitHand: hand.isSplitHand });
    return !ev.isSoft && (ev.total === 9 || ev.total === 10 || ev.total === 11);
  }

  isFreeSplitEligible(hand) {
    if (!this.rules.freeBet) return false;
    if (hand.cards.length !== 2) return false;
    if (this.playerHands.length >= this.rules.maxHands) return false;
    if (!canCardsSplit(hand.cards[0], hand.cards[1], this.rules.splitSameValue)) return false;
    // Free Bet Blackjack splits are free on ALL pairs EXCEPT 10-value cards
    return !isTenValueCard(hand.cards[0]);
  }

  canDoubleOnHand(hand) {
    if (!hand || hand.cards.length !== 2) return false;
    if (hand.isDoubled || hand.isSurrendered || hand.isStood) return false;
    if (hand.isFromSplitAces) return false;
    if (hand.isSplitHand && !this.rules.doubleAfterSplit) return false;

    const ev = evaluateHand(hand.cards, { isSplitHand: hand.isSplitHand });
    if (ev.isBust || ev.total === 21) return false;

    if (this.rules.doubleRule === '9-11') {
      if (ev.isSoft || ev.total < 9 || ev.total > 11) return false;
    } else if (this.rules.doubleRule === '10-11') {
      if (ev.isSoft || ev.total < 10 || ev.total > 11) return false;
    }

    // Free Double costs $0 real bankroll
    if (this.isFreeDoubleEligible(hand)) return true;

    // Normal Double or casino "Double for Less" (if player has > $0 left)
    return this.bankrollCents > 0;
  }

  canSplitOnHand(hand) {
    if (!hand || hand.cards.length !== 2) return false;
    if (hand.isDoubled || hand.isSurrendered || hand.isStood) return false;
    if (this.playerHands.length >= this.rules.maxHands) return false;
    if (!canCardsSplit(hand.cards[0], hand.cards[1], this.rules.splitSameValue)) return false;
    if (hand.isFromSplitAces && !this.rules.resplitAces) return false;

    // Free Split costs $0 real bankroll
    if (this.isFreeSplitEligible(hand)) return true;

    return this.bankrollCents >= hand.realBetCents;
  }

  getLegalActions() {
    if (this.phase !== PHASES.PLAYER_TURN) return null;
    const hand = this.getActiveHand();
    if (!hand) return null;
    const ev = evaluateHand(hand.cards, { isSplitHand: hand.isSplitHand });

    // Split Aces edge case: only RSA (Split) or Stand is ever allowed when A+A lands on a split Ace
    if (hand.isFromSplitAces) {
      const canResplitA = this.rules.resplitAces
        && hand.cards.length === 2
        && hand.cards[0].rank === 'A'
        && hand.cards[1].rank === 'A'
        && this.playerHands.length < this.rules.maxHands
        && (this.isFreeSplitEligible(hand) || this.bankrollCents >= hand.realBetCents);
      return {
        hit: false,
        stand: true,
        double: false,
        doubleForLess: false,
        isFreeDouble: false,
        split: canResplitA,
        isFreeSplit: canResplitA && this.isFreeSplitEligible(hand),
        surrender: false
      };
    }

    const canDouble = this.canDoubleOnHand(hand);
    const isFreeDouble = canDouble && this.isFreeDoubleEligible(hand);
    const doubleForLess = canDouble && !isFreeDouble && this.bankrollCents < hand.realBetCents;
    const canSplit = this.canSplitOnHand(hand);
    const isFreeSplit = canSplit && this.isFreeSplitEligible(hand);
    const canSurrender = this.rules.surrender === 'late'
      && hand.cards.length === 2
      && !hand.isSplitHand
      && !hand.isDoubled
      && !ev.isNaturalBlackjack;

    return {
      hit: !ev.isBust && ev.total < 21,
      stand: true,
      double: canDouble,
      doubleForLess,
      isFreeDouble,
      split: canSplit,
      isFreeSplit,
      surrender: canSurrender
    };
  }

  getStrategyHint() {
    if (this.phase !== PHASES.PLAYER_TURN) return null;
    const hand = this.getActiveHand();
    const legal = this.getLegalActions();
    if (!hand || !legal || !this.dealerCards[0]) return null;
    return getBasicStrategyHint(hand, this.dealerCards[0], legal, this.rules);
  }

  startRound(mainBetCents, sideBets = {}) {
    if (this.phase !== PHASES.BETTING && this.phase !== PHASES.ROUND_OVER) {
      throw new Error(`Cannot start round during phase ${this.phase}`);
    }
    const bet = Math.round(mainBetCents);
    const pp = this.rules.sideBetsEnabled ? Math.round(sideBets.perfectPairsCents || 0) : 0;
    const p3 = this.rules.sideBetsEnabled ? Math.round(sideBets.twentyOnePlusThreeCents || 0) : 0;
    const totalStake = bet + pp + p3;
    if (bet <= 0) throw new Error('Bet must be positive.');
    if (totalStake > this.bankrollCents) throw new Error('Insufficient bankroll.');

    this.didShuffleBeforeDeal = this.shoe.checkAndShuffleIfNeeded();
    this.bankrollCents -= totalStake;
    this.mainBetCents = bet;
    this.sideBets = { perfectPairsCents: pp, twentyOnePlusThreeCents: p3 };
    this.sideBetResults = null;
    this.insuranceBetCents = 0;
    this.insuranceOfferedEvenMoney = false;
    this.insuranceOutcome = null;
    this.roundSummary = null;
    this.activeHandIndex = 0;

    // Authentic dealing order: Player 1, Dealer 1, Player 2, Dealer Hole (US Peek only)
    const p1 = this.shoe.draw();
    const d1 = this.shoe.draw();
    const p2 = this.shoe.draw();
    this.dealerCards = [d1];
    this.dealerHoleHidden = false;

    if (this.rules.holeCard) {
      const d2 = this.shoe.draw();
      this.dealerCards.push(d2);
      this.dealerHoleHidden = true;
    }

    this.playerHands = [this.createPlayerHand([p1, p2], bet)];

    // Resolve side bets immediately upon the initial deal
    this.resolveSideBets();

    const playerEv = evaluateHand(this.playerHands[0].cards);
    const up = this.dealerCards[0];

    // Dealer shows Ace: offer Even Money (if player Natural) or Insurance
    if (up.rank === 'A' && this.rules.allowInsurance) {
      const canAffordInsurance = this.bankrollCents >= Math.round(bet / 2);
      if (playerEv.isNaturalBlackjack || canAffordInsurance) {
        this.phase = PHASES.INSURANCE_PROMPT;
        this.insuranceOfferedEvenMoney = playerEv.isNaturalBlackjack;
        this.lastEvent = playerEv.isNaturalBlackjack ? 'EVEN_MONEY_OFFER' : 'INSURANCE_OFFER';
        return this.getSnapshot();
      }
    }

    // Continue past Insurance / Peek
    this.resolvePostInsurancePeek();
    return this.getSnapshot();
  }

  resolveSideBets() {
    const ppStake = this.sideBets.perfectPairsCents;
    const p3Stake = this.sideBets.twentyOnePlusThreeCents;
    if (ppStake <= 0 && p3Stake <= 0) return;

    const hand = this.playerHands[0];
    const results = { totalCreditCents: 0, totalNetCents: 0, perfectPairs: null, twentyOnePlusThree: null };

    if (ppStake > 0) {
      const res = evaluatePerfectPairs(hand.cards[0], hand.cards[1]);
      if (res.multiplier > 0) {
        const profit = ppStake * res.multiplier;
        const credit = ppStake + profit;
        this.bankrollCents += credit;
        results.totalCreditCents += credit;
        results.totalNetCents += profit;
        results.perfectPairs = { ...res, stakeCents: ppStake, profitCents: profit };
      } else {
        results.totalNetCents -= ppStake;
        results.perfectPairs = { name: null, multiplier: 0, stakeCents: ppStake, profitCents: -ppStake };
      }
    }

    if (p3Stake > 0) {
      const res = evaluate21Plus3(hand.cards[0], hand.cards[1], this.dealerCards[0]);
      if (res.multiplier > 0) {
        const profit = p3Stake * res.multiplier;
        const credit = p3Stake + profit;
        this.bankrollCents += credit;
        results.totalCreditCents += credit;
        results.totalNetCents += profit;
        results.twentyOnePlusThree = { ...res, stakeCents: p3Stake, profitCents: profit };
      } else {
        results.totalNetCents -= p3Stake;
        results.twentyOnePlusThree = { name: null, multiplier: 0, stakeCents: p3Stake, profitCents: -p3Stake };
      }
    }

    this.sideBetResults = results;
  }

  respondInsurance(takeIt) {
    if (this.phase !== PHASES.INSURANCE_PROMPT) {
      throw new Error('No insurance or even money prompt is active.');
    }

    const hand = this.playerHands[0];
    if (this.insuranceOfferedEvenMoney) {
      if (takeIt) {
        // Even Money = guaranteed 1:1 immediate payout before peek / hole card
        if (this.rules.holeCard) this.dealerHoleHidden = false;
        this.insuranceOutcome = 'EVEN_MONEY';
        hand.outcome = 'EVEN_MONEY';
        hand.payoutCreditCents = hand.realBetCents * 2;
        hand.netDeltaCents = hand.realBetCents;
        this.bankrollCents += hand.payoutCreditCents;
        this.phase = PHASES.ROUND_OVER;
        this.buildRoundSummary('Even Money paid 1:1');
        this.lastEvent = 'EVEN_MONEY_TAKEN';
        return this.getSnapshot();
      }
      this.insuranceOutcome = 'DECLINED';
    } else if (takeIt) {
      const insBet = Math.round(this.mainBetCents / 2);
      if (this.bankrollCents < insBet) {
        throw new Error('Insufficient bankroll for insurance.');
      }
      this.bankrollCents -= insBet;
      this.insuranceBetCents = insBet;
    } else {
      this.insuranceOutcome = 'DECLINED';
    }

    this.resolvePostInsurancePeek();
    return this.getSnapshot();
  }

  resolvePostInsurancePeek() {
    const hand = this.playerHands[0];
    const playerEv = evaluateHand(hand.cards);

    if (this.rules.holeCard) {
      const dealerEv = evaluateHand(this.dealerCards);
      // US Peek: Check for dealer Natural Blackjack immediately
      if (dealerEv.isNaturalBlackjack) {
        this.dealerHoleHidden = false;
        if (this.insuranceBetCents > 0) {
          this.bankrollCents += this.insuranceBetCents * 3; // return stake + 2:1 profit
          this.insuranceOutcome = 'WIN';
        }
        if (playerEv.isNaturalBlackjack) {
          hand.outcome = 'PUSH';
          hand.payoutCreditCents = hand.realBetCents;
          hand.netDeltaCents = 0;
          this.bankrollCents += hand.payoutCreditCents;
          this.buildRoundSummary('Mutual Blackjack · Push');
        } else {
          hand.outcome = 'LOSE';
          hand.payoutCreditCents = 0;
          hand.netDeltaCents = -hand.realBetCents;
          this.buildRoundSummary('Dealer Blackjack');
        }
        this.phase = PHASES.ROUND_OVER;
        this.lastEvent = 'DEALER_BLACKJACK';
        return;
      }

      // No dealer Blackjack — sweep any insurance wager
      if (this.insuranceBetCents > 0) {
        this.insuranceOutcome = 'LOSE';
      }

      // Player Natural Blackjack wins immediately!
      if (playerEv.isNaturalBlackjack) {
        this.dealerHoleHidden = false;
        const profit = Math.round(hand.realBetCents * this.rules.blackjackPayout);
        hand.outcome = 'BLACKJACK';
        hand.payoutCreditCents = hand.realBetCents + profit;
        hand.netDeltaCents = profit;
        this.bankrollCents += hand.payoutCreditCents;
        this.phase = PHASES.ROUND_OVER;
        this.buildRoundSummary(`Blackjack! Pays ${this.rules.blackjackPayout === 1.5 ? '3:2' : '6:5'}`);
        this.lastEvent = 'PLAYER_BLACKJACK';
        return;
      }

      this.phase = PHASES.PLAYER_TURN;
      this.lastEvent = 'PLAYER_TURN';
      return;
    }

    // European No Hole Card (ENHC)
    const up = this.dealerCards[0];
    if (playerEv.isNaturalBlackjack) {
      if (up.rank === 'A' || isTenValueCard(up)) {
        // Dealer draws 2nd card immediately to check for push vs win
        hand.isStood = true;
        this.runDealerTurnAndSettle();
      } else {
        // Dealer cannot make a Natural against 2–9
        const profit = Math.round(hand.realBetCents * this.rules.blackjackPayout);
        hand.outcome = 'BLACKJACK';
        hand.payoutCreditCents = hand.realBetCents + profit;
        hand.netDeltaCents = profit;
        this.bankrollCents += hand.payoutCreditCents;
        this.phase = PHASES.ROUND_OVER;
        this.buildRoundSummary(`Blackjack! Pays ${this.rules.blackjackPayout === 1.5 ? '3:2' : '6:5'}`);
        this.lastEvent = 'PLAYER_BLACKJACK';
      }
      return;
    }

    this.phase = PHASES.PLAYER_TURN;
    this.lastEvent = 'PLAYER_TURN';
  }

  hit() {
    const legal = this.getLegalActions();
    if (!legal || !legal.hit) throw new Error('Hit is not legal right now.');
    const hand = this.getActiveHand();
    hand.cards.push(this.shoe.draw());
    const ev = evaluateHand(hand.cards, { isSplitHand: hand.isSplitHand });
    this.lastEvent = 'HIT';
    if (ev.isBust || ev.total === 21) {
      hand.isStood = true;
      this.advanceHandOrDealer();
    }
    return this.getSnapshot();
  }

  stand() {
    const legal = this.getLegalActions();
    if (!legal || !legal.stand) throw new Error('Stand is not legal right now.');
    const hand = this.getActiveHand();
    hand.isStood = true;
    this.lastEvent = 'STAND';
    this.advanceHandOrDealer();
    return this.getSnapshot();
  }

  doubleDown() {
    const legal = this.getLegalActions();
    if (!legal || !legal.double) throw new Error('Double down is not legal right now.');
    const hand = this.getActiveHand();

    if (legal.isFreeDouble) {
      hand.freeBetCents += hand.realBetCents;
    } else {
      const addBet = Math.min(hand.realBetCents, this.bankrollCents);
      this.bankrollCents -= addBet;
      hand.realBetCents += addBet;
    }

    hand.isDoubled = true;
    hand.isDoubleSideways = Boolean(this.rules.sidewaysDouble);
    hand.cards.push(this.shoe.draw());
    hand.isStood = true;
    this.lastEvent = legal.isFreeDouble ? 'FREE_DOUBLE' : (legal.doubleForLess ? 'DOUBLE_FOR_LESS' : 'DOUBLE');
    this.advanceHandOrDealer();
    return this.getSnapshot();
  }

  split() {
    const legal = this.getLegalActions();
    if (!legal || !legal.split) throw new Error('Split is not legal right now.');
    const hand = this.getActiveHand();
    const isSplittingAces = hand.cards[0].rank === 'A';
    const isFree = legal.isFreeSplit;

    const secondCard = hand.cards.pop();
    const newHandBet = isFree ? 0 : hand.realBetCents;
    const newHandFree = isFree ? (hand.realBetCents || hand.freeBetCents) : 0;

    if (!isFree) {
      this.bankrollCents -= newHandBet;
    }

    hand.isSplitHand = true;
    hand.isFromSplitAces = isSplittingAces;

    const newHand = this.createPlayerHand([secondCard], newHandBet, {
      freeBetCents: newHandFree,
      isSplitHand: true,
      isFromSplitAces: isSplittingAces
    });

    // Sequential casino dealing: insert new hand right after current hand
    this.playerHands.splice(this.activeHandIndex + 1, 0, newHand);

    // Deal the 2nd card to the current hand first
    hand.cards.push(this.shoe.draw());
    this.lastEvent = isFree ? 'FREE_SPLIT' : 'SPLIT';

    if (isSplittingAces) {
      const canResplitHere = this.rules.resplitAces
        && hand.cards[0].rank === 'A'
        && hand.cards[1].rank === 'A'
        && this.playerHands.length < this.rules.maxHands
        && (this.isFreeSplitEligible(hand) || this.bankrollCents >= (hand.realBetCents || hand.freeBetCents));
      if (!canResplitHere) {
        hand.isStood = true;
        this.advanceHandOrDealer();
      }
      return this.getSnapshot();
    }

    const ev = evaluateHand(hand.cards, { isSplitHand: true });
    if (ev.total === 21) {
      hand.isStood = true;
      this.advanceHandOrDealer();
    }
    return this.getSnapshot();
  }

  surrender() {
    const legal = this.getLegalActions();
    if (!legal || !legal.surrender) throw new Error('Surrender is not legal right now.');
    const hand = this.getActiveHand();
    const refund = Math.round(hand.realBetCents / 2); // Exact cent math: $5 -> $2.50
    hand.isSurrendered = true;
    hand.isStood = true;
    hand.outcome = 'SURRENDER';
    hand.payoutCreditCents = refund;
    hand.netDeltaCents = refund - hand.realBetCents;
    this.bankrollCents += refund;
    this.lastEvent = 'SURRENDER';
    this.advanceHandOrDealer();
    return this.getSnapshot();
  }

  advanceHandOrDealer() {
    // Move to next hand needing cards/decisions
    while (this.activeHandIndex < this.playerHands.length - 1) {
      this.activeHandIndex += 1;
      const next = this.getActiveHand();
      if (next.cards.length === 1) {
        // Sequential casino deal: give this split hand its 2nd card now
        next.cards.push(this.shoe.draw());
      }
      if (next.isFromSplitAces) {
        const canResplit = this.rules.resplitAces
          && next.cards[0].rank === 'A'
          && next.cards[1].rank === 'A'
          && this.playerHands.length < this.rules.maxHands
          && (this.isFreeSplitEligible(next) || this.bankrollCents >= (next.realBetCents || next.freeBetCents));
        if (canResplit) {
          this.phase = PHASES.PLAYER_TURN;
          return;
        }
        next.isStood = true;
        continue;
      }
      const ev = evaluateHand(next.cards, { isSplitHand: next.isSplitHand });
      if (!next.isStood && !next.isSurrendered && !ev.isBust && ev.total < 21) {
        this.phase = PHASES.PLAYER_TURN;
        return;
      }
      next.isStood = true;
    }

    // All player hands finished — proceed to dealer reveal/draw & settle
    this.runDealerTurnAndSettle();
  }

  runDealerTurnAndSettle() {
    this.phase = PHASES.DEALER_TURN;
    this.dealerHoleHidden = false;

    const hasActiveNonBustedHand = this.playerHands.some((h) => {
      if (h.isSurrendered) return false;
      return !evaluateHand(h.cards, { isSplitHand: h.isSplitHand }).isBust;
    });

    // If ENHC and player busted all hands, still leave single upcard or draw? In casinos dealer only draws if active hands remain (unless Natural check needed for Insurance)
    if (!this.rules.holeCard && this.dealerCards.length === 1 && (hasActiveNonBustedHand || this.insuranceBetCents > 0)) {
      this.dealerCards.push(this.shoe.draw());
    }

    const dealerInitialEv = evaluateHand(this.dealerCards);

    // ENHC Insurance settlement once dealer's 2nd card is revealed
    if (!this.rules.holeCard && this.insuranceBetCents > 0 && this.insuranceOutcome === null) {
      if (dealerInitialEv.isNaturalBlackjack) {
        this.bankrollCents += this.insuranceBetCents * 3;
        this.insuranceOutcome = 'WIN';
      } else {
        this.insuranceOutcome = 'LOSE';
      }
    }

    // In ENHC, if dealer hits Natural Blackjack on the 2-card draw, dealer does not draw further
    const dealerIsNatural = dealerInitialEv.isNaturalBlackjack;
    const onlyPlayerNaturals = this.playerHands.every((h) => {
      if (h.isSurrendered) return true;
      const ev = evaluateHand(h.cards, { isSplitHand: h.isSplitHand });
      return ev.isBust || ev.isNaturalBlackjack;
    });

    if (hasActiveNonBustedHand && !dealerIsNatural && !onlyPlayerNaturals) {
      while (true) {
        const dEv = evaluateHand(this.dealerCards);
        const shouldHit = dEv.total < 17 || (dEv.total === 17 && dEv.isSoft && this.rules.hitSoft17);
        if (!shouldHit) break;
        this.dealerCards.push(this.shoe.draw());
      }
    }

    const finalDealerEv = evaluateHand(this.dealerCards);

    // Settle every player hand
    for (const hand of this.playerHands) {
      if (hand.isSurrendered) continue;

      const pEv = evaluateHand(hand.cards, { isSplitHand: hand.isSplitHand });
      if (pEv.isBust) {
        hand.outcome = 'BUST';
        hand.payoutCreditCents = 0;
        hand.netDeltaCents = -hand.realBetCents;
        continue;
      }

      if (pEv.isNaturalBlackjack) {
        if (dealerIsNatural) {
          hand.outcome = 'PUSH';
          hand.payoutCreditCents = hand.realBetCents;
          hand.netDeltaCents = 0;
        } else {
          const profit = Math.round(hand.realBetCents * this.rules.blackjackPayout);
          hand.outcome = 'BLACKJACK';
          hand.payoutCreditCents = hand.realBetCents + profit;
          hand.netDeltaCents = profit;
        }
        this.bankrollCents += hand.payoutCreditCents;
        continue;
      }

      if (dealerIsNatural) {
        // ENHC: Non-natural player hands (including doubled & split bets!) lose to dealer natural
        hand.outcome = 'LOSE';
        hand.payoutCreditCents = 0;
        hand.netDeltaCents = -hand.realBetCents;
        continue;
      }

      // Free Bet Blackjack rule: Dealer 22 pushes active non-natural hands
      if (this.rules.push22 && finalDealerEv.total === 22) {
        hand.outcome = 'PUSH_22';
        hand.payoutCreditCents = hand.realBetCents;
        hand.netDeltaCents = 0;
        this.bankrollCents += hand.payoutCreditCents;
        continue;
      }

      if (finalDealerEv.isBust || pEv.total > finalDealerEv.total) {
        const profit = hand.realBetCents + hand.freeBetCents;
        hand.outcome = 'WIN';
        hand.payoutCreditCents = hand.realBetCents + profit;
        hand.netDeltaCents = profit;
        this.bankrollCents += hand.payoutCreditCents;
      } else if (pEv.total === finalDealerEv.total) {
        hand.outcome = 'PUSH';
        hand.payoutCreditCents = hand.realBetCents;
        hand.netDeltaCents = 0;
        this.bankrollCents += hand.payoutCreditCents;
      } else {
        hand.outcome = 'LOSE';
        hand.payoutCreditCents = 0;
        hand.netDeltaCents = -hand.realBetCents;
      }
    }

    this.phase = PHASES.ROUND_OVER;
    this.buildRoundSummary();
    this.lastEvent = 'ROUND_OVER';
  }

  buildRoundSummary(overrideHeadline = null) {
    let netCents = this.playerHands.reduce((sum, h) => sum + h.netDeltaCents, 0);
    let insNetCents = 0;
    if (this.insuranceBetCents > 0) {
      insNetCents = this.insuranceOutcome === 'WIN' ? this.insuranceBetCents * 2 : -this.insuranceBetCents;
      netCents += insNetCents;
    }
    const sideNetCents = this.sideBetResults ? this.sideBetResults.totalNetCents : 0;
    netCents += sideNetCents;

    let headline = overrideHeadline;
    if (!headline) {
      if (this.playerHands.length === 1) {
        const o = this.playerHands[0].outcome;
        const dealerEv = evaluateHand(this.dealerCards);
        const labels = {
          BLACKJACK: `Blackjack!`,
          WIN: dealerEv.isBust ? 'Dealer Busts · You Win' : 'You Win',
          PUSH: 'Push · Bet Returned',
          PUSH_22: 'Dealer 22 · Push',
          LOSE: 'Dealer Wins',
          BUST: 'Bust',
          SURRENDER: 'Surrendered · Half Returned',
          EVEN_MONEY: 'Even Money · Paid 1:1'
        };
        headline = labels[o] || 'Round Complete';
      } else {
        headline = netCents > 0 ? 'Split Hands · Net Win' : (netCents < 0 ? 'Split Hands · Net Loss' : 'Split Hands · Even');
      }
    }

    this.roundSummary = {
      headline,
      netCents,
      insuranceNetCents: insNetCents,
      sideNetCents,
      dealerFinalTotal: evaluateHand(this.dealerCards).total,
      didPush22: this.playerHands.some((h) => h.outcome === 'PUSH_22')
    };
  }

  resetForBetting() {
    this.phase = PHASES.BETTING;
    this.dealerCards = [];
    this.dealerHoleHidden = false;
    this.playerHands = [];
    this.activeHandIndex = 0;
    this.insuranceBetCents = 0;
    this.insuranceOfferedEvenMoney = false;
    this.insuranceOutcome = null;
    this.sideBetResults = null;
    this.roundSummary = null;
    this.lastEvent = 'BETTING';
  }

  getSnapshot() {
    return {
      phase: this.phase,
      bankrollCents: this.bankrollCents,
      mainBetCents: this.mainBetCents,
      dealerCards: this.dealerCards.map((c) => ({ ...c })),
      dealerHoleHidden: this.dealerHoleHidden,
      dealerEval: this.getDealerEvaluation(true),
      playerHands: this.playerHands.map((h) => ({
        ...h,
        cards: h.cards.map((c) => ({ ...c })),
        eval: evaluateHand(h.cards, { isSplitHand: h.isSplitHand })
      })),
      activeHandIndex: this.activeHandIndex,
      legalActions: this.getLegalActions(),
      strategyHint: this.getStrategyHint(),
      insuranceBetCents: this.insuranceBetCents,
      insuranceOfferedEvenMoney: this.insuranceOfferedEvenMoney,
      insuranceOutcome: this.insuranceOutcome,
      sideBets: { ...this.sideBets },
      sideBetResults: this.sideBetResults,
      roundSummary: this.roundSummary,
      shoeRemaining: this.shoe.remaining,
      shoeTotal: this.shoe.totalCards,
      shoeNeedsShuffle: this.shoe.needsShuffle,
      didShuffleBeforeDeal: this.didShuffleBeforeDeal
    };
  }
}
