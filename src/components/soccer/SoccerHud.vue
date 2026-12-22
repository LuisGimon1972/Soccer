<template>
  <header class="soccer-hud" aria-label="Match HUD">
    <div class="hud-group hud-left">
      <div class="score-pill">
        <span class="team-label" :class="p1ColorClass">P1</span>
        <strong class="score-num">{{ hud.player1Score }}</strong>
        <span class="score-sep">-</span>
        <strong class="score-num">{{ hud.player2Score }}</strong>
        <span class="team-label team-opponent" :class="p2ColorClass">
          {{ hud.mode === 'pvp' ? 'P2' : hud.opponentName || 'AI' }}
        </span>
      </div>

      <div class="stat-pill" title="Time remaining">
        <span class="stat-label">{{ isGoldenGoal ? 'MODE' : 'TIME' }}</span>
        <strong class="stat-value" :class="{ urgent: isTimeUrgent, golden: isGoldenGoal }">
          {{ isGoldenGoal ? 'GOLDEN GOAL' : formattedTime }}
        </strong>
      </div>

      <div class="stat-pill hud-best" title="Best goal differential">
        <span class="stat-label">BEST</span>
        <strong class="stat-value">{{ formattedBestDiff }}</strong>
      </div>
    </div>

    <div class="hud-group hud-center">
      <span class="mode-badge">{{ modeLabel }}</span>
      <span v-if="hud.tournament" class="stage-badge">{{ hud.tournament.stageLabel }}</span>
      <span v-if="hud.mode === 'pve' || hud.mode === 'tournament'" class="diff-badge">
        {{ difficultyLabel }}
      </span>
    </div>

    <div class="hud-group hud-right">
      <button
        type="button"
        class="hud-btn"
        :aria-pressed="hud.isMuted"
        :aria-label="hud.isMuted ? 'Unmute sound' : 'Mute sound'"
        :title="hud.isMuted ? 'Sound: Off' : 'Sound: On'"
        @click="emit('toggle-mute')"
      >
        {{ hud.isMuted ? 'Sound: Off' : 'Sound: On' }}
      </button>

      <button
        v-if="hud.running || hud.paused"
        type="button"
        class="hud-btn"
        :aria-label="hud.paused ? 'Resume match' : 'Pause match'"
        @click="emit('toggle-pause')"
      >
        {{ hud.paused ? 'Resume' : 'Pause' }}
      </button>

      <button
        v-if="hud.running || hud.paused || hud.finished"
        type="button"
        class="hud-btn"
        aria-label="Restart match"
        @click="emit('restart')"
      >
        Restart
      </button>

      <button
        v-if="hud.running || hud.paused || hud.finished"
        type="button"
        class="hud-btn danger"
        aria-label="Exit to menu"
        @click="emit('exit')"
      >
        Exit
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { SoccerHudSnapshot } from '../../game/soccer/soccerTypes';

const props = defineProps<{
  hud: SoccerHudSnapshot;
}>();

const emit = defineEmits<{
  'toggle-mute': [];
  'toggle-pause': [];
  restart: [];
  exit: [];
}>();

const isAiOpponentMode = computed(
  () => props.hud.mode === 'pve' || props.hud.mode === 'tournament',
);

const p1ColorClass = computed(() => (isAiOpponentMode.value ? 'red' : 'blue'));
const p2ColorClass = computed(() => (isAiOpponentMode.value ? 'blue' : 'red'));

const isGoldenGoal = computed(() =>
  Boolean(props.hud.goldenGoal || props.hud.tournament?.goldenGoal),
);

const formattedTime = computed(() => {
  const total = Math.max(0, Math.ceil(props.hud.timeLeft));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
});

const isTimeUrgent = computed(
  () =>
    !isGoldenGoal.value &&
    (props.hud.running || props.hud.paused) &&
    !props.hud.finished &&
    props.hud.timeLeft <= 30,
);

const formattedBestDiff = computed(() => {
  if (props.hud.bestGoalDiff > 0) {
    return `+${props.hud.bestGoalDiff}`;
  }
  return `${props.hud.bestGoalDiff}`;
});

