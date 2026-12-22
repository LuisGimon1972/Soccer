<template>
  <main class="soccer-page">
    <SoccerHud
      :hud="hud"
      @toggle-mute="handleToggleMute"
      @toggle-pause="handleTogglePause"
      @restart="handleStartMatch"
      @exit="handleExitToMenu"
    />

    <section class="stage-wrapper">
      <SoccerCanvas ref="canvasComponentRef" />

      <SoccerOverlays
        :hud="hud"
        @start-match="handleStartMatch"
        @start-tournament="handleStartTournament"
        @advance-tournament="handleAdvanceTournament"
        @resume-match="handleTogglePause"
        @restart-match="handleStartMatch"
        @exit-menu="handleExitToMenu"
        @select-mode="handleSelectMode"
        @select-difficulty="handleSelectDifficulty"
        @select-duration="handleSelectDuration"
      />
    </section>

    <div v-if="isTouchOverlayVisible" class="mobile-controls-overlay">
      <div class="mobile-dpad">
        <div v-for="dir in dpadButtons" :key="dir.id" :class="dir.slotClass">
          <q-btn
            color="orange"
            :icon="dir.icon"
            size="md"
            unelevated
            class="dpad-btn"
            @mousedown="setMove(dir.dx, dir.dy)"
            @mouseup="setMove(0, 0)"
            @mouseleave="setMove(0, 0)"
            @touchstart.prevent="setMove(dir.dx, dir.dy)"
            @touchend.prevent="setMove(0, 0)"
            @touchcancel.prevent="setMove(0, 0)"
          />
        </div>
      </div>

      <div class="mobile-actions">
        <q-btn
          color="red-6"
          text-color="white"
          icon="sports_soccer"
          label="Shoot"
          unelevated
          no-caps
          class="mobile-action-btn mobile-action-btn--kick"
          @mousedown="setKickHeld(true)"
          @mouseup="releaseKick()"
          @mouseleave="releaseKick()"
          @touchstart.prevent="setKickHeld(true)"
          @touchend.prevent="releaseKick()"
          @touchcancel.prevent="releaseKick()"
        />

        <q-btn
          color="blue-7"
          text-color="white"
          icon="call_made"
          label="Pass"
          unelevated
          no-caps
          class="mobile-action-btn"
          @mousedown="triggerPass()"
          @touchstart.prevent="triggerPass()"
        />

        <q-btn
          color="amber-8"
          text-color="white"
          icon="bolt"
          label="Sprint"
          unelevated
          no-caps
          class="mobile-action-btn"
          @mousedown="setSprint(true)"
          @mouseup="setSprint(false)"
          @mouseleave="setSprint(false)"
          @touchstart.prevent="setSprint(true)"
          @touchend.prevent="setSprint(false)"
          @touchcancel.prevent="setSprint(false)"
        />

        <q-btn
          color="teal-7"
          text-color="white"
          icon="swap_horiz"
          label="Switch"
          unelevated
          no-caps
          class="mobile-action-btn"
          @mousedown="triggerSwitchPlayer()"
          @touchstart.prevent="triggerSwitchPlayer()"
        />
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import SoccerCanvas from '../components/soccer/SoccerCanvas.vue';
import SoccerHud from '../components/soccer/SoccerHud.vue';
import SoccerOverlays from '../components/soccer/SoccerOverlays.vue';
import { useGamePix } from '../composables/useGamePix';
import { useSoccerControls } from '../composables/useSoccerControls';
import { createEmptyInput } from '../game/soccer/soccerAi';
import { SoccerEngine } from '../game/soccer/SoccerEngine';
import { PITCH_CONFIG, SOCCER_RUNTIME_CONFIG } from '../game/soccer/soccerConfig';
import type {
  DifficultyLevel,
  GameMode,
  SoccerHudSnapshot,
  SoccerInputState,
  TeamId,
} from '../game/soccer/soccerTypes';

type HudWithOptionalDuration = SoccerHudSnapshot & {
  matchDurationSeconds?: number;
};

