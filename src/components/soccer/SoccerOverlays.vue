<template>
  <Teleport to="body">
    <div
      v-if="!hud.running && !hud.paused && !hud.finished"
      class="menu-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="menu-start-title"
    >
      <div class="menu-card menu-card--start">
        <div class="menu-header">
          <span class="menu-badge">4v4 ARCADE • HORIZONTAL PITCH</span>
        </div>

        <h1 id="menu-start-title" class="menu-title menu-title--start">Football Legends Game</h1>
        <p class="menu-subtitle menu-subtitle--start">
          3 outfield + 1 GK per team • Non-contact referee • Fast arcade action
        </p>

        <div class="menu-block">
          <span class="menu-label">GAME MODE</span>
          <div class="menu-row-3">
            <button
              type="button"
              class="menu-option-btn"
              :class="{ 'is-active': currentMode === 'pve' }"
              :disabled="isBusy"
              :aria-pressed="currentMode === 'pve'"
              @click="emit('select-mode', 'pve')"
            >
              Human vs AI
            </button>
            <button
              type="button"
              class="menu-option-btn"
              :class="{ 'is-active': currentMode === 'pvp' }"
              :disabled="isBusy"
              :aria-pressed="currentMode === 'pvp'"
              @click="emit('select-mode', 'pvp')"
            >
              Human vs Human
            </button>
            <button
              type="button"
              class="menu-option-btn"
              :class="{ 'is-active': currentMode === 'tournament' }"
              :disabled="isBusy"
              :aria-pressed="currentMode === 'tournament'"
              @click="emit('select-mode', 'tournament')"
            >
              Tournament (4)
            </button>
          </div>
        </div>

        <div v-if="currentMode === 'tournament'" class="menu-tournament-preview">
          <div class="menu-tournament-title">KNOCKOUT • 4 CONTENDERS</div>
          <template v-if="hud.tournament?.matches?.length">
            <div class="menu-tournament-list">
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
            <div class="menu-tournament-list">
              <span>SF1: TITAN UNITED vs P1</span>
              <span>SF2: ATLAS (ROW 3) vs P1</span>
              <span>FINAL: ROW 0 (YELLOW) vs P1 → Champion</span>
            </div>
          </template>
        </div>

        <div class="menu-block">
          <span class="menu-label">
            AI DIFFICULTY{{ currentMode === 'pvp' ? ' • N/A IN PVP' : '' }}
          </span>
          <div class="menu-row-3">
            <button
              type="button"
              class="menu-option-btn"
              :class="{ 'is-active': currentDifficulty === 'easy' }"
              :disabled="isBusy || currentMode === 'pvp'"
              :aria-pressed="currentDifficulty === 'easy'"
              @click="emit('select-difficulty', 'easy')"
            >
              Easy
            </button>
            <button
              type="button"
              class="menu-option-btn"
              :class="{ 'is-active': currentDifficulty === 'medium' }"
              :disabled="isBusy || currentMode === 'pvp'"
              :aria-pressed="currentDifficulty === 'medium'"
              @click="emit('select-difficulty', 'medium')"
            >
              Medium
            </button>
            <button
              type="button"
              class="menu-option-btn"
              :class="{ 'is-active': currentDifficulty === 'hard' }"
              :disabled="isBusy || currentMode === 'pvp'"
              :aria-pressed="currentDifficulty === 'hard'"
              @click="emit('select-difficulty', 'hard')"
            >
              Hard
            </button>
          </div>
        </div>

        <div class="menu-block">
          <span class="menu-label">
            MATCH DURATION • {{ Math.round(currentDuration / 60) }} MIN
          </span>
          <div class="menu-row-3">
            <button
              type="button"
              class="menu-option-btn"
              :class="{ 'is-active': currentDuration === 60 }"
              :disabled="isBusy"
              :aria-pressed="currentDuration === 60"
              @click="emit('select-duration', 60)"
            >
              1 min
            </button>
            <button
              type="button"
              class="menu-option-btn"
              :class="{ 'is-active': currentDuration === 180 }"
              :disabled="isBusy"
              :aria-pressed="currentDuration === 180"
              @click="emit('select-duration', 180)"
            >
              3 min
            </button>
            <button
              type="button"
              class="menu-option-btn"
              :class="{ 'is-active': currentDuration === 300 }"
              :disabled="isBusy"
              :aria-pressed="currentDuration === 300"
              @click="emit('select-duration', 300)"
            >
              5 min
            </button>
          </div>
        </div>

        <div class="menu-info-row">
          <div class="menu-info-box">
            <strong>
              {{
                currentMode === 'pvp'
                  ? 'Controls (Blue P1 • Red P2)'
                  : 'Controls (Red P1 • Blue AI)'
              }}
            </strong>
            <span>
              WASD/Arrows Move • Space Kick • X/C or R-Shift Pass • Shift Sprint • Q/E/Ctrl Switch
            </span>
          </div>
          <div class="menu-info-box">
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

        <div class="menu-action-bar">
          <button
            type="button"
            class="menu-btn-primary menu-btn-primary--start play-match-inline"
            :disabled="isBusy"
            @click="handlePlayClick"
          >
            {{ currentMode === 'tournament' ? 'Start Tournament' : 'Play Match' }}
          </button>

          <q-btn
            type="button"
            color="deep-orange-9"
            text-color="white"
            label="Exit Game"
            unelevated
            no-caps
            :disable="isBusy"
            class="exit-btn-inline"
            @click="exitGame"
          />
        </div>
      </div>
    </div>

    <div
      v-else-if="hud.paused && !hud.finished"
      class="menu-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="menu-pause-title"
    >
      <div class="menu-card menu-card--modal">
        <span class="menu-badge">
          {{ hud.tournament?.active ? hud.tournament.stageLabel : 'PAUSED' }}
        </span>
        <h2 id="menu-pause-title" class="menu-title">Match Paused</h2>
        <p class="menu-subtitle">
          Score: P1 {{ hud.player1Score }} - {{ hud.player2Score }} {{ opponentLabel }}
        </p>

        <div class="menu-stack">
          <button
            type="button"
            class="menu-btn-primary"
            :disabled="isBusy"
            @click="emit('resume-match')"
          >
            Resume Match
          </button>
          <button
            type="button"
            class="menu-btn-secondary"
            :disabled="isBusy"
            @click="emit('restart-match')"
          >
            Restart Match
          </button>
          <button
            type="button"
            class="menu-btn-ghost"
            :disabled="isBusy"
            @click="emit('exit-menu')"
          >
            Main Menu
          </button>
        </div>
      </div>
    </div>

    <div
      v-else-if="hud.finished"
      class="menu-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="menu-end-title"
    >
      <div class="menu-card menu-card--modal" :class="{ 'is-victory': hud.victory }">
        <span class="menu-badge">
          {{ hud.tournament ? hud.tournament.stageLabel : 'FULL TIME' }}
        </span>

        <div v-if="hud.victory" class="menu-trophy-stage">
          <div class="menu-confetti-layer" aria-hidden="true">
            <span class="menu-confetti mc1" />
            <span class="menu-confetti mc2" />
            <span class="menu-confetti mc3" />
            <span class="menu-confetti mc4" />
            <span class="menu-confetti mc5" />
            <span class="menu-confetti mc6" />
            <span class="menu-confetti mc7" />
            <span class="menu-confetti mc8" />
          </div>

          <div class="menu-trophy-glow" aria-hidden="true">
            <svg viewBox="0 0 96 96" width="84" height="84">
              <defs>
                <linearGradient :id="gradientId" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#fef08a" />
                  <stop offset="48%" stop-color="#eab308" />
                  <stop offset="100%" stop-color="#a16207" />
                </linearGradient>
              </defs>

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
              <path
                d="M26 20 H70 L64 52 C62 61 55 65 48 65 C41 65 34 61 32 52 Z"
                :fill="`url(#${gradientId})`"
                stroke="#fef9c3"
                stroke-width="2"
              />
              <path d="M36 26 H43 L40 53 H35 Z" fill="rgba(255, 255, 255, 0.35)" />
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

        <h2 id="menu-end-title" class="menu-title" :class="{ 'is-victory-title': hud.victory }">
          {{ endTitle }}
        </h2>

        <div class="menu-final-score">
          <span>P1 {{ hud.player1Score }}</span>
          <span class="menu-score-dash">-</span>
          <span>{{ hud.player2Score }} {{ opponentLabel }}</span>
        </div>

        <div v-if="hud.tournament?.matches?.length" class="menu-tournament-results">
          <div v-for="m in hud.tournament.matches" :key="m.id" class="menu-match-row">
            <span class="menu-match-stage">{{ m.label }}</span>
            <span class="menu-match-teams">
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

        <div class="menu-best-diff">Best Goal Difference: {{ formattedBestDiff }}</div>

        <div class="menu-stack">
          <button
            v-if="hud.tournament?.canAdvanceNextMatch"
            type="button"
            class="menu-btn-primary"
            :disabled="isBusy"
            @click="emit('advance-tournament')"
          >
            Next Tournament Match
          </button>
          <button
            v-else-if="currentMode === 'tournament'"
            type="button"
            class="menu-btn-primary"
            :disabled="isBusy"
            @click="emit('start-tournament')"
          >
            Play New Tournament
          </button>
          <button
            v-else
            type="button"
            class="menu-btn-primary"
            :disabled="isBusy"
            @click="emit('restart-match')"
          >
            Play Again
          </button>
          <button
            type="button"
            class="menu-btn-ghost"
            :disabled="isBusy"
            @click="emit('exit-menu')"
          >
            Main Menu
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue';
import type { DifficultyLevel, GameMode, SoccerHudSnapshot } from '../../game/soccer/soccerTypes';