const modeLabel = computed(() => {
  if (props.hud.mode === 'tournament') return 'Tournament (4)';
  if (props.hud.mode === 'pvp') return 'Human vs Human';
  return 'Human vs AI';
});

const difficultyLabel = computed(() => {
  if (props.hud.difficulty === 'easy') return 'Easy';
  if (props.hud.difficulty === 'hard') return 'Hard';
  return 'Medium';
});
</script>

<style scoped>
.soccer-hud {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  width: 100%;
  max-width: 960px;
  min-width: 0;
  margin: 0 auto;
  padding: 5px 8px;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.92);
  border: 1px solid rgba(148, 163, 184, 0.22);
  color: #f8fafc;
  box-sizing: border-box;
  font-family:
    system-ui,
    -apple-system,
    BlinkMacSystemFont,
    'Segoe UI',
    sans-serif;
}

.hud-group {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  min-width: 0;
  gap: 5px;
}

.hud-left {
  flex: 1 1 auto;
  overflow: hidden;
}

.hud-right {
  flex-shrink: 0;
}

.score-pill,
.stat-pill {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  gap: 4px;
  padding: 3px 7px;
  border-radius: 7px;
  background: rgba(30, 41, 59, 0.9);
  border: 1px solid rgba(148, 163, 184, 0.16);
}

.score-pill {
  min-width: 0;
  flex-shrink: 1;
}

.team-label {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.team-opponent {
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 96px;
}

.team-label.blue {
  color: #38bdf8;
}

.team-label.red {
  color: #f87171;
}

.score-num {
  font-size: 13px;
  font-weight: 800;
  min-width: 12px;
  text-align: center;
}

.score-sep {
  opacity: 0.6;
}

.stat-label {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.05em;
  color: #94a3b8;
}

.stat-value {
  font-size: 11px;
  font-weight: 700;
  color: #f8fafc;
  white-space: nowrap;
}

.stat-value.urgent {
  color: #f87171;
}

.stat-value.golden {
  color: #fde047;
}

.mode-badge,
.stage-badge,
.diff-badge {
  flex-shrink: 0;
  white-space: nowrap;
  font-size: 10.5px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(56, 189, 248, 0.14);
  color: #7dd3fc;
  border: 1px solid rgba(56, 189, 248, 0.3);
}

.stage-badge {
  background: rgba(249, 115, 22, 0.16);
  color: #fdba74;
  border-color: rgba(249, 115, 22, 0.38);
}

.diff-badge {
  background: rgba(250, 204, 21, 0.14);
  color: #fde047;
  border-color: rgba(250, 204, 21, 0.3);
}

.hud-btn {
  flex-shrink: 0;
  white-space: nowrap;
  min-height: 28px;
  padding: 4px 8px;
  border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(30, 41, 59, 0.95);
  color: #f8fafc;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  touch-action: manipulation;
  box-sizing: border-box;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
}

.hud-btn:hover {
  background: rgba(51, 65, 85, 0.95);
  border-color: rgba(248, 250, 252, 0.45);
}

.hud-btn.danger {
  border-color: rgba(248, 113, 113, 0.45);
  color: #fca5a5;
}

.hud-btn.danger:hover {
  background: rgba(127, 29, 29, 0.55);
}

@media (max-width: 720px), (max-height: 460px) {
  .hud-center,
  .hud-best {
    display: none;
  }

  .team-opponent {
    max-width: 56px;
  }

  .score-pill,
  .stat-pill {
    padding: 2px 5px;
    gap: 3px;
  }

  .score-num {
    font-size: 12px;
    min-width: 10px;
  }

  .stat-value {
    font-size: 10px;
  }

  .soccer-hud {
    padding: 3px 6px;
    gap: 4px;
  }

  .hud-group {
    gap: 3px;
  }

  .hud-btn {
    min-height: 24px;
    padding: 2px 5px;
    font-size: 9.5px;
  }
}
</style>
