import test from 'node:test';
import assert from 'node:assert/strict';
import { getModeById, formatMoney } from '../js/engine/constants.js';
import { Shoe } from '../js/engine/shoe.js';
import { evaluateHand, evaluatePerfectPairs, evaluate21Plus3, estimateHouseEdge } from '../js/engine/evaluator.js';
import { BlackjackGame, PHASES } from '../js/engine/game.js';

function riggedShoe(specs) {
  const presetCards = specs.map((s, i) => {
    const suit = s.slice(-1);
    const rank = s.slice(0, -1);
    return { rank, suit, id: `${rank}${suit}-${i}` };
  });
  return new Shoe(6, { presetCards });
}

test('formatMoney handles exact dollars and $0.50 cents cleanly', () => {
  assert.equal(formatMoney(100000), '$1,000');
  assert.equal(formatMoney(100250), '$1,002.50');
  assert.equal(formatMoney(250), '$2.50');
  assert.equal(formatMoney(-550), '-$5.50');
});

test('evaluateHand calculates Soft/Hard Aces and never counts split 21 as Natural', () => {
  const nat = evaluateHand([{ rank: 'A', suit: 'S' }, { rank: 'K', suit: 'D' }]);
  assert.equal(nat.total, 21);
  assert.equal(nat.isNaturalBlackjack, true);
  assert.equal(nat.displayLabel, 'BJ');

  const split21 = evaluateHand([{ rank: 'A', suit: 'S' }, { rank: '10', suit: 'D' }], { isSplitHand: true });
  assert.equal(split21.total, 21);
  assert.equal(split21.isNaturalBlackjack, false);

  const soft17 = evaluateHand([{ rank: 'A', suit: 'C' }, { rank: '6', suit: 'H' }]);
  assert.equal(soft17.total, 17);
  assert.equal(soft17.isSoft, true);
  assert.equal(soft17.displayLabel, '7 / 17');

  const multiAce = evaluateHand([{ rank: 'A', suit: 'C' }, { rank: 'A', suit: 'D' }, { rank: '9', suit: 'S' }]);
  assert.equal(multiAce.total, 21);
  assert.equal(multiAce.isSoft, true);
});

test('Natural Blackjack pays 3:2 exact cents ($5 -> $7.50 profit) and 6:5 pays $6 profit', () => {
  const vegas = getModeById('vegas').rules;
  const g1 = new BlackjackGame(vegas, {
    bankrollCents: 10000,
    shoe: riggedShoe(['AS', '10C', 'KD', '7H'])
  });
  const s1 = g1.startRound(500);
  assert.equal(s1.phase, PHASES.ROUND_OVER);
  assert.equal(s1.playerHands[0].outcome, 'BLACKJACK');
  assert.equal(s1.playerHands[0].netDeltaCents, 750);
  assert.equal(s1.bankrollCents, 10750);

  const g2 = new BlackjackGame({ ...vegas, blackjackPayout: 1.2 }, {
    bankrollCents: 10000,
    shoe: riggedShoe(['AS', '10C', 'KD', '7H'])
  });
  const s2 = g2.startRound(500);
  assert.equal(s2.playerHands[0].netDeltaCents, 600);
  assert.equal(s2.bankrollCents, 10600);
});

test('Late Surrender returns exact 50% ($5 bet -> $2.50 returned)', () => {
  const g = new BlackjackGame(getModeById('vegas').rules, {
    bankrollCents: 10000,
    shoe: riggedShoe(['10S', '10C', '6D', '7H'])
  });
  g.startRound(500);
  const snap = g.surrender();
  assert.equal(snap.phase, PHASES.ROUND_OVER);
  assert.equal(snap.playerHands[0].outcome, 'SURRENDER');
  assert.equal(snap.playerHands[0].payoutCreditCents, 250);
  assert.equal(snap.bankrollCents, 9750);
});

test('Insurance pays 2:1 when Dealer peeks Blackjack, and loses when Dealer does not', () => {
  // Dealer has A + K
  const gWin = new BlackjackGame(getModeById('vegas').rules, {
    bankrollCents: 10000,
    shoe: riggedShoe(['10S', 'AC', '9D', 'KH'])
  });
  const offer = gWin.startRound(1000);
  assert.equal(offer.phase, PHASES.INSURANCE_PROMPT);
  assert.equal(offer.insuranceOfferedEvenMoney, false);
  const end = gWin.respondInsurance(true);
  assert.equal(end.phase, PHASES.ROUND_OVER);
  assert.equal(end.insuranceOutcome, 'WIN');
  assert.equal(end.bankrollCents, 10000); // break even on main bet + insurance 2:1

  // Dealer has A + 8
  const gLose = new BlackjackGame(getModeById('vegas').rules, {
    bankrollCents: 10000,
    shoe: riggedShoe(['10S', 'AC', '9D', '8H'])
  });
  gLose.startRound(1000);
  const after = gLose.respondInsurance(true);
  assert.equal(after.phase, PHASES.PLAYER_TURN);
  assert.equal(after.insuranceOutcome, 'LOSE');
  assert.equal(after.bankrollCents, 8500); // 1000 main + 500 lost insurance
});