type HudOverlayProps = SoccerHudSnapshot & {
  matchDurationSeconds?: number;
  isBusy?: boolean;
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
  'exit-game': [];
  'select-mode': [mode: GameMode];
  'select-difficulty': [difficulty: DifficultyLevel];
  'select-duration': [durationSeconds: number];
}>();

const isBusy = computed(() => Boolean(props.hud.isBusy));

function exitGame(): void {
  if (isBusy.value) return;
  emit('exit-game');
}

const gradientId = `menuVictoryGold-${useId()}`;

const currentMode = computed<GameMode>(() => props.hud.mode ?? 'pve');
const currentDifficulty = computed<DifficultyLevel>(() => props.hud.difficulty ?? 'medium');
const currentDuration = computed<number>(() => props.hud.matchDurationSeconds ?? 300);

const opponentLabel = computed(() => {
  if (currentMode.value === 'pvp') return 'P2';
  return props.hud.opponentName || 'AI';
});

const endTitle = computed(() => {
  if (props.hud.tournament) {
    if (props.hud.victory) return 'Tournament Champion!';
    if (props.hud.tournament.eliminated) return 'Eliminated in Tournament';
    if (props.hud.tournament.canAdvanceNextMatch) return 'Qualified for Next Round!';
  }
  return props.hud.victory ? 'Victory!' : 'Match Finished';
});

