import {
  GAME_MODES,
  REBUY_AMOUNT_CENTS,
  THEMES,
  VIP_ROOMS,
  formatMoney,
  getModeById,
  getRoomById,
  resolveActiveRules
} from '../engine/constants.js';
import { estimateHouseEdge, evaluateHand } from '../engine/evaluator.js';
import { BlackjackGame, PHASES } from '../engine/game.js';
import {
  renderCardBackSVG,
  renderCardFaceSVG,
  renderChipSVG,
  renderFreeBetCoinSVG
} from './cards-svg.js';
import { ALL_SITUATIONS_GUIDE, MODE_GUIDES } from './guides-svg.js';
import { audio } from './audio.js';
import { checkRoomUnlocks, loadAppState, saveAppState } from './storage.js';

const $ = (id) => document.getElementById(id);

const state = loadAppState();
audio.setEnabled(state.settings.sound);

let activeRoom = getRoomById(state.selectedRoom);
if (!state.unlockedRooms.includes(activeRoom.id)) {
  activeRoom = VIP_ROOMS[0];
  state.selectedRoom = activeRoom.id;
}

let activeRules = resolveActiveRules(state.selectedMode, state.customRules, {
  sideBetsEnabled: state.settings.sideBetsEnabled,
  sidewaysDouble: state.settings.sidewaysDouble
});

const game = new BlackjackGame(activeRules, {
  bankrollCents: state.bankrollCents
});

let pendingBetCents = clampInitialBet();
let pendingSidePP = 0;
let pendingSideP3 = 0;
let visibleDealerCards = [];
let visiblePlayerHands = [];
let faceUpCardIds = new Set();
let isAnimating = false;
let animToken = 0;
let displayBankrollCents = state.bankrollCents;
let currentGuideModeId = state.selectedMode;
let toastTimer = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function getDealTimings(paceVal = state.settings.dealPace ?? 32) {
  const pace = Math.max(1, Math.min(100, Number(paceVal) || 32));
  const t = (100 - pace) / 99; // 1.0 = slowest, 0.0 = fastest
  const flightMs = Math.round(320 + t * 760);      // 1080ms slowest -> ~840ms @ 32 -> 320ms brisk
  const flipMs = Math.round(flightMs * 0.62);      // Rolling 3D flip overlaps final deceleration
  const cadenceMs = Math.round(210 + t * 560);     // Slight human-dealer overlap during initial deal
  const settleMs = Math.round(65 + t * 185);       // Brief beat before hole card reveal
  return {
    pace,
    flightMs,
    slideMs: flightMs,
    flipStartMs: Math.round(flightMs * 0.46),
    flipMs,
    cadenceMs,
    settleMs
  };
}

function describeDealPace(paceVal) {
  const { pace, flightMs } = getDealTimings(paceVal);
  const totalSec = (flightMs / 1000).toFixed(2);
  if (pace <= 20) return `Very Slow · ${totalSec}s glide`;
  if (pace <= 45) return `Smooth Casino · ${totalSec}s glide`;
  if (pace <= 72) return `Classic · ${totalSec}s glide`;
  return `Brisk · ${totalSec}s glide`;
}

function pulseShoe() {
  const shoe = $('shoeWidget');
  if (!shoe) return;
  shoe.classList.remove('is-dealing');
  void shoe.offsetWidth;
  shoe.classList.add('is-dealing');
  setTimeout(() => shoe.classList.remove('is-dealing'), 170);
}

function popScoreBadge(el) {
  if (!el || typeof el.animate !== 'function') return;
  el.animate([
    { transform: 'scale(1)' },
    { transform: 'scale(1.16)' },
    { transform: 'scale(1)' }
  ], { duration: 200, easing: 'cubic-bezier(0.2, 1.3, 0.35, 1)', fill: 'none' });
}

function bounceBetStack() {
  const el = $('betChipStack');
  if (!el || typeof el.animate !== 'function') return;
  el.animate([
    { transform: 'scale(1) translateY(0px)' },
    { transform: 'scale(1.14) translateY(-3px)' },
    { transform: 'scale(1) translateY(0px)' }
  ], { duration: 180, easing: 'cubic-bezier(0.2, 1.25, 0.35, 1)', fill: 'none' });
}

function flyChipEffect(fromRect, toRect, denomCents, opts = {}) {
  const fx = $('fxLayer');
  if (!fx || !fromRect || !toRect || typeof fx.animate !== 'function') return Promise.resolve();
  const {
    duration = 240,
    delay = 0,
    arcLift = -24,
    endScale = 0.85,
    fadeOut = true
  } = opts;

  const chip = document.createElement('div');
  chip.className = 'fx-chip';
  chip.innerHTML = renderChipSVG(denomCents);
  const startX = fromRect.left + fromRect.width * 0.5 - 22;
  const startY = fromRect.top + fromRect.height * 0.5 - 22;
  const dx = (toRect.left + toRect.width * 0.5 - 22) - startX;
  const dy = (toRect.top + toRect.height * 0.5 - 22) - startY;
  chip.style.left = `${startX}px`;
  chip.style.top = `${startY}px`;
  fx.appendChild(chip);

  const anim = chip.animate([
    { transform: 'translate(0px, 0px) scale(0.95)', opacity: 1, offset: 0 },
    { transform: `translate(${Math.round(dx * 0.5)}px, ${Math.round(dy * 0.5 + arcLift)}px) scale(1.06)`, opacity: 1, offset: 0.5 },
    { transform: `translate(${Math.round(dx)}px, ${Math.round(dy)}px) scale(${endScale})`, opacity: fadeOut ? 0.15 : 1, offset: 1 }
  ], {
    duration,
    delay,
    easing: 'cubic-bezier(0.22, 0.85, 0.3, 1)',
    fill: 'forwards'
  });

  return anim.finished.catch(() => {}).then(() => chip.remove());
}

function animateBankrollPulse() {
  const pill = $('btnBankroll');
  if (!pill || typeof pill.animate !== 'function') return;
  pill.animate([
    { transform: 'scale(1)' },
    { transform: 'scale(1.12)' },
    { transform: 'scale(1)' }
  ], { duration: 220, easing: 'cubic-bezier(0.2, 1.3, 0.35, 1)', fill: 'none' });
}

async function animateSettlementChips(snap) {
  const net = snap.roundSummary?.netCents || 0;
  const betRect = $('mainBetCircle')?.getBoundingClientRect();
  const bankRect = $('btnBankroll')?.getBoundingClientRect();
  const dealerRect = $('dealerCards')?.getBoundingClientRect();
  if (!betRect || !bankRect) return;

  const chipDenom = activeRoom.chipsCents[Math.min(1, activeRoom.chipsCents.length - 1)] || activeRoom.minBetCents;

  if (net > 0) {
    // 1. Dealer pushes matching payout chips down to the betting circle
    const topOrigin = dealerRect
      ? { left: dealerRect.left + dealerRect.width * 0.5 - 22, top: Math.max(48, dealerRect.top - 10), width: 44, height: 44 }
      : { left: window.innerWidth * 0.5 - 22, top: 80, width: 44, height: 44 };
    const winCount = Math.min(5, Math.max(3, Math.round(net / activeRoom.minBetCents)));
    audio.playChipToss();
    await Promise.all(
      Array.from({ length: winCount }).map((_, i) =>
        flyChipEffect(topOrigin, betRect, activeRoom.chipsCents[i % activeRoom.chipsCents.length] || chipDenom, {
          duration: 240,
          delay: i * 32,
          arcLift: -16,
          endScale: 0.92,
          fadeOut: true
        })
      )
    );
    bounceBetStack();
    await sleep(160);

    // 2. Cascade chips upward into the Bankroll pill while counting up
    audio.playChipCascade(winCount);
    const startBal = displayBankrollCents;
    const endBal = snap.bankrollCents;
    const steps = 6;
    for (let s = 1; s <= steps; s++) {
      setTimeout(() => {
        const val = Math.round(startBal + ((endBal - startBal) * s) / steps);
        $('bankrollValue').textContent = formatMoney(val);
      }, s * 52);
    }
    await Promise.all(
      Array.from({ length: winCount }).map((_, i) =>
        flyChipEffect(betRect, bankRect, activeRoom.chipsCents[i % activeRoom.chipsCents.length] || chipDenom, {
          duration: 340,
          delay: i * 45,
          arcLift: -28,
          endScale: 0.55,
          fadeOut: true
        })
      )
    );
    animateBankrollPulse();
    $('bankrollValue').textContent = formatMoney(endBal);
  } else if (net < 0 && !snap.playerHands.every((h) => h.outcome === 'SURRENDER')) {
    // Lost wager chips swept smoothly up toward the house
    const topTarget = { left: window.innerWidth * 0.5 - 22, top: 68, width: 44, height: 44 };
    audio.playChipSweep();
    await Promise.all(
      Array.from({ length: 3 }).map((_, i) =>
        flyChipEffect(betRect, topTarget, activeRoom.chipsCents[i % activeRoom.chipsCents.length] || chipDenom, {
          duration: 280,
          delay: i * 34,
          arcLift: -12,
          endScale: 0.72,
          fadeOut: true
        })
      )
    );
  }
}