interface SoccerPageEngine {
  setMode: (mode: GameMode) => void;
  startMatch: () => void;
  setDifficulty: (difficulty: DifficultyLevel) => void;
  setMatchDuration?: (seconds: number) => void;
  startTournamentMode?: (humanTeam?: TeamId) => void;
  startKnockoutTournament?: (humanTeam?: TeamId) => void;
  advanceTournamentMatch?: () => void;
  togglePause: () => void;
  exitToMenu: () => void;
  toggleMute: () => void;
  setMuted?: (muted: boolean) => void;
  setPlayerInputs: (p1: SoccerInputState, p2: SoccerInputState) => void;
  dispose: () => void;
}

interface DpadButtonSpec {
  id: 'up' | 'left' | 'down' | 'right';
  icon: string;
  dx: number;
  dy: number;
  slotClass: string;
}

const dpadButtons: readonly DpadButtonSpec[] = [
  { id: 'up', icon: 'arrow_upward', dx: 0, dy: -1, slotClass: 'dpad-slot dpad-slot--up' },
  { id: 'left', icon: 'arrow_back', dx: -1, dy: 0, slotClass: 'dpad-slot dpad-slot--left' },
  { id: 'down', icon: 'arrow_downward', dx: 0, dy: 1, slotClass: 'dpad-slot dpad-slot--down' },
  {
    id: 'right',
    icon: 'arrow_forward',
    dx: 1,
    dy: 0,
    slotClass: 'dpad-slot dpad-slot--right',
  },
] as const;

function createInitialHudState(
  durationSeconds: number = PITCH_CONFIG.matchDurationSeconds,
): HudWithOptionalDuration {
  const defaultMode = SOCCER_RUNTIME_CONFIG.defaultMode;
  return {
    running: false,
    paused: false,
    finished: false,
    victory: false,
    mode: defaultMode,
    humanTeam: defaultMode === 'pve' ? 'team2' : 'team1',
    player1Score: 0,
    player2Score: 0,
    bestGoalDiff: 0,
    timeLeft: durationSeconds,
    matchDurationSeconds: durationSeconds,
    difficulty: SOCCER_RUNTIME_CONFIG.defaultDifficulty,
    isMuted: false,
    mobileSupported: true,
    goldenGoal: false,
    tournament: null,
  };
}

function mergeInputStates(base: SoccerInputState, touch: SoccerInputState): SoccerInputState {
  const moveX = Math.max(-1, Math.min(1, base.moveX + touch.moveX));
  const moveY = Math.max(-1, Math.min(1, base.moveY + touch.moveY));

  return {
    moveX,
    moveY,
    sprint: base.sprint || touch.sprint,
    kickHeld: base.kickHeld || touch.kickHeld,
    kickJustReleased: base.kickJustReleased || touch.kickJustReleased,
    passJustPressed: base.passJustPressed || touch.passJustPressed,
    switchPlayer: base.switchPlayer || touch.switchPlayer,
  };
}

const canvasComponentRef = ref<InstanceType<typeof SoccerCanvas> | null>(null);
const engineRef = ref<SoccerPageEngine | null>(null);
const tournamentSelectedInMenu = ref(false);
const isTransitioningMatch = ref(false);

let isDisposing = false;
let pausedForAd = false;
let userMutedBeforeAd: boolean | null = null;
let previousTotalGoals = 0;
let previousFinished = false;
let previousRunning = false;
let lastGameplayStateSent: boolean | null = null;

const latestKeyboardInputs = ref<{ p1: SoccerInputState; p2: SoccerInputState }>({
  p1: createEmptyInput(),
  p2: createEmptyInput(),
});

const touchP1Input = ref<SoccerInputState>(createEmptyInput());
const touchP2Input = ref<SoccerInputState>(createEmptyInput());
const hud = ref<HudWithOptionalDuration>(createInitialHudState());

const isInputLocked = computed(() => gamepix.isShowingAd.value || isTransitioningMatch.value);

