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
  </main>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import SoccerCanvas from '../components/soccer/SoccerCanvas.vue';
import SoccerHud from '../components/soccer/SoccerHud.vue';
import SoccerOverlays from '../components/soccer/SoccerOverlays.vue';
import { useSoccerControls } from '../composables/useSoccerControls';
import { SoccerEngine } from '../game/soccer/SoccerEngine';
import { PITCH_CONFIG, SOCCER_RUNTIME_CONFIG } from '../game/soccer/soccerConfig';
import type {
  DifficultyLevel,
  GameMode,
  SoccerHudSnapshot,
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
  mobileSupported: false,
  goldenGoal: false,
  tournament: null,
});

const { emitNow } = useSoccerControls({
  getMode: () => (hud.value.mode === 'tournament' ? 'pve' : hud.value.mode),
  isMatchActive: () => hud.value.running && !hud.value.paused && !hud.value.finished,
  onInputsChange: (p1, p2) => {
    engineRef.value?.setPlayerInputs(p1, p2);
  },
});

function handleStartMatch(): void {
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
  engineRef.value?.advanceTournamentMatch?.();
  emitNow();
}

function handleTogglePause(): void {
  engineRef.value?.togglePause();
  emitNow();
}

function handleExitToMenu(): void {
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
      mobileSupported: false,
    };
  });

  emitNow();
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeyDown);
  engineRef.value?.dispose();
  engineRef.value = null;
});
</script>

<style scoped>
.soccer-page {
  width: 100%;
  max-width: 100%;
  min-height: calc(100vh - 50px);
  padding: 14px 16px;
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
</style>
