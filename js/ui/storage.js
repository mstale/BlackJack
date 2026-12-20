import { DEFAULT_CUSTOM_RULES, STARTING_BANKROLL_CENTS, VIP_ROOMS } from '../engine/constants.js';

const STORAGE_KEY = 'mc_blackjack_pwa_v1';

export function createDefaultState() {
  return {
    version: 1,
    bankrollCents: STARTING_BANKROLL_CENTS,
    peakBankrollCents: STARTING_BANKROLL_CENTS,
    unlockedRooms: ['main'],
    selectedMode: 'vegas',
    selectedRoom: 'main',
    lastBetByRoom: {
      main: 2500,
      velvet: 5000,
      salon: 20000,
      penthouse: 100000,
      prive: 500000
    },
    customRules: { ...DEFAULT_CUSTOM_RULES },
    settings: {
      theme: 'emerald',        // Default: Monte Carlo Emerald
      cardStyle: 'classic',    // classic | minimal | fourcolor
      orientation: 'portrait', // portrait | landscape | auto
      sound: true,
      dealPace: 32,            // 1 (Ultra-Slow) .. 100 (Brisk), 32 = Slow & Smooth default
      sideBetsEnabled: false,
      strategyHint: false,
      sidewaysDouble: true
    },
    stats: {
      handsPlayed: 0,
      wins: 0,
      losses: 0,
      pushes: 0,
      blackjacks: 0,
      surrenders: 0,
      rebuys: 0,
      currentStreak: 0,
      bestStreak: 0,
      biggestWinCents: 0
    },
    installBannerDismissed: false
  };
}

export function loadAppState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw);
    const def = createDefaultState();
    const merged = {
      ...def,
      ...parsed,
      lastBetByRoom: { ...def.lastBetByRoom, ...(parsed.lastBetByRoom || {}) },
      customRules: { ...def.customRules, ...(parsed.customRules || {}) },
      settings: { ...def.settings, ...(parsed.settings || {}) },
      stats: { ...def.stats, ...(parsed.stats || {}) },
      unlockedRooms: Array.isArray(parsed.unlockedRooms) && parsed.unlockedRooms.length > 0
        ? Array.from(new Set(['main', ...parsed.unlockedRooms]))
        : ['main']
    };
    if (typeof merged.settings.dealPace !== 'number' || Number.isNaN(merged.settings.dealPace)) {
      merged.settings.dealPace = parsed?.settings?.speed === 'fast' ? 72 : 32;
    }
    return merged;
  } catch {
    return createDefaultState();
  }
}

export function saveAppState(state) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors in restricted browsing modes
  }
}

export function checkRoomUnlocks(state) {
  const newlyUnlocked = [];
  if (state.bankrollCents > state.peakBankrollCents) {
    state.peakBankrollCents = state.bankrollCents;
  }
  for (const room of VIP_ROOMS) {
    if (state.peakBankrollCents >= room.unlockPeakCents && !state.unlockedRooms.includes(room.id)) {
      state.unlockedRooms.push(room.id);
      newlyUnlocked.push(room);
    }
  }
  return newlyUnlocked;
}
