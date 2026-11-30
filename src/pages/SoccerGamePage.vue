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

    <div v-if="hud.running && !hud.paused && !hud.finished" class="mobile-controls-overlay">
      <div class="mobile-dpad">
        <div style="grid-column: 2; grid-row: 1">
          <q-btn
            color="orange"
            icon="arrow_upward"
            size="md"
            unelevated
            class="dpad-btn"
            @mousedown="setMove(0, -1)"
            @mouseup="setMove(0, 0)"
            @mouseleave="setMove(0, 0)"
            @touchstart.prevent="setMove(0, -1)"
            @touchend.prevent="setMove(0, 0)"
            @touchcancel.prevent="setMove(0, 0)"
          />
        </div>

        <div style="grid-column: 1; grid-row: 2; margin-top: -15px; margin-left: 15px">
          <q-btn
            style="margin-top: 8px; margin-left: -10px"
            color="orange"
            icon="arrow_back"
            size="md"
            unelevated
            class="dpad-btn"
            @mousedown="setMove(-1, 0)"
            @mouseup="setMove(0, 0)"
            @mouseleave="setMove(0, 0)"
            @touchstart.prevent="setMove(-1, 0)"
            @touchend.prevent="setMove(0, 0)"
            @touchcancel.prevent="setMove(0, 0)"
          />
        </div>

        <!-- Baixo -->
        <div style="grid-column: 2; grid-row: 2; margin-top: -15px">
          <q-btn
            style="margin-top: 8px"
            color="orange"
            icon="arrow_downward"
            size="md"
            unelevated
            class="dpad-btn"
            @mousedown="setMove(0, 1)"
            @mouseup="setMove(0, 0)"
            @mouseleave="setMove(0, 0)"
            @touchstart.prevent="setMove(0, 1)"
            @touchend.prevent="setMove(0, 0)"
            @touchcancel.prevent="setMove(0, 0)"
          />
        </div>

        <div style="grid-column: 3; grid-row: 2; margin-top: -15px; margin-left: -15px">
          <q-btn
            style="margin-top: 8px; margin-left: 9px"
            color="orange"
            icon="arrow_forward"
            size="md"
            unelevated
            class="dpad-btn"
            @mousedown="setMove(1, 0)"
            @mouseup="setMove(0, 0)"
            @mouseleave="setMove(0, 0)"
            @touchstart.prevent="setMove(1, 0)"
            @touchend.prevent="setMove(0, 0)"
            @touchcancel.prevent="setMove(0, 0)"
          />
        </div>
      </div>

      <!-- Botões de ação -->
      <div class="mobile-actions">
        <q-btn
          color="red-6"
          text-color="white"
          icon="sports_soccer"
          label="Chutar"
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
          label="Passar"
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
          label="Trocar"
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
import { onBeforeUnmount, onMounted, ref } from 'vue';
import SoccerCanvas from '../components/soccer/SoccerCanvas.vue';
import SoccerHud from '../components/soccer/SoccerHud.vue';
import SoccerOverlays from '../components/soccer/SoccerOverlays.vue';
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

type EngineWithTournament = SoccerEngine & {
  setMatchDuration?: (seconds: number) => void;
  startTournamentMode?: (humanTeam?: TeamId) => void;
  startKnockoutTournament?: (humanTeam?: TeamId) => void;
  advanceTournamentMatch?: () => void;
};

const canvasComponentRef = ref<InstanceType<typeof SoccerCanvas> | null>(null);
const engineRef = ref<EngineWithTournament | null>(null);
const tournamentSelectedInMenu = ref(false);

const touchP1Input = ref<SoccerInputState>(createEmptyInput());
const touchP2Input = ref<SoccerInputState>(createEmptyInput());

const hud = ref<HudWithOptionalDuration>({
  running: false,
  paused: false,
  finished: false,
  victory: false,
  mode: SOCCER_RUNTIME_CONFIG.defaultMode,
  humanTeam: SOCCER_RUNTIME_CONFIG.defaultMode === 'pve' ? 'team2' : 'team1',
  player1Score: 0,
  player2Score: 0,
  bestGoalDiff: 0,
  timeLeft: PITCH_CONFIG.matchDurationSeconds,
  matchDurationSeconds: PITCH_CONFIG.matchDurationSeconds,
  difficulty: SOCCER_RUNTIME_CONFIG.defaultDifficulty,
  isMuted: false,
  mobileSupported: true,
  goldenGoal: false,
  tournament: null,
});

function syncTouchInputs(): void {
  const engine = engineRef.value;
  if (!engine) return;

  engine.setPlayerInputs({ ...touchP1Input.value }, { ...touchP2Input.value });

  touchP1Input.value.kickJustReleased = false;
  touchP1Input.value.passJustPressed = false;
  touchP1Input.value.switchPlayer = false;

  touchP2Input.value.kickJustReleased = false;
  touchP2Input.value.passJustPressed = false;
  touchP2Input.value.switchPlayer = false;
}

function setMove(dx: number, dy: number): void {
  touchP1Input.value.moveX = dx;
  touchP1Input.value.moveY = dy;
  syncTouchInputs();
}

function setKickHeld(held: boolean): void {
  touchP1Input.value.kickHeld = held;
  syncTouchInputs();
}

function releaseKick(): void {
  if (touchP1Input.value.kickHeld) {
    touchP1Input.value.kickHeld = false;
    touchP1Input.value.kickJustReleased = true;
    syncTouchInputs();
  }
}