test('Even Money offers guaranteed 1:1 payout when Player Natural faces Dealer Ace', () => {
  const g = new BlackjackGame(getModeById('vegas').rules, {
    bankrollCents: 10000,
    shoe: riggedShoe(['AS', 'AC', 'KD', 'QH'])
  });
  const offer = g.startRound(1000);
  assert.equal(offer.phase, PHASES.INSURANCE_PROMPT);
  assert.equal(offer.insuranceOfferedEvenMoney, true);
  const taken = g.respondInsurance(true);
  assert.equal(taken.phase, PHASES.ROUND_OVER);
  assert.equal(taken.bankrollCents, 11000);

  // Declining Even Money against A+Q results in Push
  const g2 = new BlackjackGame(getModeById('vegas').rules, {
    bankrollCents: 10000,
    shoe: riggedShoe(['AS', 'AC', 'KD', 'QH'])
  });
  g2.startRound(1000);
  const declined = g2.respondInsurance(false);
  assert.equal(declined.phase, PHASES.ROUND_OVER);
  assert.equal(declined.playerHands[0].outcome, 'PUSH');
  assert.equal(declined.bankrollCents, 10000);
});

test('US Peek protects player from doubling against Dealer 10+A; ENHC exposes doubled bet', () => {
  // US Peek: immediate loss of ONLY original bet ($10)
  const gUS = new BlackjackGame(getModeById('vegas').rules, {
    bankrollCents: 10000,
    shoe: riggedShoe(['5S', '10C', '6D', 'AH'])
  });
  const sUS = gUS.startRound(1000);
  assert.equal(sUS.phase, PHASES.ROUND_OVER);
  assert.equal(sUS.bankrollCents, 9000);

  // ENHC: Dealer takes only 10C initially, Player doubles to $20, gets 9H (20), Dealer draws AH -> BJ sweeps $20!
  const gEU = new BlackjackGame(getModeById('european').rules, {
    bankrollCents: 10000,
    shoe: riggedShoe(['5S', '10C', '6D', '9H', 'AH'])
  });
  const sEU1 = gEU.startRound(1000);
  assert.equal(sEU1.phase, PHASES.PLAYER_TURN);
  assert.equal(sEU1.dealerCards.length, 1);
  const sEU2 = gEU.doubleDown();
  assert.equal(sEU2.phase, PHASES.ROUND_OVER);
  assert.equal(sEU2.playerHands[0].realBetCents, 2000);
  assert.equal(sEU2.playerHands[0].outcome, 'LOSE');
  assert.equal(sEU2.bankrollCents, 8000);
});

test('Split Aces: 1 card auto-stand, A+10 pays 1:1 (not 3:2), RSA supported when enabled', () => {
  // Vegas has RSA: A+A -> split -> gets A (pause for RSA!) -> split -> 3 hands -> finishes with 10s paying 1:1
  const gRSA = new BlackjackGame(getModeById('vegas').rules, {
    bankrollCents: 10000,
    shoe: riggedShoe(['AS', '7C', 'AH', '10D', 'AD', '10S', '9H', '8C'])
  });
  gRSA.startRound(1000);
  const afterSplit1 = gRSA.split();
  assert.equal(afterSplit1.phase, PHASES.PLAYER_TURN);
  assert.equal(afterSplit1.legalActions.hit, false);
  assert.equal(afterSplit1.legalActions.split, true); // RSA allowed!
  const end = gRSA.split(); // Splits to 3 Aces: draws 10S (21), 9H (20), 8C (19); Dealer has 17
  assert.equal(end.phase, PHASES.ROUND_OVER);
  assert.equal(end.playerHands.length, 3);
  assert.equal(end.playerHands[0].eval.isNaturalBlackjack, false);
  assert.equal(end.playerHands[0].outcome, 'WIN');
  assert.equal(end.playerHands[0].netDeltaCents, 1000); // 1:1, NOT 1500 (3:2)
  assert.equal(end.bankrollCents, 13000);

  // Downtown has No RSA: split Aces receive 1 card each and auto-stand immediately
  const gNoRSA = new BlackjackGame(getModeById('downtown').rules, {
    bankrollCents: 10000,
    shoe: riggedShoe(['AS', '7C', 'AH', '10D', 'AD', '10S'])
  });
  gNoRSA.startRound(1000);
  const endNoRSA = gNoRSA.split();
  assert.equal(endNoRSA.phase, PHASES.ROUND_OVER);
  assert.equal(endNoRSA.playerHands.length, 2);
});

