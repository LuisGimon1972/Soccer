import { ref } from 'vue';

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

export interface GamePixSdkApi {
  gameLoading?: (progress: number) => void;
  loaded?: () => void;
  gameAction?: () => void;
  gameplayStart?: () => void;
  gameplayStop?: () => void;
  updateScore?: (score: number) => void;
  updateLevel?: (level: number) => void;
  happyMoment?: () => void;
  interstitialAd?: () => Promise<unknown>;
  rewardAd?: () => Promise<unknown>;
}

declare global {
  interface Window {
    GamePix?: GamePixSdkApi;
    gpx?: () => GamePixSdkApi;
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

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    Promise.resolve(promise)
      .then((value) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(value);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      });
  });
}

export function useGamePix(options: UseGamePixOptions = {}) {
  const locale = ref<GamePixLocale>('en');
  const isShowingAd = ref(false);

  const interstitialCooldownMs = options.interstitialCooldownMs ?? 45_000;
  const adTimeoutMs = options.adTimeoutMs ?? 15_000;

  let loadedSent = false;
  let gameplayActive = false;
  let lastScoreSent: number | null = null;
  let lastLevelSent: number | null = null;
  let lastInterstitialAt = 0;

  function sdk(): GamePixSdkApi | undefined {
    if (typeof window === 'undefined') return undefined;
    if (typeof window.gpx === 'function') {
      return window.gpx();
    }
    return window.GamePix;
  }

  function gameLoading(progress: number): void {
    const clamped = Math.max(0, Math.min(100, Math.round(progress)));
    sdk()?.gameLoading?.(clamped);
  }

  function loaded(): void {
    const api = sdk();
    if (!api || loadedSent) return;
    loadedSent = true;
    api.loaded?.();
  }

  function init(): void {
    locale.value = 'en';
    gameLoading(100);
    loaded();
  }

  function gameplayStart(): void {
    const api = sdk();
    if (!api) return;
    if (!gameplayActive) {
      gameplayActive = true;
      api.gameplayStart?.();
      api.gameAction?.();
    }
  }

  function gameplayStop(): void {
    const api = sdk();
    if (!api) return;
    if (gameplayActive) {
      gameplayActive = false;
      api.gameplayStop?.();
    }
  }

  function updateScore(score: number): void {
    if (!Number.isFinite(score) || score === lastScoreSent) return;
    lastScoreSent = score;
    sdk()?.updateScore?.(score);
  }

  function updateLevel(levelNumber: number): void {
    if (!Number.isFinite(levelNumber) || levelNumber === lastLevelSent) return;
    lastLevelSent = levelNumber;
    sdk()?.updateLevel?.(levelNumber);
  }

  function happyMoment(): void {
    sdk()?.happyMoment?.();
  }

  function notifyHappyMoment(): void {
    happyMoment();
  }

  function syncProgress(levelNumber: number, score: number): void {
    updateLevel(levelNumber);
    updateScore(score);
  }

  function syncPhase(phase: GamePixPhase | string): void {
    if (phase === 'playing') {
      gameplayStart();
      return;
    }

    gameplayStop();

    if (phase === 'goal' || phase === 'level_complete' || phase === 'victory') {
      happyMoment();
    }
  }

  async function showInterstitial(): Promise<void> {
    const api = sdk();
    if (!api?.interstitialAd || isShowingAd.value) return;

    const now = Date.now();
    if (now - lastInterstitialAt < interstitialCooldownMs) return;

    isShowingAd.value = true;
    lastInterstitialAt = now;
    options.onPauseGame?.();
    options.onPauseForAd?.();
    options.onMuteAudio?.();

    try {
      await withTimeout(Promise.resolve(api.interstitialAd()), adTimeoutMs);
    } finally {
      options.onUnmuteAudio?.();
      options.onResumeAfterAd?.();
      options.onResumeGame?.();
      isShowingAd.value = false;
    }
  }

  async function showRewarded(): Promise<boolean> {
    const api = sdk();
    if (!api?.rewardAd || isShowingAd.value) return false;

    isShowingAd.value = true;
    options.onPauseGame?.();
    options.onPauseForAd?.();
    options.onMuteAudio?.();

    let rewarded = false;
    try {
      const result = await withTimeout(Promise.resolve(api.rewardAd()), adTimeoutMs);
      if (result && typeof result === 'object') {
        const record = result as { reward?: unknown; success?: unknown };
        rewarded = Boolean(record.reward ?? record.success);
      } else {
        rewarded = Boolean(result);
      }
    } finally {
      options.onUnmuteAudio?.();
      options.onResumeAfterAd?.();
      options.onResumeGame?.();
      isShowingAd.value = false;
    }

    return rewarded;
  }

  return {
    locale,
    isShowingAd,
    init,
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