const isTouchOverlayVisible = computed(
  () => hud.value.running && !hud.value.paused && !hud.value.finished && !isInputLocked.value,
);

function syncGameplayLifecycle(active: boolean): void {
  if (lastGameplayStateSent === active) return;
  lastGameplayStateSent = active;
  if (active) {
    gamepix.gameplayStart();
  } else {
    gamepix.gameplayStop();
  }
}

// Dentro de setEngineMutedSafe:
function setEngineMutedSafe(muted: boolean): void {
  const engine = engineRef.value;
  if (!engine) return;
  if (typeof engine.setMuted === 'function') {
    engine.setMuted(muted);
  } else if (hud.value.isMuted !== muted) {
    engine.toggleMute();
  }
}

const gamepix = useGamePix({
  onPauseGame: () => {
    resetTouchInputs();
    syncGameplayLifecycle(false);
    if (hud.value.running && !hud.value.paused && !hud.value.finished) {
      pausedForAd = true;
      engineRef.value?.togglePause();
    }
  },
  onResumeGame: () => {
    if (pausedForAd && hud.value.running && hud.value.paused && !hud.value.finished) {
      engineRef.value?.togglePause();
    }
    pausedForAd = false;
    if (hud.value.running && !hud.value.paused && !hud.value.finished) {
      syncGameplayLifecycle(true);
    }
  },
  onMuteAudio: () => {
    if (userMutedBeforeAd === null) {
      userMutedBeforeAd = hud.value.isMuted;
    }
    setEngineMutedSafe(true);
  },
  onUnmuteAudio: () => {
    const shouldStayMuted = userMutedBeforeAd ?? hud.value.isMuted;
    userMutedBeforeAd = null;
    setEngineMutedSafe(shouldStayMuted);
  },
});

function consumeOneShotTouchFlags(input: SoccerInputState): void {
  input.kickJustReleased = false;
  input.passJustPressed = false;
  input.switchPlayer = false;
}

function flushCombinedInputs(): void {
  const engine = engineRef.value;
  if (!engine || isInputLocked.value) return;

  const combinedP1 = mergeInputStates(latestKeyboardInputs.value.p1, touchP1Input.value);
  const combinedP2 = mergeInputStates(latestKeyboardInputs.value.p2, touchP2Input.value);

  engine.setPlayerInputs(combinedP1, combinedP2);

  consumeOneShotTouchFlags(touchP1Input.value);
  consumeOneShotTouchFlags(touchP2Input.value);
}

function setMove(dx: number, dy: number): void {
  if (isInputLocked.value) return;
  touchP1Input.value.moveX = dx;
  touchP1Input.value.moveY = dy;
  flushCombinedInputs();
}

function setKickHeld(held: boolean): void {
  if (isInputLocked.value) return;
  touchP1Input.value.kickHeld = held;
  flushCombinedInputs();
}

function releaseKick(): void {
  if (touchP1Input.value.kickHeld) {
    touchP1Input.value.kickHeld = false;
    touchP1Input.value.kickJustReleased = true;
    flushCombinedInputs();
  }
}

function triggerPass(): void {
  if (isInputLocked.value) return;
  touchP1Input.value.passJustPressed = true;
  flushCombinedInputs();
}

function setSprint(active: boolean): void {
  if (isInputLocked.value) return;
  touchP1Input.value.sprint = active;
  flushCombinedInputs();
}

function triggerSwitchPlayer(): void {
  if (isInputLocked.value) return;
  touchP1Input.value.switchPlayer = true;
  flushCombinedInputs();
}

function resetTouchInputs(): void {
  touchP1Input.value = createEmptyInput();
  touchP2Input.value = createEmptyInput();
  const engine = engineRef.value;
  if (engine) {
    const combinedP1 = mergeInputStates(latestKeyboardInputs.value.p1, touchP1Input.value);
    const combinedP2 = mergeInputStates(latestKeyboardInputs.value.p2, touchP2Input.value);
    engine.setPlayerInputs(combinedP1, combinedP2);
  }
}