async function sweepTableCardsToDiscard() {
  const fx = $('fxLayer');
  const discardRect = $('discardWidget')?.getBoundingClientRect();
  const tableCards = [
    ...Array.from(document.querySelectorAll('#dealerCards .card-slot')),
    ...Array.from(document.querySelectorAll('#playerHandsContainer .card-slot'))
  ];

  if (!fx || !discardRect || tableCards.length === 0 || typeof fx.animate !== 'function') {
    return;
  }

  audio.playCardSweep();

  // Clone each visible card's exact visual appearance onto the FX layer before clearing the table
  const clones = tableCards.map((slot) => {
    const r = slot.getBoundingClientRect();
    const inner = slot.querySelector('.card-inner');
    const faceDown = inner?.classList.contains('is-face-down');
    const srcEl = faceDown ? slot.querySelector('.card-back') : slot.querySelector('.card-face');
    const clone = document.createElement('div');
    clone.className = 'fx-card';
    clone.style.left = `${r.left}px`;
    clone.style.top = `${r.top}px`;
    clone.style.width = `${r.width}px`;
    clone.style.height = `${r.height}px`;
    clone.innerHTML = srcEl ? srcEl.innerHTML : '';
    fx.appendChild(clone);
    return { clone, rect: r };
  });

  // Immediately clear the felt underneath so the sweep feels clean and immediate
  $('dealerCards').innerHTML = '';
  $('playerHandsContainer').innerHTML = '';
  $('outcomeBanner').classList.add('hidden');
  $('dealerScore').classList.add('hidden');

  await Promise.all(
    clones.map(({ clone, rect }, i) => {
      const dx = (discardRect.left + discardRect.width * 0.5) - (rect.left + rect.width * 0.5);
      const dy = (discardRect.top + discardRect.height * 0.5) - (rect.top + rect.height * 0.5);
      const anim = clone.animate([
        { transform: 'translate(0px, 0px) scale(1) rotate(0deg)', opacity: 1, offset: 0 },
        { transform: `translate(${Math.round(dx * 0.55)}px, ${Math.round(dy * 0.55 - 10)}px) scale(0.86) rotate(-14deg)`, opacity: 0.95, offset: 0.55 },
        { transform: `translate(${Math.round(dx)}px, ${Math.round(dy)}px) scale(0.62) rotate(-4deg)`, opacity: 0.15, offset: 1 }
      ], {
        duration: 280,
        delay: i * 26,
        easing: 'cubic-bezier(0.32, 0, 0.2, 1)',
        fill: 'forwards'
      });
      return anim.finished.catch(() => {}).then(() => clone.remove());
    })
  );

  renderCornerProps();
}

function clampInitialBet() {
  const saved = state.lastBetByRoom[activeRoom.id] ?? activeRoom.minBetCents;
  const maxAllowed = Math.min(activeRoom.maxBetCents, state.bankrollCents);
  if (maxAllowed < activeRoom.minBetCents) return Math.max(0, maxAllowed);
  return Math.max(activeRoom.minBetCents, Math.min(saved, maxAllowed));
}

function showToast(msg, duration = 2200) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), duration);
}

function applyThemeAndOrientation() {
  const themeKey = THEMES[state.settings.theme] ? state.settings.theme : 'emerald';
  document.documentElement.setAttribute('data-theme', themeKey);
  document.documentElement.setAttribute('data-orientation', state.settings.orientation || 'portrait');
  const meta = $('metaThemeColor');
  if (meta) meta.setAttribute('content', THEMES[themeKey].themeColor);
  const { slideMs, flipMs } = getDealTimings();
  document.documentElement.style.setProperty('--slide-dur', `${slideMs}ms`);
  document.documentElement.style.setProperty('--flip-dur', `${flipMs}ms`);
}

function syncModeMarkings() {
  const mode = getModeById(state.selectedMode);
  const rules = game.rules;
  $('railRoomName').textContent = activeRoom.name;

  const sTag = rules.hitSoft17 ? 'H17' : 'S17';
  const payTag = rules.blackjackPayout === 1.5 ? '3:2' : '6:5';
  $('activeModeTag').textContent = `${mode.name} · ${rules.decks}D · ${sTag} · ${payTag}`;

  if (state.selectedMode === 'custom') {
    $('feltBanner').textContent = `BLACKJACK PAYS ${rules.blackjackPayout === 1.5 ? '3 TO 2' : '6 TO 5'}`;
    $('feltSub').textContent = rules.hitSoft17 ? 'DEALER HITS SOFT 17' : 'DEALER STANDS ON ALL 17s';
  } else {
    $('feltBanner').textContent = mode.feltBanner;
    $('feltSub').textContent = mode.feltSub;
  }

  $('shoeLabel').textContent = `${rules.decks}D`;
  const sideOn = Boolean(rules.sideBetsEnabled);
  $('sideBetPP').classList.toggle('hidden', !sideOn);
  $('sideBet213').classList.toggle('hidden', !sideOn);
}

function renderCornerProps() {
  const theme = state.settings.theme;
  const mouth = $('shoeCardMouth');
  if (mouth && mouth.dataset.theme !== theme) {
    mouth.innerHTML = renderCardBackSVG(theme);
    mouth.dataset.theme = theme;
  }
  const dStack = $('discardStack');
  if (dStack) {
    const layers = Math.min(5, Math.floor(game.shoe.dealtCount / 4));
    if (Number(dStack.dataset.layers) !== layers || dStack.dataset.theme !== theme) {
      dStack.dataset.layers = String(layers);
      dStack.dataset.theme = theme;
      dStack.innerHTML = Array.from({ length: layers }).map((_, i) => `
        <div class="discard-layer" style="transform:translate(${-i * 0.6}px, ${-i * 1.5}px);">
          ${renderCardBackSVG(theme)}
        </div>
      `).join('');
    }
  }
}

function renderShoe() {
  const ratio = game.shoe.totalCards > 0 ? (game.shoe.remaining / game.shoe.totalCards) : 1;
  $('shoeStack').style.width = `${Math.max(4, Math.round(ratio * 100))}%`;
  const cutRatio = game.shoe.totalCards > 0 ? (game.shoe.cutCardRemaining / game.shoe.totalCards) : 0.25;
  $('cutCardLine').style.left = `${Math.round(cutRatio * 100)}%`;
  renderCornerProps();
}

function renderChipStackInto(container, amountCents, roomChips) {
  if (amountCents <= 0) {
    container.innerHTML = '';
    return;
  }
  const sorted = [...roomChips].sort((a, b) => b - a);
  const stack = [];
  let rem = amountCents;
  for (const denom of sorted) {
    while (rem >= denom && stack.length < 5) {
      stack.push(denom);
      rem -= denom;
    }
  }
  if (stack.length === 0) stack.push(sorted[sorted.length - 1]);
  container.innerHTML = stack.map((d, i) => `
    <div class="stack-chip" style="bottom:${i * 4}px; z-index:${i + 1};">
      ${renderChipSVG(d)}
    </div>
  `).join('');
}

function createCardSlotElement(card, { startFaceDown = true, isSideways = false } = {}) {
  const theme = state.settings.theme;
  const cardStyle = state.settings.cardStyle;
  const slot = document.createElement('div');
  slot.className = `card-slot${isSideways ? ' card-sideways' : ''}`;
  slot.dataset.cardId = card.id;
  slot.dataset.cardStyle = cardStyle;
  slot.dataset.cardTheme = theme;
  slot.innerHTML = `<div class="card-inner${startFaceDown ? ' is-face-down' : ''}">
    <div class="card-face">${renderCardFaceSVG(card, cardStyle)}</div>
    <div class="card-back">${renderCardBackSVG(theme)}</div>
  </div>`;
  return slot;
}

async function mountCardIntoRow(container, card, opts = {}) {
  if (!container) return;
  const {
    startFaceDown = true,
    isSideways = false,
    animateFromShoe = true,
    slideMs = 750
  } = opts;

  // Record existing siblings' left positions so they scoot smoothly instead of snapping or re-animating
  const existingSiblings = Array.from(container.children).filter((el) => el.classList.contains('card-slot'));
  const prevLefts = existingSiblings.map((el) => el.getBoundingClientRect().left);

  const slot = createCardSlotElement(card, { startFaceDown, isSideways });
  const originEl = $('shoeCardMouth') || $('shoeWidget');
  const shoeRect = animateFromShoe && originEl ? originEl.getBoundingClientRect() : null;
  container.appendChild(slot);

  // Smoothly scoot already-dealt sibling cards sideways (opacity stays strictly 1)
  if (existingSiblings.length > 0 && typeof Element.prototype.animate === 'function') {
    const scootDur = Math.min(240, Math.round(slideMs * 0.45));
    existingSiblings.forEach((sib, idx) => {
      const dx = Math.round(prevLefts[idx] - sib.getBoundingClientRect().left);
      if (Math.abs(dx) >= 1) {
        const sibBase = sib.classList.contains('card-sideways') ? 'rotate(90deg) scale(0.9) ' : '';
        sib.animate([
          { transform: `${sibBase}translateX(${dx}px)` },
          { transform: `${sibBase}translateX(0px)` }
        ], {
          duration: scootDur,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          fill: 'none'
        });
      }
    });
  }

  if (animateFromShoe && typeof slot.animate === 'function') {
    let fromX = 140;
    let fromY = -180;
    if (shoeRect) {
      const slotRect = slot.getBoundingClientRect();
      fromX = Math.round((shoeRect.left + shoeRect.width * 0.5) - (slotRect.left + slotRect.width * 0.5));
      fromY = Math.round((shoeRect.top + shoeRect.height * 0.5) - (slotRect.top + slotRect.height * 0.5));
    }
    // Natural curved dealer-wrist arc starting visibly at opacity: 1 inside the -34° shoe mouth
    const midX = Math.round(fromX * 0.44 - 16);
    const midY = Math.round(fromY * 0.44 + 12);
    const endTransform = isSideways ? 'rotate(90deg) scale(0.9)' : 'translate(0px, 0px) scale(1) rotate(0deg)';
    const settleTransform = isSideways
      ? 'translate(-2px, 1px) rotate(91.5deg) scale(0.91)'
      : 'translate(-2px, 1px) scale(1.012) rotate(-0.6deg)';
    const anim = slot.animate([
      { opacity: 1, transform: `translate(${fromX}px, ${fromY}px) scale(0.76) rotate(-34deg)`, offset: 0 },
      { opacity: 1, transform: `translate(${midX}px, ${midY}px) scale(0.95) rotate(-9deg)`, offset: 0.48 },
      { opacity: 1, transform: settleTransform, offset: 0.88 },
      { opacity: 1, transform: endTransform, offset: 1 }
    ], {
      duration: slideMs,
      easing: 'cubic-bezier(0.18, 0.82, 0.24, 1)',
      fill: 'none'
    });
    await anim.finished.catch(() => {});
  } else if (animateFromShoe) {
    await sleep(slideMs);
  }
}

