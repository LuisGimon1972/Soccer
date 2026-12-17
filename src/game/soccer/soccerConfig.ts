import type { DifficultyLevel, GameMode, PlayerRole } from './soccerTypes';

export interface RoleFormationSpec {
  role: PlayerRole;
  xRatio: number;
  yRatio: number;
  isGoalkeeper?: boolean;
}

export interface DifficultySpec {
  cpuMaxSpeed: number;
  cpuReactionDelay: number;
  cpuKickPower: number;
  positionDeadZone: number;
}

const FIXED_FPS = 60;

export const SOCCER_RUNTIME_CONFIG = {
  defaultLocale: 'en' as const,
  defaultMode: 'pve' as GameMode,
  defaultDifficulty: 'medium' as DifficultyLevel,
  mobileSupported: true,
  maxDeltaSeconds: 0.05,
  fixedStepSeconds: 1 / FIXED_FPS,
} as const;

export const PITCH_CONFIG = {
  width: 960,
  height: 540,
  marginX: 76,
  marginY: 48,
  goalWidth: 132,
  goalDepth: 28,
  penaltyDepth: 112,
  penaltyHeight: 240,
  centerCircleRadius: 68,
  matchDurationSeconds: 300,
  ballRadius: 7,
  playerRadius: 15,
  goalkeeperRadius: 16,
  refereeRadius: 11,
  ballFriction: 0.975,
  ballWallBounce: 0.74,
  playerAccel: 940,
  playerFriction: 0.78,
  baseMaxSpeed: 155,
  sprintMultiplier: 1.15,
  minKickSpeed: 200,
  maxKickSpeed: 390,
  spinInfluence: 85,
} as const;

export const TEAM_FORMATION_SPECS: readonly RoleFormationSpec[] = [
  { role: 'gk', xRatio: 0.045, yRatio: 0.5, isGoalkeeper: true },
  { role: 'def', xRatio: 0.19, yRatio: 0.52 },
  { role: 'mid', xRatio: 0.34, yRatio: 0.28 },
  { role: 'fwd', xRatio: 0.44, yRatio: 0.72 },
] as const;

export const DIFFICULTY_CONFIG: Record<DifficultyLevel, DifficultySpec> = {
  easy: {
    cpuMaxSpeed: 120,
    cpuReactionDelay: 0.28,
    cpuKickPower: 0.45,
    positionDeadZone: 14,
  },
  medium: {
    cpuMaxSpeed: 145,
    cpuReactionDelay: 0.16,
    cpuKickPower: 0.65,
    positionDeadZone: 8,
  },
  hard: {
    cpuMaxSpeed: 170,
    cpuReactionDelay: 0.09,
    cpuKickPower: 0.82,
    positionDeadZone: 4,
  },
};

export const TOURNAMENT_CONFIG = {
  participantCount: 4,
  goldenGoalOnTie: true,
  defaultMatchDurationSeconds: 180,
} as const;
