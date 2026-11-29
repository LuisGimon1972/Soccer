<template>
  <!-- Tela inicial / menu da partida -->
  <div
    v-if="!hud.running && !hud.paused && !hud.finished"
    class="overlay-backdrop"
    role="dialog"
    aria-modal="true"
    aria-labelledby="start-modal-title"
  >
    <div class="overlay-card start-compact">
      <div class="header-row">
        <span class="badge">4v4 ARCADE • HORIZONTAL PITCH</span>
      </div>
      <h1 id="start-modal-title" class="title compact-title">Soccer Evolution Game</h1>
      <p class="subtitle compact-subtitle">
        3 outfield + 1 GK per team • Non-contact referee • Fast arcade action
      </p>

      <div class="option-group compact-group">
        <span class="option-label">GAME MODE</span>
        <div class="option-row three-cols">
          <button
            type="button"
            class="choice-btn sm"
            :class="{ active: currentMode === 'pve' }"
            :aria-pressed="currentMode === 'pve'"
            @click="emit('select-mode', 'pve')"
          >
            Human vs AI
          </button>
          <button
            type="button"
            class="choice-btn sm"
            :class="{ active: currentMode === 'pvp' }"
            :aria-pressed="currentMode === 'pvp'"
            @click="emit('select-mode', 'pvp')"
          >
            Human vs Human
          </button>
          <button
            type="button"
            class="choice-btn sm"
            :class="{ active: currentMode === 'tournament' }"
            :aria-pressed="currentMode === 'tournament'"
            @click="emit('select-mode', 'tournament')"
          >
            Torneo (4)
          </button>
        </div>
      </div>

      <div v-if="currentMode === 'tournament'" class="tournament-preview">
        <div class="tournament-preview-title">MATA-MATA • 4 PARTICIPANTES</div>
        <template v-if="hud.tournament?.matches?.length">
          <div class="tournament-bracket-mini">
            <span v-for="m in hud.tournament.matches" :key="m.id">
              {{ m.label }}: {{ m.homeName }}
              {{
                m.homeScore !== null && m.awayScore !== null
                  ? `(${m.homeScore}-${m.awayScore})`
                  : 'vs'
              }}
              {{ m.awayName }}
            </span>
          </div>
        </template>
        <template v-else>
          <div class="tournament-bracket-mini">
            <span>SF1: TITAN UNITED vs P1</span>
            <span>SF2: ATLAS (FILA 3) vs P1</span>
            <span>FINAL: FILA 0 (AMARELO) vs P1 → Campeão</span>
          </div>
        </template>
      </div>

      <div class="option-group compact-group">
        <span class="option-label">
          AI DIFFICULTY{{ currentMode === 'pvp' ? ' • N/A IN PVP' : '' }}
        </span>
        <div class="option-row three-cols">
          <button
            type="button"
            class="choice-btn sm"
            :class="{ active: currentDifficulty === 'easy' }"
            :disabled="currentMode === 'pvp'"
            :aria-pressed="currentDifficulty === 'easy'"
            @click="emit('select-difficulty', 'easy')"
          >
            Easy
          </button>
          <button
            type="button"
            class="choice-btn sm"
            :class="{ active: currentDifficulty === 'medium' }"
            :disabled="currentMode === 'pvp'"
            :aria-pressed="currentDifficulty === 'medium'"
            @click="emit('select-difficulty', 'medium')"
          >
            Medium
          </button>
          <button
            type="button"
            class="choice-btn sm"
            :class="{ active: currentDifficulty === 'hard' }"
            :disabled="currentMode === 'pvp'"
            :aria-pressed="currentDifficulty === 'hard'"
            @click="emit('select-difficulty', 'hard')"
          >
            Hard
          </button>
        </div>
      </div>

      <div class="option-group compact-group">
        <span class="option-label">
          MATCH DURATION • {{ Math.round(currentDuration / 60) }} MIN
        </span>
        <div class="option-row three-cols">
          <button
            type="button"
            class="choice-btn sm"
            :class="{ active: currentDuration === 60 }"
            :aria-pressed="currentDuration === 60"
            @click="emit('select-duration', 60)"
          >
            1 min
          </button>
          <button
            type="button"
            class="choice-btn sm"
            :class="{ active: currentDuration === 180 }"
            :aria-pressed="currentDuration === 180"
            @click="emit('select-duration', 180)"
          >
            3 min
          </button>
          <button
            type="button"
            class="choice-btn sm"
            :class="{ active: currentDuration === 300 }"
            :aria-pressed="currentDuration === 300"
            @click="emit('select-duration', 300)"
          >
            5 min
          </button>
        </div>
      </div>

      <div class="info-grid compact-grid">
        <div class="info-box compact-box">
          <strong>
            {{
              currentMode === 'pvp' ? 'Controls (Blue P1 • Red P2)' : 'Controls (Red P1 • Blue AI)'
            }}
          </strong>
          <span>
            WASD/Arrows Move • Space Kick • X/C or R-Shift Pass • Shift Sprint • Q/E/Ctrl Switch
          </span>
        </div>
        <div class="info-box compact-box">
          <strong>Rules</strong>
          <span>
            {{
              currentMode === 'tournament'
                ? 'Knockout bracket (4 teams). Tie at full time = Golden Goal.'
                : 'Goal conceded = center kickoff. Referee stays clear of play.'
            }}
          </span>
        </div>
      </div>

      <button type="button" class="primary-btn compact-cta" @click="handlePlayClick">
        {{ currentMode === 'tournament' ? 'Start Torneo' : 'Play Match' }}
      </button>
    </div>
  </div>

  <!-- Modal de pausa -->
  <div
    v-else-if="hud.paused && !hud.finished"
    class="overlay-backdrop"
    role="dialog"
    aria-modal="true"
    aria-labelledby="pause-modal-title"
  >
    <div class="overlay-card compact">
      <div class="badge">
        {{ hud.tournament?.active ? hud.tournament.stageLabel : 'PAUSED' }}
      </div>
      <h2 id="pause-modal-title" class="title">Match Paused</h2>
      <p class="subtitle">
        Score: P1 {{ hud.player1Score }} - {{ hud.player2Score }} {{ opponentLabel }}
      </p>

      <div class="stack-actions">
        <button type="button" class="primary-btn" @click="emit('resume-match')">
          Resume Match
        </button>
        <button type="button" class="secondary-btn" @click="emit('restart-match')">
          Restart Match
        </button>
        <button type="button" class="ghost-btn" @click="emit('exit-menu')">Main Menu</button>
      </div>
    </div>
  </div>

  <!-- Modal de fim de jogo com taça dourada e confetes na vitória -->
  <div
    v-else-if="hud.finished"
    class="overlay-backdrop"
    role="dialog"
    aria-modal="true"
    aria-labelledby="end-modal-title"
  >
    <div class="overlay-card compact" :class="{ 'victory-card': hud.victory }">
      <div class="badge">
        {{ hud.tournament ? hud.tournament.stageLabel : 'FULL TIME' }}
      </div>

      <div v-if="hud.victory" class="victory-trophy-stage">
        <div class="confetti-layer" aria-hidden="true">
          <span class="confetti cf1" />
          <span class="confetti cf2" />
          <span class="confetti cf3" />
          <span class="confetti cf4" />
          <span class="confetti cf5" />
          <span class="confetti cf6" />
          <span class="confetti cf7" />
          <span class="confetti cf8" />
        </div>

        <div class="trophy-glow" aria-hidden="true">
          <svg class="trophy-svg" viewBox="0 0 96 96" width="84" height="84">
            <defs>
              <linearGradient :id="gradientId" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#fef08a" />
                <stop offset="48%" stop-color="#eab308" />
                <stop offset="100%" stop-color="#a16207" />
              </linearGradient>
            </defs>

            <!-- Alças -->
            <path
              d="M24 26 H14 C14 42 22 49 31 50"
              fill="none"
              :stroke="`url(#${gradientId})`"
              stroke-width="6"
              stroke-linecap="round"
            />
            <path
              d="M72 26 H82 C82 42 74 49 65 50"
              fill="none"
              :stroke="`url(#${gradientId})`"
              stroke-width="6"
              stroke-linecap="round"
            />

            <!-- Bojo da taça -->
            <path
              d="M26 20 H70 L64 52 C62 61 55 65 48 65 C41 65 34 61 32 52 Z"
              :fill="`url(#${gradientId})`"
              stroke="#fef9c3"
              stroke-width="2"
            />

            <!-- Brilho interno -->
            <path d="M36 26 H43 L40 53 H35 Z" fill="rgba(255, 255, 255, 0.35)" />

            <!-- Haste e base -->
            <rect x="43" y="65" width="10" height="13" :fill="`url(#${gradientId})`" />
            <rect
              x="28"
              y="78"
              width="40"
              height="9"
              rx="3"
              fill="#1e293b"
              stroke="#facc15"
              stroke-width="2.5"
            />
          </svg>
        </div>
      </div>

      <h2 id="end-modal-title" class="title" :class="{ 'victory-title': hud.victory }">
        {{ endTitle }}
      </h2>

      <div class="final-score">
        <span>P1 {{ hud.player1Score }}</span>
        <span class="dash">-</span>
        <span>{{ hud.player2Score }} {{ opponentLabel }}</span>
      </div>

      <div v-if="hud.tournament?.matches?.length" class="tournament-results">
        <div v-for="m in hud.tournament.matches" :key="m.id" class="tournament-match-row">
          <span class="tm-stage">{{ m.label }}</span>
          <span class="tm-teams">
            {{ m.homeName }}
            <strong>
              {{
                m.homeScore !== null && m.awayScore !== null
                  ? `${m.homeScore}x${m.awayScore}`
                  : 'vs'
              }}
            </strong>
            {{ m.awayName }}
          </span>
        </div>
      </div>

      <div class="best-diff">Best Goal Difference: {{ formattedBestDiff }}</div>

      <div class="stack-actions">
        <button
          v-if="hud.tournament?.canAdvanceNextMatch"
          type="button"
          class="primary-btn"
          @click="emit('advance-tournament')"
        >
          Next Torneo Match
        </button>
        <button
          v-else-if="currentMode === 'tournament'"
          type="button"
          class="primary-btn"
          @click="emit('start-tournament')"
        >
          Play New Torneo
        </button>
        <button v-else type="button" class="primary-btn" @click="emit('restart-match')">
          Play Again
        </button>
        <button type="button" class="ghost-btn" @click="emit('exit-menu')">Main Menu</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue';