async function flipCardSlot(cardId, flipMs, onMidpoint) {
  const slot = document.querySelector(`.card-slot[data-card-id="${cardId}"]`);
  const inner = slot ? slot.querySelector('.card-inner') : null;
  if (!inner) {
    if (onMidpoint) onMidpoint();
    return;
  }

  // Resting state becomes face-up (0deg); Web Animations drives the lifted 3D flip once and clears itself
  inner.classList.remove('is-face-down');

  let midTimer = null;
  if (onMidpoint) {
    midTimer = setTimeout(onMidpoint, Math.round(flipMs * 0.52));
  }

  if (typeof inner.animate === 'function') {
    const flipAnim = inner.animate([
      { transform: 'translateY(0px) scale(1) rotateY(180deg) rotateZ(0deg)', boxShadow: '0 6px 14px rgba(0,0,0,0.42)', offset: 0 },
      { transform: 'translateY(-11px) scale(1.06) rotateY(90deg) rotateZ(-2.2deg)', boxShadow: '0 18px 26px rgba(0,0,0,0.52)', offset: 0.46 },
      { transform: 'translateY(-1px) scale(1.01) rotateY(-3deg) rotateZ(0.4deg)', boxShadow: '0 8px 16px rgba(0,0,0,0.44)', offset: 0.85 },
      { transform: 'translateY(0px) scale(1) rotateY(0deg) rotateZ(0deg)', boxShadow: '0 6px 14px rgba(0,0,0,0.42)', offset: 1 }
    ], {
      duration: flipMs,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'none'
    });
    await flipAnim.finished.catch(() => {});
  } else {
    await sleep(flipMs);
  }

  if (midTimer) clearTimeout(midTimer);
  if (onMidpoint) onMidpoint();
}

function syncCardsContainer(container, cards, opts = {}) {
  if (!container) return;
  const { sidewaysCardId = null } = opts;
  const theme = state.settings.theme;
  const cardStyle = state.settings.cardStyle;

  if (cards.length === 0) {
    container.innerHTML = '';
    return;
  }

  const desiredSet = new Set(cards.map((c) => c.id));
  Array.from(container.children).forEach((el) => {
    if (!desiredSet.has(el.dataset.cardId)) el.remove();
  });

  cards.forEach((card, cardIdx) => {
    const isSideways = sidewaysCardId !== null && card.id === sidewaysCardId;
    const isAlreadyFaceUp = faceUpCardIds.has(card.id);
    let slot = Array.from(container.children).find((el) => el.dataset.cardId === card.id);

    if (slot) {
      slot.classList.toggle('card-sideways', isSideways);
      const inner = slot.querySelector('.card-inner');
      if (inner) inner.classList.toggle('is-face-down', !isAlreadyFaceUp);
      const face = slot.querySelector('.card-face');
      const back = slot.querySelector('.card-back');
      if (face && slot.dataset.cardStyle !== cardStyle) {
        face.innerHTML = renderCardFaceSVG(card, cardStyle);
        slot.dataset.cardStyle = cardStyle;
      }
      if (back && slot.dataset.cardTheme !== theme) {
        back.innerHTML = renderCardBackSVG(theme);
        slot.dataset.cardTheme = theme;
      }
      if (container.children[cardIdx] !== slot) {
        container.insertBefore(slot, container.children[cardIdx] || null);
      }
      return;
    }

    slot = createCardSlotElement(card, { startFaceDown: !isAlreadyFaceUp, isSideways });
    container.insertBefore(slot, container.children[cardIdx] || null);
  });
}

function formatBadgeLabel(ev) {
  if (ev.isBust) return `${ev.total}`;
  if (ev.isNaturalBlackjack) return '21';
  return ev.displayLabel.replace(' / ', '/');
}

function updateDealerScorePill(snap, hideDetails, shouldPop = false) {
  const dScore = $('dealerScore');
  const shownCards = visibleDealerCards.filter((c) => faceUpCardIds.has(c.id));
  if (shownCards.length > 0) {
    const ev = evaluateHand(shownCards);
    dScore.className = 'score-pill score-dealer';
    const nextText = formatBadgeLabel(ev);
    const changed = dScore.textContent !== nextText;
    dScore.textContent = nextText;
    if (!hideDetails && snap.dealerEval.isNaturalBlackjack && !snap.dealerHoleHidden && shownCards.length === snap.dealerCards.length) {
      dScore.classList.add('score-bj');
    }
    if (ev.isBust) dScore.classList.add('score-bust');
    if (shouldPop && changed) popScoreBadge(dScore);
  } else {
    dScore.className = 'score-pill score-dealer hidden';
  }
}

function updatePlayerHandMeta(hand, idx, showOutcomes, shouldPop = false) {
  const scoreEl = $(`pHandScore-${idx}`);
  if (!scoreEl) return;
  const shownCards = hand.cards.filter((c) => faceUpCardIds.has(c.id));
  if (shownCards.length === 0) {
    scoreEl.classList.add('hidden');
    return;
  }
  const ev = evaluateHand(shownCards, { isSplitHand: hand.isSplitHand });
  const nextText = formatBadgeLabel(ev);
  const changed = scoreEl.textContent !== nextText;
  scoreEl.className = 'score-pill score-player';
  if (ev.isNaturalBlackjack) scoreEl.classList.add('score-bj');
  if (ev.isBust) scoreEl.classList.add('score-bust');
  scoreEl.textContent = nextText;
  if (shouldPop && changed) popScoreBadge(scoreEl);

  if (showOutcomes) {
    const outEl = $(`pHandOut-${idx}`);
    if (outEl) {
      if (hand.outcome) {
        outEl.className = `hand-outcome-pill ${outcomeBadgeClass(hand.outcome)}`;
        outEl.textContent = hand.outcome === 'BLACKJACK'
          ? `BJ ${game.rules.blackjackPayout === 1.5 ? '3:2' : '6:5'}`
          : outcomeShortLabel(hand.outcome);
        outEl.classList.remove('hidden');
      } else {
        outEl.classList.add('hidden');
      }
    }
  }
}

function outcomeBadgeClass(outcome) {
  if (outcome === 'BLACKJACK') return 'ho-bj';
  if (outcome === 'WIN' || outcome === 'EVEN_MONEY') return 'ho-win';
  if (outcome === 'PUSH' || outcome === 'PUSH_22') return 'ho-push';
  return 'ho-lose';
}

function outcomeShortLabel(outcome) {
  const map = {
    BLACKJACK: 'Blackjack 3:2',
    WIN: 'Win',
    PUSH: 'Push',
    PUSH_22: 'Push 22',
    LOSE: 'Lose',
    BUST: 'Bust',
    SURRENDER: 'Surr.',
    EVEN_MONEY: '1:1 Paid'
  };
  return map[outcome] || '';
}