const formattedBestDiff = computed(() => {
  if (props.hud.bestGoalDiff > 0) return `+${props.hud.bestGoalDiff}`;
  return `${props.hud.bestGoalDiff}`;
});

function handlePlayClick(): void {
  if (isBusy.value) return;
  if (currentMode.value === 'tournament') {
    emit('start-tournament');
  } else {
    emit('start-match');
  }
}
</script>

<style scoped>
.menu-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6px;
  overflow: hidden;
  background: rgba(2, 6, 23, 0.78);
  box-sizing: border-box;
}

.menu-card {
  position: relative;
  margin: auto;
  padding: 14px;
  border-radius: 14px;
  border: 1px solid rgba(148, 163, 184, 0.25);
  background: rgba(15, 23, 42, 0.97);
  color: #f8fafc;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
  box-sizing: border-box;
  overflow-y: auto;
}

.menu-card--start {
  width: min(520px, 100%);
  max-height: 100%;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
}

.menu-card--modal {
  width: min(410px, 100%);
  max-height: 100%;
  text-align: center;
}

.menu-card.is-victory {
  border-color: rgba(250, 204, 21, 0.75);
  box-shadow:
    0 0 36px rgba(250, 204, 21, 0.22),
    0 24px 60px rgba(0, 0, 0, 0.72);
}

.menu-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.menu-badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.05em;
  background: rgba(56, 189, 248, 0.16);
  color: #7dd3fc;
  border: 1px solid rgba(56, 189, 248, 0.35);
}

.menu-title {
  margin: 8px 0 4px;
  font-size: 22px;
  font-weight: 900;
  color: #f8fafc;
}

.menu-title--start {
  margin: 4px 0 2px;
  font-size: 18px;
  line-height: 1.1;
}

.menu-title.is-victory-title {
  color: #fde047;
  text-shadow: 0 0 18px rgba(250, 204, 21, 0.45);
}

.menu-subtitle {
  margin: 0 0 10px;
  font-size: 12px;
  color: #cbd5e1;
}

.menu-subtitle--start {
  margin: 0 0 7px;
  font-size: 10.5px;
  line-height: 1.2;
}