import type { DifficultyLevel, GameMode, SoccerHudSnapshot } from '../../game/soccer/soccerTypes';

type HudOverlayProps = SoccerHudSnapshot & {
  matchDurationSeconds?: number;
};

const props = defineProps<{
  hud: HudOverlayProps;
}>();

const emit = defineEmits<{
  'start-match': [];
  'start-tournament': [];
  'advance-tournament': [];
  'resume-match': [];
  'restart-match': [];
  'exit-menu': [];
  'select-mode': [mode: GameMode];
  'select-difficulty': [difficulty: DifficultyLevel];
  'select-duration': [durationSeconds: number];
}>();

const gradientId = `victoryGoldGrad-${useId()}`;

const currentMode = computed<GameMode>(() => props.hud.mode ?? 'pve');
const currentDifficulty = computed<DifficultyLevel>(() => props.hud.difficulty ?? 'medium');
const currentDuration = computed<number>(() => props.hud.matchDurationSeconds ?? 300);
const opponentLabel = computed(() => {
  if (currentMode.value === 'pvp') return 'P2';
  return props.hud.opponentName || 'AI';
});

const endTitle = computed(() => {
  if (props.hud.tournament) {
    if (props.hud.victory) {
      return 'Torneo Champion!';
    }
    if (props.hud.tournament.eliminated) {
      return 'Eliminated in Torneo';
    }
    if (props.hud.tournament.canAdvanceNextMatch) {
      return 'Qualified for Next Round!';
    }
  }
  return props.hud.victory ? 'Victory!' : 'Match Finished';
});

