import { ref, getCurrentScope, onScopeDispose } from 'vue';

export type GamePixLocale = 'de' | 'en' | 'es' | 'pt';

export type GamePixPhase =
  | 'menu'
  | 'playing'
  | 'paused'
  | 'goal'
  | 'halftime'
  | 'full_time'
  | 'level_complete'
  | 'game_over'
  | 'victory';

interface GamePixAdResult {
  success: boolean;
  message?: string;
}

export interface GamePixSdkApi {
  lifecycle?: {
    loading?: (progress: number) => number | void;
    loaded?: () => Promise<unknown>;
    gameStart?: () => boolean;
  };

  ads?: {
    interstitial?: () => Promise<GamePixAdResult>;
    reward?: () => Promise<GamePixAdResult>;
  };

  events?: {
    on?: (event: string, callback: () => void) => (() => void) | void;

    off?: (event: string, callback: () => void) => void;
  };

  happyMoment?: (type?: string) => void;
  sadMoment?: (type?: string) => void;
  lang?: () => string;
}

declare global {
  interface Window {
    GamePix?: GamePixSdkApi;
    GamePixConfig?: {
      lifecycle?: 'manual';
    };
  }
}

export interface UseGamePixOptions {
  onPauseGame?: () => void;
  onResumeGame?: () => void;
  onMuteAudio?: () => void;
  onUnmuteAudio?: () => void;
  onPauseForAd?: () => void;
  onResumeAfterAd?: () => void;
  interstitialCooldownMs?: number;
  adTimeoutMs?: number;
}

function resolveLocale(): GamePixLocale {
  if (typeof navigator === 'undefined') return 'en';

  const lang = (navigator.language || 'en').slice(0, 2).toLowerCase();

  if (lang === 'pt' || lang === 'es' || lang === 'de') {
    return lang;
  }

  return 'en';
}