function renderTableFromVisible(opts = {}) {
  const { hideControls = isAnimating } = opts;
  const snap = game.getSnapshot();
  applyThemeAndOrientation();
  syncModeMarkings();
  renderShoe();

  // Bankroll display (only updates settled payout after animations finish)
  const shownBankroll = hideControls ? displayBankrollCents : snap.bankrollCents;
  $('bankrollValue').textContent = formatMoney(shownBankroll);

  // Dealer Cards & Score (incremental DOM so flying/flipped cards keep their animations)
  syncCardsContainer($('dealerCards'), visibleDealerCards);
  updateDealerScorePill(snap, hideControls);

  // Betting Circle
  const circleBet = snap.phase === PHASES.BETTING ? pendingBetCents : snap.mainBetCents;
  renderChipStackInto($('betChipStack'), circleBet, activeRoom.chipsCents);
  $('betAmountPill').textContent = circleBet > 0 ? formatMoney(circleBet) : 'BET';

  const insBadge = $('insChipBadge');
  if (snap.insuranceBetCents > 0) {
    insBadge.classList.remove('hidden');
    insBadge.textContent = `INS ${formatMoney(snap.insuranceBetCents)}`;
  } else {
    insBadge.classList.add('hidden');
  }

  // Side bets display
  const sbPPVal = snap.phase === PHASES.BETTING ? pendingSidePP : snap.sideBets.perfectPairsCents;
  const sbP3Val = snap.phase === PHASES.BETTING ? pendingSideP3 : snap.sideBets.twentyOnePlusThreeCents;
  $('sideBetPPVal').textContent = sbPPVal > 0 ? formatMoney(sbPPVal) : '$0';
  $('sideBetPP').classList.toggle('active', sbPPVal > 0);
  $('sideBet213Val').textContent = sbP3Val > 0 ? formatMoney(sbP3Val) : '$0';
  $('sideBet213').classList.toggle('active', sbP3Val > 0);

  const sbToast = $('sideBetToast');
  if (!hideControls && snap.sideBetResults && snap.phase !== PHASES.BETTING) {
    const hits = [];
    if (snap.sideBetResults.perfectPairs?.multiplier > 0) {
      hits.push(`${snap.sideBetResults.perfectPairs.name} +${formatMoney(snap.sideBetResults.perfectPairs.profitCents)}`);
    }
    if (snap.sideBetResults.twentyOnePlusThree?.multiplier > 0) {
      hits.push(`${snap.sideBetResults.twentyOnePlusThree.name} +${formatMoney(snap.sideBetResults.twentyOnePlusThree.profitCents)}`);
    }
    if (hits.length > 0) {
      sbToast.textContent = hits.join(' · ');
      sbToast.classList.remove('hidden');
    } else {
      sbToast.classList.add('hidden');
    }
  } else if (hideControls || snap.phase === PHASES.BETTING) {
    sbToast.classList.add('hidden');
  }

  // Outcome Banner (stays hidden until final card flip completes)
  const ob = $('outcomeBanner');
  if (!hideControls && snap.phase === PHASES.ROUND_OVER && snap.roundSummary) {
    ob.classList.remove('hidden', 'is-win', 'is-lose');
    $('outcomeHeadline').textContent = snap.roundSummary.headline;
    const net = snap.roundSummary.netCents;
    $('outcomeDelta').textContent = net > 0 ? `+${formatMoney(net)}` : (net < 0 ? formatMoney(net) : '$0');
    if (net > 0) ob.classList.add('is-win');
    if (net < 0) ob.classList.add('is-lose');
  } else {
    ob.classList.add('hidden');
  }

  // Player Hands (preserve existing hand DOM nodes during incremental dealing)
  const pContainer = $('playerHandsContainer');
  pContainer.setAttribute('data-count', String(visiblePlayerHands.length || 1));

  if (visiblePlayerHands.length === 0) {
    pContainer.innerHTML = '';
  } else {
    const needsRebuild = pContainer.children.length !== visiblePlayerHands.length
      || !pContainer.querySelector('#pHandCards-0');

    if (needsRebuild) {
      // Preserve any existing card-slot DOM nodes before restructuring boxes (e.g., on Split)
      const preservedSlots = new Map();
      pContainer.querySelectorAll('.card-slot[data-card-id]').forEach((el) => {
        preservedSlots.set(el.dataset.cardId, el);
      });

      pContainer.innerHTML = visiblePlayerHands.map((hand, idx) => `
        <div class="player-hand-box" id="pHandBox-${idx}">
          <div class="cards-row" id="pHandCards-${idx}"></div>
          <div class="hand-meta-row" style="margin-top:4px;">
            <span class="score-pill score-player hidden" id="pHandScore-${idx}"></span>
            <span class="hand-bet-tag" id="pHandBet-${idx}"></span>
            <span class="free-coin-mini hidden" id="pHandFree-${idx}">${renderFreeBetCoinSVG()}</span>
            <span class="hand-outcome-pill hidden" id="pHandOut-${idx}"></span>
          </div>
        </div>
      `).join('');

      // Re-attach preserved card elements straight into their new hand boxes (no vanish or re-deal!)
      visiblePlayerHands.forEach((hand, idx) => {
        const row = $(`pHandCards-${idx}`);
        hand.cards.forEach((c) => {
          const old = preservedSlots.get(c.id);
          if (old && row) row.appendChild(old);
        });
      });
    }

    visiblePlayerHands.forEach((hand, idx) => {
      const box = $(`pHandBox-${idx}`);
      if (box) {
        const isAct = !hideControls && snap.phase === PHASES.PLAYER_TURN && idx === snap.activeHandIndex;
        box.classList.toggle('is-active', isAct && visiblePlayerHands.length > 1);
        box.classList.toggle('is-surrendered', Boolean(hand.isSurrendered));
      }

      const betEl = $(`pHandBet-${idx}`);
      if (betEl) betEl.textContent = hand.realBetCents > 0 ? formatMoney(hand.realBetCents) : '';

      const freeEl = $(`pHandFree-${idx}`);
      if (freeEl) freeEl.classList.toggle('hidden', !(hand.freeBetCents > 0));

      const outEl = $(`pHandOut-${idx}`);
      if (outEl && hideControls) outEl.classList.add('hidden');

      const sidewaysId = hand.sidewaysCardId || (hand.isDoubleSideways && hand.cards.length > 0 ? hand.cards[hand.cards.length - 1].id : null);
      syncCardsContainer($(`pHandCards-${idx}`), hand.cards, { sidewaysCardId: sidewaysId });
      updatePlayerHandMeta(hand, idx, !hideControls);
    });
  }

  // Basic Strategy Hint Pill
  const sPill = $('strategyPill');
  const hint = !hideControls && state.settings.strategyHint && snap.phase === PHASES.PLAYER_TURN ? snap.strategyHint : null;
  if (hint) {
    sPill.textContent = `BEST: ${hint}`;
    sPill.classList.remove('hidden');
  } else {
    sPill.classList.add('hidden');
  }

  // Bottom Controls Dock Switching
  if (hideControls) {
    $('bettingControls').classList.add('hidden');
    $('insuranceControls').classList.add('hidden');
    $('actionControls').classList.remove('hidden');
    $('roundOverControls').classList.add('hidden');
    ['btnHit', 'btnStand', 'btnDouble', 'btnSplit'].forEach((id) => {
      const b = $(id);
      if (b) {
        b.disabled = true;
        b.classList.remove('is-hinted');
      }
    });
    $('btnSurrender').classList.add('hidden');
    return;
  }

  $('bettingControls').classList.toggle('hidden', snap.phase !== PHASES.BETTING);
  $('insuranceControls').classList.toggle('hidden', snap.phase !== PHASES.INSURANCE_PROMPT);
  $('actionControls').classList.toggle('hidden', snap.phase !== PHASES.PLAYER_TURN);
  $('roundOverControls').classList.toggle('hidden', snap.phase !== PHASES.ROUND_OVER);

  if (snap.phase === PHASES.BETTING) {
    renderBettingTray();
  } else if (snap.phase === PHASES.INSURANCE_PROMPT) {
    if (snap.insuranceOfferedEvenMoney) {
      $('insuranceTitle').textContent = 'You Have Blackjack — Even Money?';
      $('insuranceSub').textContent = 'Lock in an instant 1:1 win before Dealer peeks.';
      $('btnInsYes').textContent = 'Even Money (1:1)';
      $('btnInsNo').textContent = 'Decline';
    } else {
      const insAmt = Math.round(snap.mainBetCents / 2);
      $('insuranceTitle').textContent = 'Dealer Shows Ace — Take Insurance?';
      $('insuranceSub').textContent = `Costs ${formatMoney(insAmt)} · Pays 2:1 if Dealer has Blackjack`;
      $('btnInsYes').textContent = `Insure ${formatMoney(insAmt)}`;
      $('btnInsNo').textContent = 'No Thanks';
    }
  } else if (snap.phase === PHASES.PLAYER_TURN && snap.legalActions) {
    const la = snap.legalActions;
    const hitBtn = $('btnHit');
    const standBtn = $('btnStand');
    const dblBtn = $('btnDouble');
    const splitBtn = $('btnSplit');
    const surrBtn = $('btnSurrender');

    hitBtn.disabled = !la.hit;
    standBtn.disabled = !la.stand;
    dblBtn.disabled = !la.double;
    splitBtn.disabled = !la.split;

    dblBtn.textContent = la.isFreeDouble ? 'Free Dbl' : (la.doubleForLess ? 'Dbl All-In' : 'Double');
    dblBtn.classList.toggle('is-free', Boolean(la.isFreeDouble));
    splitBtn.textContent = la.isFreeSplit ? 'Free Split' : 'Split';
    splitBtn.classList.toggle('is-free', Boolean(la.isFreeSplit));

    hitBtn.classList.toggle('is-hinted', hint === 'HIT');
    standBtn.classList.toggle('is-hinted', hint === 'STAND');
    dblBtn.classList.toggle('is-hinted', hint === 'DOUBLE');
    splitBtn.classList.toggle('is-hinted', hint === 'SPLIT');

    surrBtn.classList.toggle('hidden', !la.surrender);
    surrBtn.classList.toggle('is-hinted', hint === 'SURRENDER');
  }
}

function renderTable() {
  if (!isAnimating) {
    const snap = game.getSnapshot();
    displayBankrollCents = snap.bankrollCents;
    visibleDealerCards = snap.dealerCards.map((c) => ({ ...c }));
    visiblePlayerHands = snap.playerHands.map((h) => ({
      ...h,
      cards: h.cards.map((c) => ({ ...c })),
      sidewaysCardId: h.isDoubleSideways && h.cards.length > 0 ? h.cards[h.cards.length - 1].id : null
    }));
  }
  renderTableFromVisible({ hideControls: isAnimating });
}

function startDealSingleCard({ target, handIndex = 0, card, shouldFlip = true, isSideways = false, token }) {
  if (token !== animToken) return Promise.resolve();
  const timings = getDealTimings();

  let targetContainer = null;
  if (target === 'dealer') {
    visibleDealerCards.push({ ...card });
    targetContainer = $('dealerCards');
  } else {
    if (!visiblePlayerHands[handIndex]) return Promise.resolve();
    if (isSideways) visiblePlayerHands[handIndex].sidewaysCardId = card.id;
    visiblePlayerHands[handIndex].cards.push({ ...card });
    targetContainer = $(`pHandCards-${handIndex}`);
  }

  renderShoe();
  pulseShoe();
  audio.playCardDeal();

  // Pull card visibly from -34° shoe mouth along curved arc
  const glidePromise = mountCardIntoRow(targetContainer, card, {
    startFaceDown: true,
    isSideways,
    animateFromShoe: true,
    slideMs: timings.flightMs
  });

  if (shouldFlip) {
    // Rolling 3D flip begins smoothly during the final ~54% of deceleration (never stops dead first)
    const flipPromise = (async () => {
      await sleep(timings.flipStartMs);
      if (token !== animToken) return;
      faceUpCardIds.add(card.id);
      audio.playCardFlip();
      let updatedMid = false;
      await flipCardSlot(card.id, timings.flipMs, () => {
        if (updatedMid || token !== animToken) return;
        updatedMid = true;
        if (target === 'dealer') {
          updateDealerScorePill(game.getSnapshot(), true, true);
        } else if (visiblePlayerHands[handIndex]) {
          updatePlayerHandMeta(visiblePlayerHands[handIndex], handIndex, false, true);
        }
      });
    })();
    return Promise.all([glidePromise, flipPromise]);
  }

  // Face-down hole card: play soft padded-felt landing tap right as it touches down
  return glidePromise.then(() => {
    if (token === animToken) audio.playCardLand(0.85);
  });
}