const { emitNow } = useSoccerControls({
  getMode: () => (hud.value.mode === 'tournament' ? 'pve' : hud.value.mode),
  isMatchActive: () => isTouchOverlayVisible.value,
  onInputsChange: (p1, p2) => {
    if (isInputLocked.value) return;
    latestKeyboardInputs.value = { p1: { ...p1 }, p2: { ...p2 } };
    flushCombinedInputs();
  },
});

function startTournamentOnEngine(engine: SoccerPageEngine, humanTeam: TeamId): void {
  if (typeof engine.startTournamentMode === 'function') {
    engine.startTournamentMode(humanTeam);
  } else if (typeof engine.startKnockoutTournament === 'function') {
    engine.startKnockoutTournament(humanTeam);
  } else {
    engine.setMode('tournament');
    engine.startMatch();
  }
}

function getPlayerScoreForSdk(snapshot: HudWithOptionalDuration): number {
  return snapshot.humanTeam === 'team2' ? snapshot.player2Score : snapshot.player1Score;
}

function getTournamentStageNumber(snapshot: HudWithOptionalDuration): number {
  const tournament = snapshot.tournament;
  if (!tournament) return 1;

  const normalizedLabel = tournament.stageLabel.toLowerCase();
  if (
    normalizedLabel.includes('final') &&
    !normalizedLabel.includes('semi') &&
    !normalizedLabel.includes('quarter')
  ) {
    return 3;
  }
  if (normalizedLabel.includes('semi')) {
    return 2;
  }

  const playedMatches = tournament.matches.filter(
    (match) => match.homeScore !== null && match.awayScore !== null,
  ).length;

  return Math.max(1, playedMatches + 1);
}

async function handleStartMatch(): Promise<void> {
  if (isInputLocked.value) return;
  isTransitioningMatch.value = true;
  resetTouchInputs();
  syncGameplayLifecycle(false);

  try {
    if (hud.value.finished) {
      await gamepix.showInterstitial();
      if (isDisposing) return;
    }

    if (hud.value.mode === 'tournament' || tournamentSelectedInMenu.value) {
      runStartTournament('team2');
      return;
    }

    previousTotalGoals = 0;
    previousFinished = false;
    engineRef.value?.startMatch();
    emitNow();
  } finally {
    isTransitioningMatch.value = false;
  }
}

function runStartTournament(humanTeam: TeamId): void {
  const engine = engineRef.value;
  if (!engine) return;

  previousTotalGoals = 0;
  previousFinished = false;
  tournamentSelectedInMenu.value = true;
  startTournamentOnEngine(engine, humanTeam);

  hud.value = {
    ...hud.value,
    mode: 'tournament',
    humanTeam,
  };

  emitNow();
}

async function handleStartTournament(humanTeam: TeamId = 'team2'): Promise<void> {
  if (!engineRef.value || isInputLocked.value) return;
  isTransitioningMatch.value = true;
  resetTouchInputs();
  syncGameplayLifecycle(false);

  try {
    if (hud.value.finished) {
      await gamepix.showInterstitial();
      if (isDisposing) return;
    }
    runStartTournament(humanTeam);
  } finally {
    isTransitioningMatch.value = false;
  }
}

async function handleAdvanceTournament(): Promise<void> {
  if (isInputLocked.value) return;
  isTransitioningMatch.value = true;
  resetTouchInputs();
  syncGameplayLifecycle(false);

  try {
    await gamepix.showInterstitial();
    if (isDisposing) return;

    previousTotalGoals = 0;
    previousFinished = false;
    engineRef.value?.advanceTournamentMatch?.();
    emitNow();
  } finally {
    isTransitioningMatch.value = false;
  }
}

function handleTogglePause(): void {
  if (isInputLocked.value) return;
  resetTouchInputs();
  engineRef.value?.togglePause();
  emitNow();
}

