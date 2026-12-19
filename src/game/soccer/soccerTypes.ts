export type GameMode = 'pve' | 'pvp' | 'tournament';
export type DifficultyLevel = 'easy' | 'medium' | 'hard';
export type TeamId = 'team1' | 'team2';
export type PlayerRole = 'gk' | 'def' | 'mid' | 'fwd';
export type KitVariant = 'default' | 'white' | 'yellow';
export type SoccerPhase = 'menu' | 'playing' | 'paused' | 'goal' | 'full_time';

export interface Vec2 {
  x: number;
  y: number;
}

export interface OpponentVisualMeta {
  opponentName?: string;
  opponentKit?: KitVariant;
}

export interface PlayerState {
  id: string;
  team: TeamId;
  role: PlayerRole;
  homePos: Vec2;
  pos: Vec2;
  vel: Vec2;
  radius: number;
  maxSpeed: number;
  /** Shot charge progress normalized between 0 and 1 */
  charge: number;
  /** Sprint stamina between 0 and 100 */
  stamina: number;
  kickCooldown: number;
  exhausted?: boolean;
}

export interface BallState {
  pos: Vec2;
  vel: Vec2;
  radius: number;
  /** Normalized curve/spin factor between -1 and 1 */
  spin: number;
  possessedByPlayerId: string | null;
}

export interface RefereeState {
  pos: Vec2;
  targetX: number;
  targetY: number;
  speed: number;
}

export interface SoccerInputState {
  moveX: number;
  moveY: number;
  sprint: boolean;
  kickHeld: boolean;
  kickJustReleased: boolean;
  passJustPressed: boolean;
  switchPlayer: boolean;
}

export interface GoalParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
}

export interface GoalCelebrationState {
  active: boolean;
  scoringTeam: TeamId | null;
  timer: number;
  duration: number;
  shakeIntensity: number;
  particles: readonly GoalParticle[];
}

export interface TournamentMatchHudItem {
  id: string;
  label: string;
  homeName: string;
  awayName: string;
  homeScore: number | null;
  awayScore: number | null;
}

export interface TournamentHudSnapshot extends OpponentVisualMeta {
  active: boolean;
  stageLabel: string;
  goldenGoal: boolean;
  canAdvanceNextMatch: boolean;
  eliminated: boolean;
  championName: string | null;
  matches: readonly TournamentMatchHudItem[];
}

export interface SoccerHudSnapshot extends OpponentVisualMeta {
  phase?: SoccerPhase;
  running: boolean;
  paused: boolean;
  finished: boolean;
  victory: boolean;
  mode: GameMode;
  humanTeam?: TeamId;
  player1Score: number;
  player2Score: number;
  bestGoalDiff: number;
  timeLeft: number;
  matchDurationSeconds?: number;
  difficulty: DifficultyLevel;
  isMuted: boolean;
  mobileSupported: boolean;
  goldenGoal?: boolean;
  tournament?: TournamentHudSnapshot | null;
}