async function dealSingleCard(opts) {
  await startDealSingleCard(opts);
}

async function flipExistingCard(cardId, token) {
  if (token !== animToken) return;
  const timings = getDealTimings();

  await sleep(timings.settleMs);
  if (token !== animToken) return;

  faceUpCardIds.add(cardId);
  audio.playCardFlip();

  let updatedMid = false;
  await flipCardSlot(cardId, timings.flipMs, () => {
    if (updatedMid || token !== animToken) return;
    updatedMid = true;
    updateDealerScorePill(game.getSnapshot(), true, true);
  });
  if (token !== animToken) return;

  await sleep(Math.round(timings.settleMs * 0.6));
}

async function animateTransition(nextSnap, kind) {
  const token = ++animToken;
  isAnimating = true;

  if (kind === 'DEAL') {
    visibleDealerCards = [];
    visiblePlayerHands = nextSnap.playerHands.map((h) => ({
      ...h,
      cards: [],
      outcome: null,
      sidewaysCardId: null
    }));
    faceUpCardIds = new Set();
    $('dealerCards').innerHTML = '';
    $('playerHandsContainer').innerHTML = '';
    $('outcomeBanner').classList.add('hidden');
    $('dealerScore').classList.add('hidden');
    renderTableFromVisible({ hideControls: true });

    // Smooth overlapping croupier cadence: P1 -> D1 -> P2 -> D2 (hole stays face-down)
    const dealQueue = [];
    if (nextSnap.playerHands[0]?.cards[0]) {
      dealQueue.push({ target: 'player', handIndex: 0, card: nextSnap.playerHands[0].cards[0], shouldFlip: true });
    }
    if (nextSnap.dealerCards[0]) {
      dealQueue.push({ target: 'dealer', card: nextSnap.dealerCards[0], shouldFlip: true });
    }
    if (nextSnap.playerHands[0]?.cards[1]) {
      dealQueue.push({ target: 'player', handIndex: 0, card: nextSnap.playerHands[0].cards[1], shouldFlip: true });
    }
    if (nextSnap.dealerCards[1]) {
      dealQueue.push({ target: 'dealer', card: nextSnap.dealerCards[1], shouldFlip: false });
    }

    const cadenceMs = getDealTimings().cadenceMs;
    const inflight = [];
    for (let i = 0; i < dealQueue.length; i++) {
      if (token !== animToken) return;
      inflight.push(startDealSingleCard({ ...dealQueue[i], token }));
      if (i < dealQueue.length - 1) {
        await sleep(cadenceMs);
      }
    }
    await Promise.all(inflight);
    if (token !== animToken) return;

    // If immediate Natural Blackjack ended the round, reveal the dealer's hole card after a beat
    if (!nextSnap.dealerHoleHidden && nextSnap.dealerCards[1] && !faceUpCardIds.has(nextSnap.dealerCards[1].id)) {
      await flipExistingCard(nextSnap.dealerCards[1].id, token);
    }
    // Rare ENHC immediate extra dealer cards
    for (let dIdx = 2; dIdx < nextSnap.dealerCards.length; dIdx++) {
      await dealSingleCard({ target: 'dealer', card: nextSnap.dealerCards[dIdx], shouldFlip: true, token });
    }
  } else {
    const knownIds = new Set([
      ...visibleDealerCards.map((c) => c.id),
      ...visiblePlayerHands.flatMap((h) => h.cards.map((c) => c.id))
    ]);

    const didSplit = nextSnap.playerHands.length !== visiblePlayerHands.length;
    visiblePlayerHands = nextSnap.playerHands.map((h) => ({
      ...h,
      cards: h.cards.filter((c) => knownIds.has(c.id)).map((c) => ({ ...c })),
      outcome: null,
      sidewaysCardId: h.isDoubleSideways ? h.cards.find((c, i) => i === h.cards.length - 1 && knownIds.has(c.id))?.id || null : null
    }));

    if (didSplit) {
      // Rebuild hand boxes once preserving existing face-up card elements untouched
      renderTableFromVisible({ hideControls: true });
      await sleep(Math.round(getDealTimings().settleMs * 1.1));
      if (token !== animToken) return;
    } else {
      // Only update bet/free-coin labels & lock buttons — do NOT touch card rows
      renderTableFromVisible({ hideControls: true });
    }

    // Deal & flip any new player cards sequentially across hands
    for (let h = 0; h < nextSnap.playerHands.length; h++) {
      const targetHand = nextSnap.playerHands[h];
      for (let cIdx = 0; cIdx < targetHand.cards.length; cIdx++) {
        const card = targetHand.cards[cIdx];
        if (!knownIds.has(card.id)) {
          knownIds.add(card.id);
          const isSideways = Boolean(targetHand.isDoubleSideways && cIdx === targetHand.cards.length - 1);
          await dealSingleCard({ target: 'player', handIndex: h, card, shouldFlip: true, isSideways, token });
        }
      }
    }

    // Flip dealer hole card if it was already on the table face-down and is now revealed
    if (nextSnap.dealerCards[1] && knownIds.has(nextSnap.dealerCards[1].id) && !faceUpCardIds.has(nextSnap.dealerCards[1].id) && !nextSnap.dealerHoleHidden) {
      await flipExistingCard(nextSnap.dealerCards[1].id, token);
    }

    // Deal & flip any newly drawn dealer cards (ENHC 2nd card or Dealer hit cards)
    for (let dIdx = 0; dIdx < nextSnap.dealerCards.length; dIdx++) {
      const dc = nextSnap.dealerCards[dIdx];
      if (!knownIds.has(dc.id)) {
        knownIds.add(dc.id);
        const shouldFlip = !(dIdx === 1 && nextSnap.dealerHoleHidden);
        await dealSingleCard({ target: 'dealer', card: dc, shouldFlip, token });
        if (dIdx < nextSnap.dealerCards.length - 1) {
          await sleep(Math.round(getDealTimings().settleMs * 0.65));
        }
      }
    }
  }

  if (token !== animToken) return;

  // Final sync — ensure every revealed card is strictly marked face-up
  nextSnap.playerHands.forEach((h) => h.cards.forEach((c) => faceUpCardIds.add(c.id)));
  nextSnap.dealerCards.forEach((c, i) => {
    if (!(i === 1 && nextSnap.dealerHoleHidden)) faceUpCardIds.add(c.id);
  });

  visibleDealerCards = nextSnap.dealerCards.map((c) => ({ ...c }));
  visiblePlayerHands = nextSnap.playerHands.map((h) => ({
    ...h,
    cards: h.cards.map((c) => ({ ...c })),
    sidewaysCardId: h.isDoubleSideways && h.cards.length > 0 ? h.cards[h.cards.length - 1].id : null
  }));

  if (nextSnap.phase === PHASES.ROUND_OVER) {
    finalizeRoundPersistence(nextSnap);
    renderTableFromVisible({ hideControls: false });
    await animateSettlementChips(nextSnap);
    displayBankrollCents = nextSnap.bankrollCents;
    $('bankrollValue').textContent = formatMoney(displayBankrollCents);
    isAnimating = false;
  } else {
    displayBankrollCents = nextSnap.bankrollCents;
    isAnimating = false;
    renderTableFromVisible({ hideControls: false });
  }
}

function renderBettingTray() {
  const maxAddable = Math.min(activeRoom.maxBetCents, game.bankrollCents) - (pendingBetCents + pendingSidePP + pendingSideP3);
  $('chipTray').innerHTML = activeRoom.chipsCents.map((denom) => {
    const disabled = denom > maxAddable && pendingBetCents + denom > activeRoom.maxBetCents;
    return `<button class="tray-chip-btn" type="button" data-denom="${denom}" ${disabled || (pendingBetCents + pendingSidePP + pendingSideP3 + denom > game.bankrollCents) ? 'disabled' : ''} aria-label="Add ${formatMoney(denom)}">
      ${renderChipSVG(denom)}
    </button>`;
  }).join('');

  $('chipTray').querySelectorAll('.tray-chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      const denom = Number(btn.dataset.denom);
      const totalRoomLeft = Math.min(activeRoom.maxBetCents - pendingBetCents, game.bankrollCents - (pendingBetCents + pendingSidePP + pendingSideP3));
      if (totalRoomLeft <= 0) return;
      const added = Math.min(denom, totalRoomLeft);
      pendingBetCents += added;
      audio.playChipToss();
      const fromRect = btn.getBoundingClientRect();
      const toRect = $('mainBetCircle')?.getBoundingClientRect();
      flyChipEffect(fromRect, toRect, denom, { duration: 220, arcLift: -28, endScale: 0.85, fadeOut: true })
        .then(() => bounceBetStack());
      renderTable();
    });
  });

  const valid = pendingBetCents >= activeRoom.minBetCents
    && (pendingBetCents + pendingSidePP + pendingSideP3) <= game.bankrollCents;
  $('btnDeal').disabled = !valid;
  $('btnClearBet').disabled = pendingBetCents === 0 && pendingSidePP === 0 && pendingSideP3 === 0;
  $('btnHalf').disabled = pendingBetCents <= activeRoom.minBetCents;
  $('limitsCaption').textContent = `${activeRoom.name} · Min ${formatMoney(activeRoom.minBetCents)} · Max ${formatMoney(activeRoom.maxBetCents)}`;
}