const formattedBestDiff = computed(() => {
  if (props.hud.bestGoalDiff > 0) {
    return `+${props.hud.bestGoalDiff}`;
  }
  return `${props.hud.bestGoalDiff}`;
});

function handlePlayClick(): void {
  if (currentMode.value === 'tournament') {
    emit('start-tournament');
  } else {
    emit('start-match');
  }
}
</script>

<style scoped>
.overlay-backdrop {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px;
  background: rgba(2, 6, 23, 0.65);
  backdrop-filter: blur(3px);
  z-index: 10;
  overflow: auto;
  box-sizing: border-box;
}

.overlay-card {
  position: relative;
  flex-shrink: 0;
  width: 540px;
  min-width: 540px;
  max-width: none;
  max-height: 100%;
  padding: 20px;
  border-radius: 16px;
  border: 1px solid rgba(148, 163, 184, 0.25);
  background: rgba(15, 23, 42, 0.95);
  color: #f8fafc;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
  overflow-y: auto;
  box-sizing: border-box;
}

.overlay-card.start-compact {
  width: 480px;
  min-width: 480px;
  max-width: none;
  padding: 16px 18px;
  border-radius: 14px;
}

.overlay-card.compact {
  width: 410px;
  min-width: 410px;
  max-width: none;
  text-align: center;
}

