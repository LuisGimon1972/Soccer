<template>
  <div ref="containerRef" class="soccer-canvas-shell">
    <canvas
      ref="canvasRef"
      :width="PITCH_CONFIG.width"
      :height="PITCH_CONFIG.height"
      class="soccer-canvas"
      draggable="false"
      aria-label="Football Legend pitch canvas"
    />
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { PITCH_CONFIG } from '../../game/soccer/soccerConfig';

const emit = defineEmits<{
  resized: [];
}>();

const containerRef = ref<HTMLDivElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);
let resizeObserver: ResizeObserver | null = null;
let rafId: number | null = null;

function syncCanvasResolution(): void {
  const canvas = canvasRef.value;
  if (!canvas) return;

  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const targetW = Math.round(PITCH_CONFIG.width * dpr);
  const targetH = Math.round(PITCH_CONFIG.height * dpr);

  const sizeChanged = canvas.width !== targetW || canvas.height !== targetH;
  if (sizeChanged) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  if (sizeChanged) {
    emit('resized');
  }
}

function scheduleSyncCanvasResolution(): void {
  if (rafId !== null) return;
  rafId = window.requestAnimationFrame(() => {
    rafId = null;
    syncCanvasResolution();
  });
}

onMounted(() => {
  syncCanvasResolution();
  window.addEventListener('resize', scheduleSyncCanvasResolution);

  if (typeof ResizeObserver !== 'undefined' && containerRef.value) {
    resizeObserver = new ResizeObserver(() => {
      scheduleSyncCanvasResolution();
    });
    resizeObserver.observe(containerRef.value);
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', scheduleSyncCanvasResolution);
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
  resizeObserver?.disconnect();
  resizeObserver = null;
});

defineExpose({
  canvasRef,
  containerRef,
  syncCanvasResolution,
});
</script>

<style scoped>
.soccer-canvas-shell {
  position: relative;
  width: auto;
  height: 100%;
  max-width: min(960px, 100%);
  max-height: 100%;
  aspect-ratio: 960 / 540;
  margin: 0 auto;
  border-radius: 12px;
  overflow: hidden;
  background: #090d16;
  border: 1px solid rgba(148, 163, 184, 0.24);
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.45);
  box-sizing: border-box;
  transform: none;
}

.soccer-canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
</style>