function finalizeRoundPersistence(snap) {
  state.bankrollCents = snap.bankrollCents;
  state.stats.handsPlayed += 1;

  const net = snap.roundSummary?.netCents || 0;
  if (snap.playerHands.some((h) => h.outcome === 'BLACKJACK')) state.stats.blackjacks += 1;
  if (snap.playerHands.every((h) => h.outcome === 'SURRENDER')) state.stats.surrenders += 1;

  if (net > 0) {
    state.stats.wins += 1;
    state.stats.currentStreak += 1;
    if (state.stats.currentStreak > state.stats.bestStreak) state.stats.bestStreak = state.stats.currentStreak;
    if (net > state.stats.biggestWinCents) state.stats.biggestWinCents = net;
    if (snap.playerHands.some((h) => h.outcome === 'BLACKJACK')) audio.playBlackjack();
    else audio.playWin();
  } else if (net < 0) {
    state.stats.losses += 1;
    state.stats.currentStreak = 0;
    audio.playBust();
  } else {
    state.stats.pushes += 1;
    audio.playPush();
  }

  // Check VIP room unlocks based on peak bankroll
  const unlocked = checkRoomUnlocks(state);
  if (unlocked.length > 0) {
    audio.playRoomUnlock();
    showToast(`Unlocked ${unlocked[unlocked.length - 1].name}!`, 3200);
  }

  saveAppState(state);
}

function checkNeedsRebuy() {
  if (game.bankrollCents < activeRoom.minBetCents) {
    const canLower = VIP_ROOMS.some((r) => state.unlockedRooms.includes(r.id) && r.id !== activeRoom.id && game.bankrollCents >= r.minBetCents);
    $('btnRebuySwitchRoom').classList.toggle('hidden', !canLower);
    $('rebuyCopy').textContent = game.bankrollCents === 0
      ? 'You ran out of chips! Claim a free house rebuy of $1,000—no ads, no timers, free forever.'
      : `Your bankroll (${formatMoney(game.bankrollCents)}) is below ${activeRoom.name}'s ${formatMoney(activeRoom.minBetCents)} minimum.`;
    $('rebuyModal').classList.remove('hidden');
  }
}

function dealNewRound() {
  if (isAnimating) return;
  audio.unlock();
  if (game.bankrollCents < activeRoom.minBetCents) {
    checkNeedsRebuy();
    return;
  }
  const total = pendingBetCents + pendingSidePP + pendingSideP3;
  if (pendingBetCents < activeRoom.minBetCents || total > game.bankrollCents) {
    showToast(`Bet between ${formatMoney(activeRoom.minBetCents)} and ${formatMoney(activeRoom.maxBetCents)}`);
    return;
  }

  state.lastBetByRoom[activeRoom.id] = pendingBetCents;

  const snap = game.startRound(pendingBetCents, {
    perfectPairsCents: pendingSidePP,
    twentyOnePlusThreeCents: pendingSideP3
  });

  if (snap.didShuffleBeforeDeal) {
    audio.playShuffle();
    showToast('Cut card reached — New shoe shuffled');
  }

  // Show staked bankroll immediately while cards are being dealt
  displayBankrollCents = Math.max(0, state.bankrollCents - total);
  state.bankrollCents = snap.bankrollCents;
  saveAppState(state);

  animateTransition(snap, 'DEAL');
}

// ========================
// LOBBY / MODES / VIP ROOMS
// ========================
function renderLobby() {
  $('lobbyBankroll').textContent = formatMoney(game.bankrollCents);
  $('lobbyPeak').textContent = formatMoney(state.peakBankrollCents);

  // Progress bar to next locked room
  const nextRoom = VIP_ROOMS.find((r) => !state.unlockedRooms.includes(r.id));
  if (nextRoom) {
    const prevIdx = Math.max(0, VIP_ROOMS.indexOf(nextRoom) - 1);
    const floor = VIP_ROOMS[prevIdx].unlockPeakCents;
    const pct = Math.max(0, Math.min(100, ((state.peakBankrollCents - floor) / (nextRoom.unlockPeakCents - floor)) * 100));
    $('progBarFill').style.width = `${pct.toFixed(1)}%`;
    $('progCaption').textContent = `Next Room: ${nextRoom.name} at ${formatMoney(nextRoom.unlockPeakCents)} peak`;
  } else {
    $('progBarFill').style.width = '100%';
    $('progCaption').textContent = 'All 5 VIP Stakes Rooms Unlocked!';
  }

  // Rooms
  $('roomsList').innerHTML = VIP_ROOMS.map((room) => {
    const unlocked = state.unlockedRooms.includes(room.id);
    const selected = room.id === state.selectedRoom;
    return `<button class="room-card ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}" type="button" data-room="${room.id}" ${unlocked ? '' : 'disabled'}>
      <div class="room-top">
        <span class="room-name">${room.name}</span>
        <span class="room-lock">${unlocked ? (selected ? '●' : '✓') : '🔒'}</span>
      </div>
      <div class="room-tier">${room.tier}</div>
      <div class="room-stakes">${unlocked ? `${formatMoney(room.minBetCents)}–${formatMoney(room.maxBetCents)}` : `Peak ${formatMoney(room.unlockPeakCents)}`}</div>
    </button>`;
  }).join('');

  $('roomsList').querySelectorAll('.room-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.room;
      if (!state.unlockedRooms.includes(id)) return;
      state.selectedRoom = id;
      activeRoom = getRoomById(id);
      pendingBetCents = clampInitialBet();
      saveAppState(state);
      renderLobby();
    });
  });

  // Modes
  $('modesList').innerHTML = GAME_MODES.map((mode) => {
    const rulesObj = mode.id === 'custom' ? state.customRules : mode.rules;
    const edge = estimateHouseEdge(rulesObj);
    const selected = mode.id === state.selectedMode;
    const badges = mode.badges.map((b) => `<span class="rule-chip">${b}</span>`).join('');
    return `<div class="mode-card ${selected ? 'selected' : ''}">
      <button class="mode-main" type="button" data-mode="${mode.id}">
        <div class="mode-title-row">
          <span class="mode-name">${mode.name}</span>
          <span class="edge-pill">~${edge.toFixed(2)}% edge</span>
        </div>
        <div class="mode-sub">${mode.subtitle}</div>
        <div class="badge-row">${badges}</div>
      </button>
      <div class="mode-actions">
        <button class="mode-q-btn" type="button" data-guide="${mode.id}" aria-label="Explain ${mode.name}">?</button>
        ${mode.id === 'custom' ? `<button class="mode-edit-btn" type="button" data-edit-custom="1" aria-label="Edit custom rules">⚙</button>` : ''}
      </div>
    </div>`;
  }).join('');

  $('modesList').querySelectorAll('.mode-main').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modeId = btn.dataset.mode;
      state.selectedMode = modeId;
      saveAppState(state);
      if (modeId === 'custom') {
        openCustomRules();
      } else {
        applyActiveModeAndRoom();
        renderLobby();
      }
    });
  });

  $('modesList').querySelectorAll('.mode-q-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openGuide(btn.dataset.guide, 'mode');
    });
  });

  $('modesList').querySelectorAll('[data-edit-custom]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openCustomRules();
    });
  });
}

function applyActiveModeAndRoom() {
  animToken += 1;
  isAnimating = false;
  activeRules = resolveActiveRules(state.selectedMode, state.customRules, {
    sideBetsEnabled: state.settings.sideBetsEnabled,
    sidewaysDouble: state.settings.sidewaysDouble
  });
  game.updateRules(activeRules);
  game.resetForBetting();
  pendingBetCents = clampInitialBet();
  pendingSidePP = 0;
  pendingSideP3 = 0;
  visibleDealerCards = [];
  visiblePlayerHands = [];
  faceUpCardIds = new Set();
  displayBankrollCents = game.bankrollCents;
  renderTable();
}

// ========================
// VISUAL ? RULE GUIDE
// ========================
function openGuide(modeId = state.selectedMode, tab = 'mode') {
  currentGuideModeId = modeId;
  $('guideModal').classList.remove('hidden');
  renderGuideContent(tab);
}

function renderGuideContent(tab) {
  $('tabGuideMode').classList.toggle('active', tab === 'mode');
  $('tabGuideAll').classList.toggle('active', tab === 'all');

  if (tab === 'mode') {
    const g = MODE_GUIDES[currentGuideModeId] || MODE_GUIDES.vegas;
    $('guideTitle').textContent = g.title;
    $('guideTagline').textContent = g.tagline;
    $('guideContent').innerHTML = `
      <div class="guide-diagram-box">
        ${g.diagram}
        <div class="guide-caption">${g.diagramCaption}</div>
      </div>
      <ul class="guide-list">
        ${g.bullets.map((b) => `<li>${b}</li>`).join('')}
      </ul>
      <div class="guide-tip"><strong>Pro Tip:</strong> ${g.tip}</div>
    `;
  } else {
    $('guideTitle').textContent = 'All Rules & Situations';
    $('guideTagline').textContent = 'Visual reference for every real casino Blackjack situation';
    $('guideContent').innerHTML = ALL_SITUATIONS_GUIDE.map((s) => `
      <div class="situation-card">
        <div class="situation-title">${s.title}</div>
        <div class="guide-diagram-box" style="margin-bottom:4px;">${s.diagram}</div>
        <p class="situation-text">${s.text}</p>
      </div>
    `).join('');
  }
}

// ========================
// CUSTOM RULES BUILDER
// ========================
function openCustomRules() {
  $('customModal').classList.remove('hidden');
  renderCustomRulesForm();
}