export function useGamePix(options: UseGamePixOptions = {}) {
  const locale = ref<GamePixLocale>('en');
  const isShowingAd = ref(false);

  const interstitialCooldownMs = options.interstitialCooldownMs ?? 45_000;

  const adTimeoutMs = options.adTimeoutMs ?? 15_000;

  let initialized = false;
  let destroyed = false;
  let loadedSent = false;
  let gameplayActive = false;

  let lastScoreSent: number | null = null;
  let lastLevelSent: number | null = null;

  let lastInterstitialAt = 0;
  let lastHappyMomentAt = 0;

  let paused = false;
  let adInProgress = false;

  let unsubscribePause: (() => void) | void;
  let unsubscribeResume: (() => void) | void;

  let loadingPromise: Promise<void> | null = null;

  function sdk(): GamePixSdkApi | undefined {
    if (typeof window === 'undefined') return undefined;

    return window.GamePix;
  }

  function isManualLifecycle(): boolean {
    return typeof window !== 'undefined' && window.GamePixConfig?.lifecycle === 'manual';
  }

  // =====================================================
  // PAUSA E RETOMADA
  // =====================================================

  function pauseGame(): void {
    if (paused || destroyed) return;

    paused = true;

    try {
      options.onMuteAudio?.();
      options.onPauseGame?.();
      options.onPauseForAd?.();
    } catch (error) {
      console.error('[GamePix] Erro ao pausar:', error);
    }
  }

  function resumeGame(): void {
    if (!paused || destroyed) return;

    paused = false;

    try {
      options.onResumeAfterAd?.();
      options.onResumeGame?.();
      options.onUnmuteAudio?.();
    } catch (error) {
      console.error('[GamePix] Erro ao retomar:', error);
    }
  }

  function registerEvents(): void {
    const api = sdk();

    if (typeof api?.events?.on !== 'function') {
      console.warn('[GamePix] API de eventos indisponível.');
      return;
    }

    unsubscribePause = api.events.on('pause', pauseGame);

    unsubscribeResume = api.events.on('resume', resumeGame);

    console.info('[GamePix] Eventos pause/resume registrados.');
  }

  // =====================================================
  // INICIALIZAÇÃO
  // =====================================================

  function gameLoading(progress: number): void {
    if (!isManualLifecycle()) return;

    const api = sdk();

    if (!api?.lifecycle?.loading) return;

    const value = Math.max(0, Math.min(100, Math.round(progress)));

    api.lifecycle.loading(value);
  }

  async function loaded(): Promise<void> {
    if (loadedSent || destroyed) return;

    if (loadingPromise) {
      return loadingPromise;
    }

    const api = sdk();

    if (!api) {
      console.warn('[GamePix] SDK não encontrado.');
      return;
    }

    if (!isManualLifecycle()) {
      loadedSent = true;
      return;
    }

    if (!api.lifecycle?.loaded) {
      console.warn('[GamePix] lifecycle.loaded indisponível.');
      return;
    }

    loadingPromise = (async () => {
      try {
        await api.lifecycle!.loaded!();

        if (!destroyed) {
          loadedSent = true;

          console.info('[GamePix] Carregamento concluído.');
        }
      } catch (error) {
        console.error('[GamePix] Erro no carregamento:', error);
      }
    })();

    try {
      await loadingPromise;
    } finally {
      loadingPromise = null;
    }
  }

  function init(): void {
    if (initialized || destroyed) return;

    const api = sdk();

    if (!api) {
      console.warn('[GamePix] SDK não disponível. Verifique o index.html.');
      return;
    }

    initialized = true;

    locale.value = resolveLocale();

    registerEvents();

    if (isManualLifecycle()) {
      gameLoading(100);
      void loaded();
    } else {
      loadedSent = true;
    }

    console.info('[GamePix] SDK v3 inicializado.', {
      ads: Boolean(api.ads),
      interstitial: typeof api.ads?.interstitial === 'function',
      reward: typeof api.ads?.reward === 'function',
      lifecycle: Boolean(api.lifecycle),
      events: Boolean(api.events),
    });
  }

  // =====================================================
  // GAMEPLAY
  // =====================================================

  function gameplayStart(): void {
    if (destroyed || gameplayActive) return;

    if (!initialized) init();

    gameplayActive = true;

    const api = sdk();

    if (isManualLifecycle() && typeof api?.lifecycle?.gameStart === 'function') {
      if (loadedSent) {
        api.lifecycle.gameStart();
      } else {
        void loaded().then(() => {
          if (!destroyed && gameplayActive && loadedSent) {
            sdk()?.lifecycle?.gameStart?.();
          }
        });
      }
    }
  }

  function gameplayStop(): void {
    gameplayActive = false;
  }

  function updateScore(score: number): void {
    if (!Number.isFinite(score)) return;
    if (score === lastScoreSent) return;

    lastScoreSent = score;
  }

  function updateLevel(levelNumber: number): void {
    if (!Number.isFinite(levelNumber)) return;
    if (levelNumber === lastLevelSent) return;

    lastLevelSent = levelNumber;
  }

  function happyMoment(): void {
    const now = Date.now();

    if (now - lastHappyMomentAt < 1500) return;

    lastHappyMomentAt = now;

    try {
      sdk()?.happyMoment?.();
    } catch (error) {
      console.warn('[GamePix] Erro em happyMoment:', error);
    }
  }

  function notifyHappyMoment(): void {
    happyMoment();
  }

  function syncProgress(levelNumber: number, score: number): void {
    updateLevel(levelNumber);
    updateScore(score);
  }

  function syncPhase(phase: GamePixPhase | (string & {})): void {
    const normalized = phase.trim().toLowerCase();

    if (normalized === 'playing') {
      gameplayStart();
      return;
    }

    gameplayStop();

    if (normalized === 'goal' || normalized === 'level_complete' || normalized === 'victory') {
      happyMoment();
    }
  }

  // =====================================================
  // VERIFICAÇÃO DO SDK
  // =====================================================

  async function ensureReady(): Promise<boolean> {
    if (destroyed) return false;

    if (!initialized) {
      init();
    }

    const api = sdk();

    if (!api) return false;

    if (isManualLifecycle() && !loadedSent) {
      await loaded();
    }

    return !isManualLifecycle() || loadedSent;
  }

  // =====================================================
  // ANÚNCIO INTERSTITIAL
  // =====================================================

  async function showInterstitial(): Promise<void> {
    if (destroyed || adInProgress || isShowingAd.value) {
      return;
    }

    // MOCK: somente durante desenvolvimento.
    // Nenhum anúncio real é solicitado neste bloco.
    if (import.meta.env.DEV) {
      adInProgress = true;
      isShowingAd.value = true;

      console.info('[GamePix MOCK] Anúncio interstitial simulado');

      try {
        pauseGame();

        await new Promise<void>((resolve) => {
          setTimeout(resolve, 1500);
        });
      } finally {
        resumeGame();

        isShowingAd.value = false;
        adInProgress = false;
      }

      console.info('[GamePix MOCK] Simulação concluída');

      return;
    }

    const ready = await ensureReady();

    if (!ready) {
      console.warn('[GamePix] SDK não está pronto para anúncios.');
      return;
    }

    const api = sdk();

    if (typeof api?.ads?.interstitial !== 'function') {
      console.warn('[GamePix] ads.interstitial indisponível.');
      return;
    }

    const now = Date.now();

    if (lastInterstitialAt > 0 && now - lastInterstitialAt < interstitialCooldownMs) {
      console.info('[GamePix] Interstitial ignorado pelo cooldown.');
      return;
    }

    if (adInProgress) return;

    adInProgress = true;
    isShowingAd.value = true;

    let diagnosticTimer: ReturnType<typeof setTimeout> | undefined;

    try {
      console.info('[GamePix] Solicitando anúncio interstitial...');

      if (adTimeoutMs > 0) {
        diagnosticTimer = setTimeout(() => {
          console.warn('[GamePix] Solicitação ainda pendente após', adTimeoutMs, 'ms.');
        }, adTimeoutMs);
      }

      const result = await api.ads.interstitial();

      console.info('[GamePix] Resultado interstitial:', result);

      if (result?.success === true) {
        lastInterstitialAt = Date.now();

        console.info('[GamePix] Fluxo interstitial concluído.');
      } else {
        console.warn('[GamePix] Anúncio não exibido:', result?.message ?? 'Motivo não informado.');
      }
    } catch (error) {
      console.error('[GamePix] Erro no interstitial:', error);
    } finally {
      if (diagnosticTimer) {
        clearTimeout(diagnosticTimer);
      }

      adInProgress = false;
      isShowingAd.value = false;
    }
  }

  // =====================================================
  // ANÚNCIO RECOMPENSADO
  // =====================================================

  async function showRewarded(): Promise<boolean> {
    if (destroyed || adInProgress || isShowingAd.value) {
      return false;
    }

    // MOCK: simula uma recompensa no desenvolvimento.
    if (import.meta.env.DEV) {
      adInProgress = true;
      isShowingAd.value = true;

      console.info('[GamePix MOCK] Anúncio recompensado simulado');

      try {
        pauseGame();

        await new Promise<void>((resolve) => {
          setTimeout(resolve, 1500);
        });

        console.info('[GamePix MOCK] Recompensa simulada');

        return true;
      } finally {
        resumeGame();

        isShowingAd.value = false;
        adInProgress = false;
      }
    }

    const ready = await ensureReady();

    if (!ready) return false;

    const api = sdk();

    if (typeof api?.ads?.reward !== 'function') {
      console.warn('[GamePix] ads.reward indisponível.');
      return false;
    }

    if (adInProgress) return false;

    adInProgress = true;
    isShowingAd.value = true;

    try {
      console.info('[GamePix] Solicitando anúncio recompensado...');

      const result = await api.ads.reward();

      console.info('[GamePix] Resultado rewarded:', result);

      if (result?.success === true) {
        return true;
      }

      console.warn(
        '[GamePix] Recompensa não concedida:',
        result?.message ?? 'Anúncio não concluído.',
      );

      return false;
    } catch (error) {
      console.error('[GamePix] Erro no rewarded:', error);

      return false;
    } finally {
      adInProgress = false;
      isShowingAd.value = false;
    }
  }

  // =====================================================
  // LIMPEZA
  // =====================================================

  function destroy(): void {
    if (destroyed) return;

    if (typeof unsubscribePause === 'function') {
      unsubscribePause();
    } else {
      sdk()?.events?.off?.('pause', pauseGame);
    }

    if (typeof unsubscribeResume === 'function') {
      unsubscribeResume();
    } else {
      sdk()?.events?.off?.('resume', resumeGame);
    }

    destroyed = true;
    initialized = false;
    gameplayActive = false;
  }

  if (getCurrentScope()) {
    onScopeDispose(destroy);
  }

  return {
    locale,
    isShowingAd,

    init,
    destroy,

    gameLoading,
    loaded,

    gameplayStart,
    gameplayStop,

    updateScore,
    updateLevel,

    happyMoment,
    notifyHappyMoment,

    syncProgress,
    syncPhase,

    showInterstitial,
    showRewarded,
  };
}