function triggerPass(): void {
  touchP1Input.value.passJustPressed = true;
  syncTouchInputs();
}

function setSprint(active: boolean): void {
  touchP1Input.value.sprint = active;
  syncTouchInputs();
}

function triggerSwitchPlayer(): void {
  touchP1Input.value.switchPlayer = true;
  syncTouchInputs();
}

function resetTouchInputs(): void {
  touchP1Input.value = createEmptyInput();
  touchP2Input.value = createEmptyInput();
  syncTouchInputs();
}

const { emitNow } = useSoccerControls({
  getMode: () => (hud.value.mode === 'tournament' ? 'pve' : hud.value.mode),
  isMatchActive: () => hud.value.running && !hud.value.paused && !hud.value.finished,
  onInputsChange: (p1, p2) => {
    engineRef.value?.setPlayerInputs(p1, p2);
  },
});

function handleStartMatch(): void {
  resetTouchInputs();
  if (hud.value.mode === 'tournament' || tournamentSelectedInMenu.value) {
    handleStartTournament('team2');
    return;
  }
  engineRef.value?.startMatch();
  emitNow();
}

function handleStartTournament(humanTeam: TeamId = 'team2'): void {
  const engine = engineRef.value;
  if (!engine) return;

  resetTouchInputs();
  tournamentSelectedInMenu.value = true;

  if (typeof engine.startTournamentMode === 'function') {
    engine.startTournamentMode(humanTeam);
  } else if (typeof engine.startKnockoutTournament === 'function') {
    engine.startKnockoutTournament(humanTeam);
  } else {
    engine.setMode('tournament');
    engine.startMatch();
  }

  hud.value = {
    ...hud.value,
    mode: 'tournament',
    humanTeam,
  };

  emitNow();
}

function handleAdvanceTournament(): void {
  resetTouchInputs();
  engineRef.value?.advanceTournamentMatch?.();
  emitNow();
}

function handleTogglePause(): void {
  resetTouchInputs();
  engineRef.value?.togglePause();
  emitNow();
}

function handleExitToMenu(): void {
  resetTouchInputs();
  tournamentSelectedInMenu.value = false;
  engineRef.value?.exitToMenu();
  hud.value = {
    ...hud.value,
    mode: SOCCER_RUNTIME_CONFIG.defaultMode,
    tournament: null,
    goldenGoal: false,
  };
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
  if (event.code === 'Escape' && (hud.value.running || hud.value.paused)) {
    event.preventDefault();
    handleTogglePause();
  }
}

function resolveCanvasElement(): HTMLCanvasElement | null {
  const comp = canvasComponentRef.value as
    | (InstanceType<typeof SoccerCanvas> & {
        canvasRef?: HTMLCanvasElement | null;
        $el?: Element | null;
      })
    | null;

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
  window.addEventListener('keydown', handleGlobalKeyDown);
  window.addEventListener('blur', resetTouchInputs);

  const canvasEl = resolveCanvasElement();
  if (!canvasEl) {
    console.warn('[SoccerGamePage] Canvas element not found on mount.');
    return;
  }

  engineRef.value = new SoccerEngine(canvasEl, (snapshot) => {
    const isTournamentActive = Boolean(
      tournamentSelectedInMenu.value ||
      snapshot.tournament?.active ||
      snapshot.tournament?.championName ||
      snapshot.tournament?.eliminated,
    );

    hud.value = {
      ...hud.value,
      ...snapshot,
      mode: isTournamentActive ? 'tournament' : snapshot.mode,
      mobileSupported: true,
    };
  });

  emitNow();
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeyDown);
  window.removeEventListener('blur', resetTouchInputs);
  engineRef.value?.dispose();
  engineRef.value = null;
});
</script>

<style scoped>
.soccer-page {
  width: 100%;
  max-width: 100%;
  min-height: calc(100vh - 50px);
  padding: 14px 16px 110px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 10px;
  background: radial-gradient(circle at top, #132238 0%, #070b12 72%);
  color: #f8fafc;
  box-sizing: border-box;
  overflow-x: hidden;
}

.stage-wrapper {
  position: relative;
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  border-radius: 12px;
  overflow: visible;
  box-sizing: border-box;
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
  gap: 12px;
  padding: 10px 14px calc(12px + env(safe-area-inset-bottom, 0px));
  pointer-events: none;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}

.mobile-dpad {
  display: grid;
  grid-template-columns: repeat(3, 45px);
  grid-template-rows: repeat(2, 45px);
  gap: 4px;
  align-items: center;
  justify-items: center;
  pointer-events: auto;
}

.dpad-btn {
  width: 45px;
  height: 45px;
  border-radius: 12px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
}

.mobile-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(78px, auto));
  gap: 8px;
  pointer-events: auto;
}

.mobile-action-btn {
  min-height: 44px;
  padding: 0 12px;
  border-radius: 12px;
  font-weight: 800;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
}

.mobile-action-btn--kick {
  min-height: 46px;
}

@media (max-width: 480px) {
  .soccer-page {
    padding: 10px 10px 104px;
  }

  .mobile-controls-overlay {
    padding: 8px 10px calc(10px + env(safe-area-inset-bottom, 0px));
  }

  .mobile-actions {
    grid-template-columns: repeat(2, minmax(68px, 1fr));
    gap: 6px;
  }

  .mobile-action-btn {
    min-height: 40px;
    padding: 0 8px;
    font-size: 11px;
  }
}
</style>