.victory-card {
  border-color: rgba(250, 204, 21, 0.72);
  box-shadow:
    0 0 36px rgba(250, 204, 21, 0.22),
    0 24px 60px rgba(0, 0, 0, 0.72);
}

.header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.badge {
  display: inline-block;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.06em;
  background: rgba(56, 189, 248, 0.16);
  color: #7dd3fc;
  border: 1px solid rgba(56, 189, 248, 0.35);
}

.tournament-preview {
  margin-bottom: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  background: rgba(250, 204, 21, 0.08);
  border: 1px solid rgba(250, 204, 21, 0.28);
}

.tournament-preview-title {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.05em;
  color: #fde047;
  margin-bottom: 3px;
}

.tournament-bracket-mini {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 10.5px;
  color: #e2e8f0;
}

.tournament-results {
  margin: 8px 0 12px;
  padding: 8px 10px;
  border-radius: 10px;
  background: rgba(30, 41, 59, 0.65);
  border: 1px solid rgba(148, 163, 184, 0.2);
  text-align: left;
  font-size: 11px;
}

.tournament-match-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 3px 0;
  border-bottom: 1px solid rgba(148, 163, 184, 0.12);
}

.tournament-match-row:last-child {
  border-bottom: none;
}

.tm-stage {
  font-weight: 800;
  color: #7dd3fc;
  font-size: 10px;
}

.tm-teams {
  color: #e2e8f0;
}

.title {
  margin: 10px 0 6px;
  font-size: 26px;
  font-weight: 900;
}

.compact-title {
  margin: 5px 0 2px;
  font-size: 20px;
  line-height: 1.15;
}

.victory-title {
  color: #fde047;
  text-shadow: 0 0 18px rgba(250, 204, 21, 0.45);
}

.subtitle {
  margin: 0 0 16px;
  font-size: 13px;
  color: #cbd5e1;
}

.compact-subtitle {
  margin: 0 0 8px;
  font-size: 11px;
  line-height: 1.25;
}

.option-group {
  margin-bottom: 14px;
}

.compact-group {
  margin-bottom: 8px;
}

.option-label {
  display: block;
  margin-bottom: 3px;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.05em;
  color: #94a3b8;
}