async function handleExitToMenu(): Promise<void> {
  if (gamepix.isShowingAd.value) return;
  const shouldShowAd = hud.value.finished;

  isTransitioningMatch.value = true;
  resetTouchInputs();
  pausedForAd = false;
  userMutedBeforeAd = null;
  previousTotalGoals = 0;
  previousFinished = false;
  previousRunning = false;
  tournamentSelectedInMenu.value = false;
  syncGameplayLifecycle(false);

  try {
    if (shouldShowAd) {
      await gamepix.showInterstitial();
      if (isDisposing) return;
    }

    engineRef.value?.exitToMenu();

    hud.value = {
      ...createInitialHudState(hud.value.matchDurationSeconds),
      difficulty: hud.value.difficulty,
      isMuted: hud.value.isMuted,
      bestGoalDiff: hud.value.bestGoalDiff,
    };
  } finally {
    isTransitioningMatch.value = false;
  }
}

function handleToggleMute(): void {
  engineRef.value?.toggleMute();
}

function handleSelectMode(mode: GameMode): void {
  if (mode === 'tournament') {
    tournamentSelectedInMenu.value = true;
    hud.value = {
      ...hud.value,
      mode: 'tournament',
      humanTeam: 'team2',
    };
    engineRef.value?.setMode('tournament');
    return;
  }

  tournamentSelectedInMenu.value = false;
  engineRef.value?.setMode(mode);
  hud.value = {
    ...hud.value,
    mode,
    humanTeam: mode === 'pve' ? 'team2' : 'team1',
  };
}

function handleSelectDifficulty(difficulty: DifficultyLevel): void {
  engineRef.value?.setDifficulty(difficulty);
}

function handleSelectDuration(durationSeconds: number): void {
  engineRef.value?.setMatchDuration?.(durationSeconds);

  if (!hud.value.running && !hud.value.finished) {
    hud.value = {
      ...hud.value,
      matchDurationSeconds: durationSeconds,
      timeLeft: durationSeconds,
    };
  }
}

function handleGlobalKeyDown(event: KeyboardEvent): void {
  if (isInputLocked.value) {
    if (event.code === 'Escape') {
      event.preventDefault();
    }
    return;
  }
  if (event.code === 'Escape' && (hud.value.running || hud.value.paused)) {
    event.preventDefault();
    handleTogglePause();
  }
}

function resolveCanvasElement(): HTMLCanvasElement | null {
  const comp = canvasComponentRef.value;

  if (comp?.canvasRef instanceof HTMLCanvasElement) {
    return comp.canvasRef;
  }

  if (comp?.$el instanceof HTMLCanvasElement) {
    return comp.$el;
  }

  if (comp?.$el instanceof Element) {
    return comp.$el.querySelector('canvas');
  }

  return null;
}

onMounted(() => {
  isDisposing = false;
  window.addEventListener('keydown', handleGlobalKeyDown);
  window.addEventListener('blur', resetTouchInputs);

  gamepix.init();

  const canvasEl = resolveCanvasElement();
  if (!canvasEl) {
    console.warn('[SoccerGamePage] Canvas element not found on mount.');
    return;
  }

  const createdEngine = new SoccerEngine(canvasEl, (snapshot) => {
    if (isDisposing) return;

    const isTournamentActive = Boolean(
      tournamentSelectedInMenu.value ||
      snapshot.tournament?.active ||
      snapshot.tournament?.championName ||
      snapshot.tournament?.eliminated,
    );

    const nextHud: HudWithOptionalDuration = {
      ...hud.value,
      ...snapshot,
      mode: isTournamentActive ? 'tournament' : snapshot.mode,
      mobileSupported: true,
    };
    hud.value = nextHud;

    const totalGoals = nextHud.player1Score + nextHud.player2Score;
    if (totalGoals > previousTotalGoals) {
      previousTotalGoals = totalGoals;
      gamepix.syncProgress(getTournamentStageNumber(nextHud), getPlayerScoreForSdk(nextHud));
      gamepix.notifyHappyMoment();
    }

    const isActivelyPlaying = nextHud.running && !nextHud.paused && !nextHud.finished;
    if (isActivelyPlaying !== previousRunning) {
      previousRunning = isActivelyPlaying;
      syncGameplayLifecycle(isActivelyPlaying);
    }

    if (nextHud.finished && !previousFinished) {
      previousFinished = true;
      gamepix.syncProgress(getTournamentStageNumber(nextHud), getPlayerScoreForSdk(nextHud));
      if (nextHud.victory) {
        gamepix.notifyHappyMoment();
      }
    } else if (!nextHud.finished) {
      previousFinished = false;
    }
  });

  engineRef.value = createdEngine;
  emitNow();
});