.menu-block {
  display: block;
  width: 100%;
  margin-bottom: 7px;
}

.menu-label {
  display: block;
  margin-bottom: 3px;
  font-size: 9.5px;
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: 0.04em;
  color: #94a3b8;
}

.menu-row-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  width: 100%;
}

.menu-option-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 30px;
  padding: 5px 8px;
  border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.32);
  background: rgba(30, 41, 59, 0.92);
  color: #f1f5f9;
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.1;
  white-space: nowrap;
  visibility: visible;
  opacity: 1;
  cursor: pointer;
  box-sizing: border-box;
  transition:
    background 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.menu-option-btn:hover:not(:disabled) {
  background: rgba(51, 65, 85, 0.98);
  border-color: rgba(248, 250, 252, 0.5);
}

.menu-option-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.menu-option-btn.is-active {
  background: #0284c7;
  border-color: #38bdf8;
  color: #ffffff;
}

.menu-tournament-preview {
  margin-bottom: 6px;
  padding: 5px 8px;
  border-radius: 7px;
  background: rgba(250, 204, 21, 0.08);
  border: 1px solid rgba(250, 204, 21, 0.28);
}

.menu-tournament-title {
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: #fde047;
  margin-bottom: 2px;
}

.menu-tournament-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  font-size: 10px;
  color: #e2e8f0;
}

.menu-tournament-results {
  margin: 6px 0 10px;
  padding: 6px 8px;
  border-radius: 8px;
  background: rgba(30, 41, 59, 0.65);
  border: 1px solid rgba(148, 163, 184, 0.2);
  text-align: left;
  font-size: 10.5px;
}

.menu-match-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 2px 0;
  border-bottom: 1px solid rgba(148, 163, 184, 0.12);
}

.menu-match-row:last-child {
  border-bottom: none;
}

.menu-match-stage {
  font-weight: 800;
  color: #7dd3fc;
  font-size: 9.5px;
}

.menu-match-teams {
  color: #e2e8f0;
}

.menu-info-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  margin: 6px 0 8px;
  width: 100%;
}

.menu-info-box {
  padding: 6px 8px;
  border-radius: 7px;
  background: rgba(30, 41, 59, 0.58);
  border: 1px solid rgba(148, 163, 184, 0.16);
  font-size: 10px;
  line-height: 1.2;
  box-sizing: border-box;
}

.menu-info-box strong {
  display: block;
  margin-bottom: 1px;
  color: #f8fafc;
}

.menu-info-box span {
  color: #cbd5e1;
}

.menu-action-bar {
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  align-items: stretch;
  gap: 8px;
  width: 100%;
  margin-top: auto;
  flex-shrink: 0;
}

.menu-action-bar .play-match-inline {
  flex: 1 1 auto;
  width: auto;
  min-width: 0;
  white-space: nowrap;
}

.menu-action-bar .exit-btn-inline {
  flex: 0 0 auto;
  height: auto;
  min-height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  white-space: nowrap;
}

.menu-final-score {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin: 8px 0 4px;
  font-size: 24px;
  font-weight: 900;
  color: #fde047;
}

.menu-score-dash {
  color: #64748b;
}

.menu-best-diff {
  margin-bottom: 12px;
  font-size: 12px;
  color: #94a3b8;
}

.menu-stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.menu-btn-primary,
.menu-btn-secondary,
.menu-btn-ghost {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 34px;
  padding: 7px 14px;
  border-radius: 8px;
  font-family: inherit;
  font-size: 13px;
  line-height: 1.1;
  visibility: visible;
  opacity: 1;
  cursor: pointer;
  box-sizing: border-box;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
}

.menu-btn-primary {
  border: none;
  background: #16a34a;
  color: #ffffff;
  font-weight: 800;
}

.menu-btn-primary--start {
  min-height: 32px;
  padding: 6px 12px;
}

.menu-btn-primary:hover:not(:disabled) {
  background: #15803d;
}

.menu-btn-primary:disabled,
.menu-btn-secondary:disabled,
.menu-btn-ghost:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.menu-btn-secondary {
  border: 1px solid rgba(56, 189, 248, 0.45);
  background: rgba(56, 189, 248, 0.16);
  color: #e0f2fe;
  font-weight: 700;
}

.menu-btn-secondary:hover:not(:disabled) {
  background: rgba(56, 189, 248, 0.26);
  border-color: rgba(125, 211, 252, 0.7);
}