.option-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.option-row.three-cols {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.choice-btn {
  padding: 9px 12px;
  border-radius: 9px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(30, 41, 59, 0.75);
  color: #e2e8f0;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  box-sizing: border-box;
  transition: all 0.15s ease;
}

.choice-btn.sm {
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 12px;
}

.choice-btn:hover:not(:disabled) {
  background: rgba(51, 65, 85, 0.9);
  border-color: rgba(248, 250, 252, 0.45);
}

.choice-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.choice-btn.active {
  background: #0284c7;
  border-color: #38bdf8;
  color: #ffffff;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin: 14px 0 18px;
}

.compact-grid {
  gap: 6px;
  margin: 8px 0 10px;
}

.info-box {
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(30, 41, 59, 0.55);
  border: 1px solid rgba(148, 163, 184, 0.16);
  font-size: 12px;
  line-height: 1.4;
}

.compact-box {
  padding: 6px 9px;
  border-radius: 8px;
  font-size: 10.5px;
  line-height: 1.25;
}

.info-box strong {
  display: block;
  margin-bottom: 2px;
  color: #f8fafc;
}

.info-box span {
  color: #cbd5e1;
}

.final-score {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin: 12px 0 6px;
  font-size: 28px;
  font-weight: 900;
  color: #fde047;
}

.dash {
  color: #64748b;
}

.best-diff {
  margin-bottom: 18px;
  font-size: 13px;
  color: #94a3b8;
}

.stack-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.primary-btn {
  width: 100%;
  padding: 12px 16px;
  border-radius: 10px;
  border: none;
  background: #16a34a;
  color: #ffffff;
  font-size: 15px;
  font-weight: 800;
  cursor: pointer;
  box-sizing: border-box;
  transition:
    background 0.15s ease,
    transform 0.12s ease;
}

.compact-cta {
  padding: 9px 14px;
  font-size: 14px;
}

.primary-btn:hover {
  background: #15803d;
}

.secondary-btn {
  width: 100%;
  padding: 11px 16px;
  border-radius: 11px;
  border: 1px solid rgba(56, 189, 248, 0.45);
  background: rgba(56, 189, 248, 0.16);
  color: #e0f2fe;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  box-sizing: border-box;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
}

.secondary-btn:hover {
  background: rgba(56, 189, 248, 0.26);
  border-color: rgba(125, 211, 252, 0.7);
}

.ghost-btn {
  width: 100%;
  padding: 11px 16px;
  border-radius: 11px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(30, 41, 59, 0.75);
  color: #e2e8f0;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  box-sizing: border-box;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
}

.ghost-btn:hover {
  background: rgba(51, 65, 85, 0.9);
  border-color: rgba(248, 250, 252, 0.45);
}

.choice-btn:focus-visible,
.primary-btn:focus-visible,
.secondary-btn:focus-visible,
.ghost-btn:focus-visible {
  outline: 2px solid #38bdf8;
  outline-offset: 2px;
}

.victory-trophy-stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 106px;
  margin: 10px 0 4px;
}

.trophy-glow {
  position: relative;
  z-index: 2;
  filter: drop-shadow(0 0 18px rgba(250, 204, 21, 0.78));
  animation: trophyFloat 2.1s ease-in-out infinite;
}

@keyframes trophyFloat {
  0%,
  100% {
    transform: translateY(0) scale(1);
  }
  50% {
    transform: translateY(-7px) scale(1.06);
  }
}

.confetti-layer {
  position: absolute;
  inset: -12px -16px;
  pointer-events: none;
  z-index: 1;
}

.confetti {
  position: absolute;
  top: 0;
  width: 8px;
  height: 5px;
  border-radius: 2px;
  animation: confettiDrop 2.2s linear infinite;
}

.cf1 {
  left: 8%;
  background: #facc15;
  animation-delay: 0s;
}
.cf2 {
  left: 20%;
  background: #38bdf8;
  animation-delay: 0.3s;
}
.cf3 {
  left: 34%;
  background: #4ade80;
  animation-delay: 0.65s;
}
.cf4 {
  left: 48%;
  background: #f87171;
  animation-delay: 0.15s;
}
.cf5 {
  left: 62%;
  background: #fef08a;
  animation-delay: 0.5s;
}
.cf6 {
  left: 75%;
  background: #c084fc;
  animation-delay: 0.85s;
}
.cf7 {
  left: 86%;
  background: #38bdf8;
  animation-delay: 0.25s;
}
.cf8 {
  left: 94%;
  background: #4ade80;
  animation-delay: 0.75s;
}

@keyframes confettiDrop {
  0% {
    transform: translateY(-6px) rotate(0deg);
    opacity: 1;
  }
  100% {
    transform: translateY(115px) rotate(340deg);
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .trophy-glow,
  .confetti {
    animation: none;
  }
}
</style>