onBeforeUnmount(() => {
  isDisposing = true;
  isTransitioningMatch.value = false;
  pausedForAd = false;
  userMutedBeforeAd = null;
  lastGameplayStateSent = null;
  window.removeEventListener('keydown', handleGlobalKeyDown);
  window.removeEventListener('blur', resetTouchInputs);
  gamepix.gameplayStop();
  engineRef.value?.dispose();
  engineRef.value = null;
});
</script>

<style scoped>
.soccer-page {
  width: 100%;
  max-width: 100%;
  height: 100%;
  max-height: 100%;
  min-height: 0;
  padding: clamp(4px, 1vh, 10px) clamp(6px, 1.5vw, 14px);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: center;
  gap: clamp(4px, 0.8vh, 8px);
  background: radial-gradient(circle at top, #132238 0%, #070b12 72%);
  color: #f8fafc;
  box-sizing: border-box;
  overflow: hidden;
}

.soccer-page :deep(.soccer-hud),
.soccer-page > :first-child {
  flex: 0 0 auto;
  width: 100%;
  max-width: 960px;
}

.stage-wrapper {
  position: relative;
  flex: 1 1 auto;
  width: 100%;
  max-width: 960px;
  min-height: 0;
  margin: 0 auto;
  border-radius: 12px;
  overflow: hidden;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
}

.stage-wrapper :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.soccer-page :deep(button) {
  appearance: none;
  -webkit-appearance: none;
  font-family: inherit;
  visibility: visible;
}

.mobile-controls-overlay {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 9500;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px calc(6px + env(safe-area-inset-bottom, 0px));
  pointer-events: none;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}

.mobile-dpad {
  display: grid;
  grid-template-columns: repeat(3, 40px);
  grid-template-rows: repeat(2, 40px);
  gap: 3px;
  align-items: center;
  justify-items: center;
  pointer-events: auto;
}

.dpad-slot--up {
  grid-column: 2;
  grid-row: 1;
}

.dpad-slot--left {
  grid-column: 1;
  grid-row: 2;
}

.dpad-slot--down {
  grid-column: 2;
  grid-row: 2;
}

.dpad-slot--right {
  grid-column: 3;
  grid-row: 2;
}

.dpad-btn {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
}

.mobile-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(64px, auto));
  gap: 6px;
  pointer-events: auto;
}

.mobile-action-btn {
  min-height: 36px;
  padding: 0 10px;
  border-radius: 10px;
  font-size: 11px;
  font-weight: 800;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
}

.mobile-action-btn--kick {
  min-height: 38px;
}

@media (max-height: 460px) {
  .soccer-page {
    padding: 4px 8px;
    gap: 3px;
  }

  .mobile-controls-overlay {
    padding: 4px 8px calc(4px + env(safe-area-inset-bottom, 0px));
  }

  .mobile-dpad {
    grid-template-columns: repeat(3, 34px);
    grid-template-rows: repeat(2, 34px);
  }

  .dpad-btn {
    width: 34px;
    height: 34px;
  }

  .mobile-action-btn {
    min-height: 32px;
    padding: 0 7px;
    font-size: 10px;
  }
}

@media (max-width: 480px) {
  .soccer-page {
    padding: 6px 8px;
  }

  .mobile-actions {
    grid-template-columns: repeat(2, minmax(60px, 1fr));
    gap: 5px;
  }

  .mobile-action-btn {
    min-height: 34px;
    padding: 0 7px;
    font-size: 10px;
  }
}
</style>