function renderCustomRulesForm() {
  const cr = state.customRules;
  $('customEdgeBadge').textContent = `${estimateHouseEdge(cr).toFixed(2)}%`;

  $('customForm').innerHTML = `
    <div class="setting-group">
      <span class="setting-label">Number of Decks</span>
      <div class="seg-row" data-cr="decks">
        ${[1, 2, 4, 6, 8].map((d) => `<button class="seg-btn ${cr.decks === d ? 'active' : ''}" type="button" data-val="${d}">${d}D</button>`).join('')}
      </div>
    </div>

    <div class="setting-group">
      <span class="setting-label">Dealer Soft 17 (A + 6)</span>
      <div class="seg-row" data-cr="hitSoft17">
        <button class="seg-btn ${!cr.hitSoft17 ? 'active' : ''}" type="button" data-val="false">S17 (Stands)</button>
        <button class="seg-btn ${cr.hitSoft17 ? 'active' : ''}" type="button" data-val="true">H17 (Hits)</button>
      </div>
    </div>

    <div class="setting-group">
      <span class="setting-label">Blackjack Payout</span>
      <div class="seg-row" data-cr="blackjackPayout">
        <button class="seg-btn ${cr.blackjackPayout === 1.5 ? 'active' : ''}" type="button" data-val="1.5">3:2 (Classic)</button>
        <button class="seg-btn ${cr.blackjackPayout === 1.2 ? 'active' : ''}" type="button" data-val="1.2">6:5 (+1.39% edge)</button>
      </div>
    </div>

    <div class="setting-group">
      <span class="setting-label">Dealer Hole Card</span>
      <div class="seg-row" data-cr="holeCard">
        <button class="seg-btn ${cr.holeCard ? 'active' : ''}" type="button" data-val="true">US Peek (OBO)</button>
        <button class="seg-btn ${!cr.holeCard ? 'active' : ''}" type="button" data-val="false">No Hole Card (ENHC)</button>
      </div>
    </div>

    <div class="setting-group">
      <span class="setting-label">Double Down Rule</span>
      <div class="seg-row" data-cr="doubleRule">
        <button class="seg-btn ${cr.doubleRule === 'any2' ? 'active' : ''}" type="button" data-val="any2">Any 2 Cards</button>
        <button class="seg-btn ${cr.doubleRule === '9-11' ? 'active' : ''}" type="button" data-val="9-11">9–11 Only</button>
        <button class="seg-btn ${cr.doubleRule === '10-11' ? 'active' : ''}" type="button" data-val="10-11">10–11 Only</button>
      </div>
    </div>

    <div class="toggle-row">
      <span>Double After Split (DAS)</span>
      <button type="button" class="toggle-switch ${cr.doubleAfterSplit ? 'on' : ''}" data-cr-toggle="doubleAfterSplit"></button>
    </div>
    <div class="toggle-row">
      <span>Resplit Aces (RSA)</span>
      <button type="button" class="toggle-switch ${cr.resplitAces ? 'on' : ''}" data-cr-toggle="resplitAces"></button>
    </div>
    <div class="toggle-row">
      <span>Late Surrender (Recover 50%)</span>
      <button type="button" class="toggle-switch ${cr.surrender === 'late' ? 'on' : ''}" data-cr-surr="1"></button>
    </div>
    <div class="toggle-row">
      <span>Free Bet Mode (Free Dbl/Split · Push 22)</span>
      <button type="button" class="toggle-switch ${cr.freeBet ? 'on' : ''}" data-cr-freebet="1"></button>
    </div>
  `;

  $('customForm').querySelectorAll('.seg-row').forEach((row) => {
    const key = row.dataset.cr;
    row.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        let v = btn.dataset.val;
        if (key === 'decks' || key === 'blackjackPayout') v = Number(v);
        if (key === 'hitSoft17' || key === 'holeCard') v = v === 'true';
        state.customRules[key] = v;
        renderCustomRulesForm();
      });
    });
  });

  $('customForm').querySelectorAll('[data-cr-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.crToggle;
      state.customRules[k] = !state.customRules[k];
      renderCustomRulesForm();
    });
  });

  $('customForm').querySelector('[data-cr-surr]').addEventListener('click', () => {
    state.customRules.surrender = state.customRules.surrender === 'late' ? 'none' : 'late';
    renderCustomRulesForm();
  });

  $('customForm').querySelector('[data-cr-freebet]').addEventListener('click', () => {
    const next = !state.customRules.freeBet;
    state.customRules.freeBet = next;
    state.customRules.push22 = next;
    renderCustomRulesForm();
  });
}

// ========================
// SETTINGS & CAREER STATS
// ========================
function openSettings(tab = 'main') {
  $('settingsModal').classList.remove('hidden');
  renderSettingsContent(tab);
}

function renderSettingsContent(tab) {
  $('tabSettingsMain').classList.toggle('active', tab === 'main');
  $('tabSettingsStats').classList.toggle('active', tab === 'stats');

  if (tab === 'main') {
    const s = state.settings;
    const swatches = {
      emerald: 'linear-gradient(135deg,#16724d,#07281b)',
      midnight: 'linear-gradient(135deg,#2b303c,#07080b)',
      crimson: 'linear-gradient(135deg,#7a2232,#26070d)',
      teal: 'linear-gradient(135deg,#165e74,#071e28)'
    };

    $('settingsContent').innerHTML = `
      <div class="setting-group">
        <span class="setting-label">Table Theme</span>
        <div class="theme-picker-grid">
          ${Object.values(THEMES).map((t) => `
            <button type="button" class="theme-swatch-btn ${s.theme === t.id ? 'active' : ''}" data-set-theme="${t.id}">
              <span class="swatch-dot" style="background:${swatches[t.id]};"></span>
              <span>
                <div style="font-size:12.5px;font-weight:800;">${t.shortName}</div>
                <div style="font-size:10px;color:var(--text-muted);">${t.id === 'emerald' ? 'Default' : (t.id === 'midnight' ? 'OLED Dark' : 'Classic')}</div>
              </span>
            </button>
          `).join('')}
        </div>
      </div>

      <div class="setting-group">
        <span class="setting-label">Card Style</span>
        <div class="seg-row" data-set="cardStyle">
          <button type="button" class="seg-btn ${s.cardStyle === 'classic' ? 'active' : ''}" data-val="classic">Classic</button>
          <button type="button" class="seg-btn ${s.cardStyle === 'minimal' ? 'active' : ''}" data-val="minimal">Minimal</button>
          <button type="button" class="seg-btn ${s.cardStyle === 'fourcolor' ? 'active' : ''}" data-val="fourcolor">4-Color Suits</button>
        </div>
      </div>

      <div class="setting-group">
        <span class="setting-label">Layout Orientation</span>
        <div class="seg-row" data-set="orientation">
          <button type="button" class="seg-btn ${s.orientation === 'portrait' ? 'active' : ''}" data-val="portrait">Portrait</button>
          <button type="button" class="seg-btn ${s.orientation === 'landscape' ? 'active' : ''}" data-val="landscape">Landscape</button>
          <button type="button" class="seg-btn ${s.orientation === 'auto' ? 'active' : ''}" data-val="auto">Auto</button>
        </div>
      </div>

      <div class="setting-group">
        <div class="pace-header">
          <span class="setting-label" style="margin-bottom:0;">Deal Pace</span>
          <span id="dealPaceReadout" class="pace-readout">${describeDealPace(s.dealPace)}</span>
        </div>
        <div class="pace-slider-wrap">
          <input id="dealPaceSlider" class="pace-slider" type="range" min="1" max="100" step="1" value="${s.dealPace}" aria-label="Deal Pace" />
          <div class="pace-scale-labels">
            <span>Slow &amp; Deliberate</span>
            <span>Brisk</span>
          </div>
        </div>
      </div>

      <div class="toggle-row">
        <span>Casino Sound Effects</span>
        <button type="button" class="toggle-switch ${s.sound ? 'on' : ''}" data-set-toggle="sound"></button>
      </div>
      <div class="toggle-row">
        <span>Side Bets (Perfect Pairs & 21+3)</span>
        <button type="button" class="toggle-switch ${s.sideBetsEnabled ? 'on' : ''}" data-set-toggle="sideBetsEnabled"></button>
      </div>
      <div class="toggle-row">
        <span>Basic Strategy Coach Hint</span>
        <button type="button" class="toggle-switch ${s.strategyHint ? 'on' : ''}" data-set-toggle="strategyHint"></button>
      </div>
      <div class="toggle-row">
        <span>90° Sideways Double-Down Card</span>
        <button type="button" class="toggle-switch ${s.sidewaysDouble ? 'on' : ''}" data-set-toggle="sidewaysDouble"></button>
      </div>
    `;

    $('settingsContent').querySelectorAll('[data-set-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.settings.theme = btn.dataset.setTheme;
        saveAppState(state);
        renderSettingsContent('main');
        renderTable();
      });
    });

    $('settingsContent').querySelectorAll('.seg-row').forEach((row) => {
      const k = row.dataset.set;
      row.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.settings[k] = btn.dataset.val;
          saveAppState(state);
          renderSettingsContent('main');
          renderTable();
        });
      });
    });

    const paceSlider = $('dealPaceSlider');
    if (paceSlider) {
      paceSlider.addEventListener('input', (e) => {
        state.settings.dealPace = Number(e.target.value);
        const ro = $('dealPaceReadout');
        if (ro) ro.textContent = describeDealPace(state.settings.dealPace);
        applyThemeAndOrientation();
        saveAppState(state);
      });
      paceSlider.addEventListener('change', () => saveAppState(state));
    }

    $('settingsContent').querySelectorAll('[data-set-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.setToggle;
        state.settings[k] = !state.settings[k];
        if (k === 'sound') audio.setEnabled(state.settings.sound);
        if (k === 'sideBetsEnabled' || k === 'sidewaysDouble') {
          activeRules = resolveActiveRules(state.selectedMode, state.customRules, {
            sideBetsEnabled: state.settings.sideBetsEnabled,
            sidewaysDouble: state.settings.sidewaysDouble
          });
          game.updateRules(activeRules);
          if (!state.settings.sideBetsEnabled) {
            pendingSidePP = 0;
            pendingSideP3 = 0;
          }
        }
        saveAppState(state);
        renderSettingsContent('main');
        renderTable();
      });
    });
  } else {
    const st = state.stats;
    const winRate = st.handsPlayed > 0 ? `${Math.round((st.wins / st.handsPlayed) * 100)}%` : '—';
    $('settingsContent').innerHTML = `
      <div class="stats-grid">
        <div class="stat-tile"><div class="stat-k">Hands Played</div><div class="stat-v">${st.handsPlayed}</div></div>
        <div class="stat-tile"><div class="stat-k">Win Rate</div><div class="stat-v">${winRate}</div></div>
        <div class="stat-tile"><div class="stat-k">Wins / Losses / Pushes</div><div class="stat-v" style="font-size:14px;">${st.wins} / ${st.losses} / ${st.pushes}</div></div>
        <div class="stat-tile"><div class="stat-k">Natural Blackjacks</div><div class="stat-v">${st.blackjacks}</div></div>
        <div class="stat-tile"><div class="stat-k">Peak Bankroll</div><div class="stat-v">${formatMoney(state.peakBankrollCents)}</div></div>
        <div class="stat-tile"><div class="stat-k">Biggest Hand Win</div><div class="stat-v">${formatMoney(st.biggestWinCents)}</div></div>
        <div class="stat-tile"><div class="stat-k">Best Win Streak</div><div class="stat-v">${st.bestStreak}</div></div>
        <div class="stat-tile"><div class="stat-k">Rooms Unlocked</div><div class="stat-v">${state.unlockedRooms.length} / ${VIP_ROOMS.length}</div></div>
      </div>
      <div style="margin-top:14px;display:flex;gap:8px;">
        <button id="btnSettingsRebuy" type="button" class="ctrl-btn ctrl-primary">Free Rebuy (+$1,000)</button>
      </div>
    `;
    $('btnSettingsRebuy').addEventListener('click', () => {
      game.setBankroll(game.bankrollCents + REBUY_AMOUNT_CENTS);
      state.bankrollCents = game.bankrollCents;
      state.stats.rebuys += 1;
      saveAppState(state);
      showToast('Complimentary +$1,000 added');
      pendingBetCents = Math.max(activeRoom.minBetCents, pendingBetCents);
      renderSettingsContent('stats');
      renderTable();
    });
  }
}