.menu-btn-ghost {
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(30, 41, 59, 0.75);
  color: #e2e8f0;
  font-weight: 700;
}

.menu-btn-ghost:hover:not(:disabled) {
  background: rgba(51, 65, 85, 0.9);
  border-color: rgba(248, 250, 252, 0.45);
}

.menu-option-btn:focus-visible,
.menu-btn-primary:focus-visible,
.menu-btn-secondary:focus-visible,
.menu-btn-ghost:focus-visible {
  outline: 2px solid #38bdf8;
  outline-offset: 2px;
}

@media (max-height: 460px) {
  .menu-backdrop {
    padding: 4px;
    align-items: center;
  }

  .menu-card--start {
    width: min(600px, 100%);
    padding: 6px 10px;
    border-radius: 10px;
  }

  .menu-card--modal {
    padding: 8px 10px;
    border-radius: 10px;
  }

  .menu-badge {
    padding: 1px 6px;
    font-size: 8.5px;
  }

  .menu-title--start {
    margin: 2px 0 1px;
    font-size: 14px;
  }

  .menu-subtitle--start,
  .menu-tournament-preview,
  .menu-info-row {
    display: none;
  }

  .menu-trophy-stage {
    min-height: 60px;
    margin: 4px 0 2px;
  }

  .menu-trophy-glow svg {
    width: 52px;
    height: 52px;
  }

  .menu-final-score {
    margin: 4px 0 2px;
    font-size: 18px;
  }

  .menu-tournament-results {
    max-height: 68px;
    overflow-y: auto;
    margin: 4px 0 6px;
    padding: 4px 6px;
    font-size: 9.5px;
  }

  .menu-best-diff {
    margin-bottom: 6px;
    font-size: 10px;
  }

  .menu-stack {
    gap: 5px;
  }

  .menu-btn-primary,
  .menu-btn-secondary,
  .menu-btn-ghost {
    min-height: 28px;
    padding: 4px 10px;
    font-size: 11px;
  }

  .menu-block {
    margin-bottom: 4px;
  }

  .menu-label {
    margin-bottom: 2px;
    font-size: 8.5px;
  }

  .menu-row-3 {
    gap: 4px;
  }

  .menu-option-btn {
    min-height: 24px;
    padding: 3px 6px;
    font-size: 10px;
    border-radius: 6px;
  }

  .menu-action-bar {
    gap: 6px;
    margin-top: 4px;
  }

  .menu-btn-primary--start {
    min-height: 28px;
    padding: 4px 10px;
    font-size: 11.5px;
  }

  .menu-action-bar .exit-btn-inline {
    min-height: 28px;
    padding: 0 10px;
    font-size: 11px;
  }
}

.menu-trophy-stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 106px;
  margin: 10px 0 4px;
}

.menu-trophy-glow {
  position: relative;
  z-index: 2;
  filter: drop-shadow(0 0 18px rgba(250, 204, 21, 0.78));
  animation: menuTrophyFloat 2.1s ease-in-out infinite;
}

@keyframes menuTrophyFloat {
  0%,
  100% {
    transform: translateY(0) scale(1);
  }
  50% {
    transform: translateY(-7px) scale(1.06);
  }
}

.menu-confetti-layer {
  position: absolute;
  inset: -12px -16px;
  pointer-events: none;
  z-index: 1;
}

.menu-confetti {
  position: absolute;
  top: 0;
  width: 8px;
  height: 5px;
  border-radius: 2px;
  animation: menuConfettiDrop 2.2s linear infinite;
}

.mc1 {
  left: 8%;
  background: #facc15;
  animation-delay: 0s;
}
.mc2 {
  left: 20%;
  background: #38bdf8;
  animation-delay: 0.3s;
}
.mc3 {
  left: 34%;
  background: #4ade80;
  animation-delay: 0.65s;
}
.mc4 {
  left: 48%;
  background: #f87171;
  animation-delay: 0.15s;
}
.mc5 {
  left: 62%;
  background: #fef08a;
  animation-delay: 0.5s;
}
.mc6 {
  left: 75%;
  background: #c084fc;
  animation-delay: 0.85s;
}
.mc7 {
  left: 86%;
  background: #38bdf8;
  animation-delay: 0.25s;
}
.mc8 {
  left: 94%;
  background: #4ade80;
  animation-delay: 0.75s;
}

@keyframes menuConfettiDrop {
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
  .menu-trophy-glow,
  .menu-confetti {
    animation: none;
  }
}
</style>