test('S17 stands on Soft 17 while H17 hits Soft 17', () => {
  // Dealer has A+6 = Soft 17, next card is 3 -> 20 under H17
  const gS17 = new BlackjackGame(getModeById('vegas').rules, {
    bankrollCents: 10000,
    shoe: riggedShoe(['10S', 'AC', '9D', '6H', '3S'])
  });
  const offerS17 = gS17.startRound(1000);
  assert.equal(offerS17.phase, PHASES.INSURANCE_PROMPT);
  gS17.respondInsurance(false);
  const sS17 = gS17.stand();
  assert.equal(sS17.dealerEval.total, 17);
  assert.equal(sS17.playerHands[0].outcome, 'WIN'); // 19 beats 17

  const gH17 = new BlackjackGame(getModeById('downtown').rules, {
    bankrollCents: 10000,
    shoe: riggedShoe(['10S', 'AC', '9D', '6H', '3S'])
  });
  gH17.startRound(1000);
  gH17.respondInsurance(false);
  const sH17 = gH17.stand();
  assert.equal(sH17.dealerEval.total, 20);
  assert.equal(sH17.playerHands[0].outcome, 'LOSE'); // 19 loses to 20
});

test('Double for Less uses remaining bankroll when < 1x bet', () => {
  const g = new BlackjackGame(getModeById('vegas').rules, {
    bankrollCents: 1500, // Bet $10, only $5 left
    shoe: riggedShoe(['5S', '6C', '6D', '10H', '10S', '8D'])
  });
  const start = g.startRound(1000);
  assert.equal(start.legalActions.double, true);
  assert.equal(start.legalActions.doubleForLess, true);
  const end = g.doubleDown();
  assert.equal(end.playerHands[0].realBetCents, 1500);
  assert.equal(end.playerHands[0].outcome, 'WIN'); // 21 beats Dealer 16+8=24 bust
  assert.equal(end.bankrollCents, 3000);
});

test('Free Bet Blackjack: free double costs $0 and Dealer 22 pushes active hand', () => {
  const fbRules = getModeById('freebet').rules;
  // Player gets 5+6=11 vs Dealer 10+6=16; player free-doubles (9C -> 20); Dealer draws 6D -> 22 PUSH!
  const gPush = new BlackjackGame(fbRules, {
    bankrollCents: 10000,
    shoe: riggedShoe(['5S', '10C', '6D', '6H', '9C', '6S'])
  });
  const s1 = gPush.startRound(1000);
  assert.equal(s1.legalActions.isFreeDouble, true);
  const s2 = gPush.doubleDown();
  assert.equal(s2.playerHands[0].freeBetCents, 1000);
  assert.equal(s2.playerHands[0].realBetCents, 1000);
  assert.equal(s2.playerHands[0].outcome, 'PUSH_22');
  assert.equal(s2.bankrollCents, 10000);

  // When Dealer ends on 19 instead, free double pays real + free profit ($20 profit -> $12,000 total)
  const gWin = new BlackjackGame(fbRules, {
    bankrollCents: 10000,
    shoe: riggedShoe(['5S', '10C', '6D', '9H', '9C'])
  });
  gWin.startRound(1000);
  const sWin = gWin.doubleDown();
  assert.equal(sWin.playerHands[0].outcome, 'WIN');
  assert.equal(sWin.playerHands[0].netDeltaCents, 2000);
  assert.equal(sWin.bankrollCents, 12000);
});

test('Side Bets Perfect Pairs and 21+3 evaluate accurate poker payouts', () => {
  assert.equal(evaluatePerfectPairs({ rank: 'K', suit: 'S' }, { rank: 'K', suit: 'S' }).multiplier, 25);
  assert.equal(evaluatePerfectPairs({ rank: 'K', suit: 'H' }, { rank: 'K', suit: 'D' }).multiplier, 12);
  assert.equal(evaluatePerfectPairs({ rank: 'K', suit: 'S' }, { rank: 'K', suit: 'H' }).multiplier, 6);

  assert.equal(evaluate21Plus3({ rank: 'A', suit: 'H' }, { rank: 'A', suit: 'H' }, { rank: 'A', suit: 'H' }).multiplier, 100);
  assert.equal(evaluate21Plus3({ rank: '5', suit: 'D' }, { rank: '6', suit: 'D' }, { rank: '7', suit: 'D' }).multiplier, 40);
  assert.equal(evaluate21Plus3({ rank: 'Q', suit: 'S' }, { rank: 'K', suit: 'H' }, { rank: 'A', suit: 'D' }).multiplier, 10);
  assert.equal(evaluate21Plus3({ rank: '2', suit: 'C' }, { rank: '7', suit: 'C' }, { rank: 'K', suit: 'C' }).multiplier, 5);
});

test('Shoe cut card triggers reshuffle between hands', () => {
  const shoe = new Shoe(2);
  assert.equal(shoe.totalCards, 104);
  assert.ok(shoe.burnedCard !== null);
  let drewUntilFlag = false;
  while (shoe.remaining > 0) {
    shoe.draw();
    if (shoe.needsShuffle) {
      drewUntilFlag = true;
      break;
    }
  }
  assert.equal(drewUntilFlag, true);
  assert.equal(shoe.checkAndShuffleIfNeeded(), true);
  assert.equal(shoe.needsShuffle, false);
});

test('House Edge estimator responds sensibly to rule tweaks', () => {
  const vegas = estimateHouseEdge(getModeById('vegas').rules);
  const bad65 = estimateHouseEdge({ ...getModeById('vegas').rules, blackjackPayout: 1.2 });
  assert.ok(vegas < 0.6);
  assert.ok(bad65 > vegas + 1.2);
});