// ========================
// WIRE EVENT HANDLERS
// ========================
$('btnLobby').addEventListener('click', () => { renderLobby(); $('lobbyModal').classList.remove('hidden'); });
$('btnCloseLobby').addEventListener('click', () => $('lobbyModal').classList.add('hidden'));
$('btnPlaySelected').addEventListener('click', () => {
  applyActiveModeAndRoom();
  $('lobbyModal').classList.add('hidden');
  checkNeedsRebuy();
});
$('btnOpenAllRules').addEventListener('click', () => openGuide(state.selectedMode, 'all'));
$('btnQuickGuide').addEventListener('click', () => openGuide(state.selectedMode, 'mode'));
$('btnCloseGuide').addEventListener('click', () => $('guideModal').classList.add('hidden'));
$('btnGuideGotIt').addEventListener('click', () => $('guideModal').classList.add('hidden'));
$('tabGuideMode').addEventListener('click', () => renderGuideContent('mode'));
$('tabGuideAll').addEventListener('click', () => renderGuideContent('all'));

$('btnCloseCustom').addEventListener('click', () => $('customModal').classList.add('hidden'));
$('btnSaveCustom').addEventListener('click', () => {
  state.selectedMode = 'custom';
  saveAppState(state);
  applyActiveModeAndRoom();
  $('customModal').classList.add('hidden');
  $('lobbyModal').classList.add('hidden');
  showToast('Custom table rules active');
});

$('btnSettings').addEventListener('click', () => openSettings('main'));
$('btnBankroll').addEventListener('click', () => openSettings('stats'));
$('btnCloseSettings').addEventListener('click', () => $('settingsModal').classList.add('hidden'));
$('tabSettingsMain').addEventListener('click', () => renderSettingsContent('main'));
$('tabSettingsStats').addEventListener('click', () => renderSettingsContent('stats'));

// Betting buttons
$('btnClearBet').addEventListener('click', () => {
  pendingBetCents = 0;
  pendingSidePP = 0;
  pendingSideP3 = 0;
  audio.playChipClick();
  renderTable();
});
$('btnRebet').addEventListener('click', () => {
  pendingBetCents = clampInitialBet();
  audio.playChipClick();
  renderTable();
});
$('btnHalf').addEventListener('click', () => {
  pendingBetCents = Math.max(activeRoom.minBetCents, Math.floor(pendingBetCents / 200) * 100);
  audio.playChipClick();
  renderTable();
});
$('btnDeal').addEventListener('click', dealNewRound);

// Side bet circle taps (cycle $0 -> min -> 2x min -> 5x min -> $0)
function cycleSideBet(which) {
  if (game.phase !== PHASES.BETTING || !game.rules.sideBetsEnabled) return;
  audio.unlock();
  const base = activeRoom.minBetCents;
  const steps = [0, base, base * 2, base * 5];
  const cur = which === 'pp' ? pendingSidePP : pendingSideP3;
  const idx = steps.indexOf(cur);
  let next = steps[(idx + 1) % steps.length];
  const other = (which === 'pp' ? pendingSideP3 : pendingSidePP) + pendingBetCents;
  if (other + next > game.bankrollCents) next = 0;
  if (which === 'pp') pendingSidePP = next;
  else pendingSideP3 = next;
  audio.playChipClick();
  renderTable();
}
$('sideBetPP').addEventListener('click', () => cycleSideBet('pp'));
$('sideBet213').addEventListener('click', () => cycleSideBet('p3'));

// Insurance / Even Money
$('btnInsYes').addEventListener('click', () => {
  if (isAnimating) return;
  audio.unlock();
  const snap = game.respondInsurance(true);
  state.bankrollCents = snap.bankrollCents;
  saveAppState(state);
  animateTransition(snap, 'ACTION');
});
$('btnInsNo').addEventListener('click', () => {
  if (isAnimating) return;
  audio.unlock();
  const snap = game.respondInsurance(false);
  state.bankrollCents = snap.bankrollCents;
  saveAppState(state);
  animateTransition(snap, 'ACTION');
});

// Gameplay actions
function runAction(fn, sfx) {
  if (isAnimating) return;
  audio.unlock();
  if (sfx) sfx();
  const snap = fn();
  state.bankrollCents = snap.bankrollCents;
  saveAppState(state);
  animateTransition(snap, 'ACTION');
}
$('btnHit').addEventListener('click', () => runAction(() => game.hit()));
$('btnStand').addEventListener('click', () => runAction(() => game.stand()));
$('btnDouble').addEventListener('click', () => {
  if (isAnimating) return;
  audio.unlock();
  const isFree = Boolean(game.getLegalActions()?.isFreeDouble);
  if (!isFree) {
    const bankRect = $('btnBankroll')?.getBoundingClientRect();
    const betRect = $('mainBetCircle')?.getBoundingClientRect();
    audio.playChipToss();
    flyChipEffect(bankRect, betRect, activeRoom.chipsCents[1] || activeRoom.minBetCents, { duration: 220, arcLift: -18, endScale: 0.88, fadeOut: true })
      .then(() => bounceBetStack());
  }
  runAction(() => game.doubleDown());
});
$('btnSplit').addEventListener('click', () => runAction(() => game.split()));
$('btnSurrender').addEventListener('click', () => runAction(() => game.surrender(), () => audio.playChipSweep()));

// Round Over (sweep existing cards into the Top-Left Discard Pile!)
$('btnNewHand').addEventListener('click', async () => {
  if (isAnimating) return;
  isAnimating = true;
  await sweepTableCardsToDiscard();
  isAnimating = false;
  animToken += 1;
  visibleDealerCards = [];
  visiblePlayerHands = [];
  faceUpCardIds = new Set();
  game.resetForBetting();
  pendingBetCents = clampInitialBet();
  if (game.bankrollCents < activeRoom.minBetCents) {
    renderTable();
    checkNeedsRebuy();
  } else {
    dealNewRound();
  }
});
$('btnChangeBet').addEventListener('click', async () => {
  if (isAnimating) return;
  isAnimating = true;
  await sweepTableCardsToDiscard();
  isAnimating = false;
  animToken += 1;
  visibleDealerCards = [];
  visiblePlayerHands = [];
  faceUpCardIds = new Set();
  game.resetForBetting();
  pendingBetCents = clampInitialBet();
  renderTable();
  checkNeedsRebuy();
});

// Free Rebuy Modal
$('btnAcceptRebuy').addEventListener('click', () => {
  game.setBankroll(game.bankrollCents + REBUY_AMOUNT_CENTS);
  state.bankrollCents = game.bankrollCents;
  state.stats.rebuys += 1;
  pendingBetCents = clampInitialBet();
  saveAppState(state);
  $('rebuyModal').classList.add('hidden');
  showToast('Complimentary +$1,000 chip refill!');
  renderTable();
});
$('btnRebuySwitchRoom').addEventListener('click', () => {
  const lower = [...VIP_ROOMS].reverse().find((r) => state.unlockedRooms.includes(r.id) && game.bankrollCents >= r.minBetCents);
  if (lower) {
    state.selectedRoom = lower.id;
    activeRoom = lower;
    pendingBetCents = clampInitialBet();
    saveAppState(state);
  }
  $('rebuyModal').classList.add('hidden');
  renderTable();
});

// iOS Home Screen Install Banner
const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
if (!isStandalone && !state.installBannerDismissed) {
  $('installBanner').classList.remove('hidden');
}
$('btnDismissInstall').addEventListener('click', () => {
  state.installBannerDismissed = true;
  saveAppState(state);
  $('installBanner').classList.add('hidden');
});

// Register Service Worker for 100% offline play forever & auto-upgrade open tabs
if ('serviceWorker' in navigator) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!refreshing) {
      refreshing = true;
      window.location.reload();
    }
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.update().catch(() => {});
      if (reg.active || reg.installing) {
        if (!isStandalone && !state.installBannerDismissed) {
          $('installText').innerHTML = '<strong>✓ Offline Ready</strong> — Tap <strong>Share ↑</strong> → <strong>Add to Home Screen</strong>';
        }
      }
    }).catch(() => {});
  });
}

// Initial render & show Game Mode Lobby on launch
renderTable();
renderLobby();
