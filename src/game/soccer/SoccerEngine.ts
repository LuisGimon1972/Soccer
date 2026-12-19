import { computeRoleInput, createEmptyInput } from './soccerAi';
import { SoccerAudioController } from './soccerAudio';
import {
  DIFFICULTY_CONFIG,
  PITCH_CONFIG,
  SOCCER_RUNTIME_CONFIG,
  TEAM_FORMATION_SPECS,
} from './soccerConfig';
import {
  checkGoalScored,
  createGoalCelebration,
  executeDirectedPass,
  resolvePlayerBallCollision,
  resolvePlayerSeparations,
  stepBallPhysics,
  stepGoalCelebration,
  stepPlayerPhysics,
  updateBallPossessionDribble,
} from './soccerPhysics';
import { renderSoccerScene } from './soccerRenderer';
import {
  createFourTeamKnockout,
  resolveTournamentMatchResult,
  type TournamentMatch,
  type TournamentState,
} from './soccerTournament';
import type {
  BallState,
  DifficultyLevel,
  GameMode,
  GoalCelebrationState,
  KitVariant,
  PlayerState,
  RefereeState,
  SoccerHudSnapshot,
  SoccerInputState,
  SoccerPhase,
  TeamId,
  TournamentHudSnapshot,
} from './soccerTypes';

const HUMAN_PLAYER_MAX_SPEED = PITCH_CONFIG.baseMaxSpeed;
const BEST_GOAL_DIFF_STORAGE_KEY = 'soccer_evolution_best_goal_diff';
const CALL_SUPPORT_DURATION_SECONDS = 1.1;

interface TeamRoleAssignments {
  presserId: string | null;
  runnerId: string | null;
  shortSupportId: string | null;
}

function safeNum(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

function createEmptyCelebration(): GoalCelebrationState {
  return {
    active: false,
    scoringTeam: null,
    timer: 0,
    duration: 2.2,
    shakeIntensity: 0,
    particles: [],
  };
}

export class SoccerEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly onHudChange: (snapshot: SoccerHudSnapshot) => void;
  private readonly audio = new SoccerAudioController();

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedTime = 0;

  private running = false;
  private paused = false;
  private adMuted = false;
  private finished = false;
  private victory = false;
  private goldenGoal = false;
  private humanEliminatedInTournament = false;

  private mode: GameMode = SOCCER_RUNTIME_CONFIG.defaultMode;
  private difficulty: DifficultyLevel = SOCCER_RUNTIME_CONFIG.defaultDifficulty;
  private matchDurationSeconds: number = PITCH_CONFIG.matchDurationSeconds;

  private tournament: TournamentState | null = null;

  private player1Score = 0;
  private player2Score = 0;
  private bestGoalDiff: number = this.loadBestGoalDiff();
  private timeLeft: number = PITCH_CONFIG.matchDurationSeconds;
  private nextKickoffTeam: TeamId | null = null;

  private ball: BallState = this.createInitialBall();
  private team1: PlayerState[] = [];
  private team2: PlayerState[] = [];
  private referee: RefereeState = this.createInitialReferee();
  private celebration: GoalCelebrationState = createEmptyCelebration();

  private activeP1Index = 0;
  private activeP2Index = 0;

  private p1SupportCallTimer = 0;
  private p2SupportCallTimer = 0;

  private p1Input: SoccerInputState = createEmptyInput();
  private p2Input: SoccerInputState = createEmptyInput();

  constructor(canvas: HTMLCanvasElement, onHudChange: (snapshot: SoccerHudSnapshot) => void) {
    this.canvas = canvas;
    this.onHudChange = onHudChange;
    this.resetPositionsForKickoff();
    this.emitHud();
    this.renderFrame();
  }

  private playSound(sound: 'whistle' | 'pass' | 'kick' | 'goal' | 'victory' | 'fulltime'): void {
    if (this.adMuted) return;
    try {
      this.audio.play(sound);
    } catch {
      // Ignora falhas de áudio em ambientes restritos
    }
  }

  private isAiOpponentMode(): boolean {
    return this.mode === 'pve' || this.mode === 'tournament';
  }

  private getHumanTeam(): TeamId {
    return this.isAiOpponentMode() ? 'team2' : 'team1';
  }

  private getHumanSquad(): PlayerState[] {
    return this.getHumanTeam() === 'team1' ? this.team1 : this.team2;
  }

  private isHumanTeamPlayer(team: TeamId): boolean {
    if (this.mode === 'pvp') {
      return team === 'team1' || team === 'team2';
    }
    return team === this.getHumanTeam();
  }

  private getCurrentTournamentMatch(): TournamentMatch | null {
    if (!this.tournament) return null;
    return (
      this.tournament.matches[this.tournament.currentMatchIndex] ??
      this.tournament.matches[this.tournament.matches.length - 1] ??
      null
    );
  }

  private getActiveOpponentKit(): KitVariant {
    if (!this.tournament) return 'default';
    const currentMatch = this.getCurrentTournamentMatch();
    if (!currentMatch) return 'default';
    const aiEntrant = currentMatch.home.isHuman ? currentMatch.away : currentMatch.home;
    return aiEntrant.kit ?? 'default';
  }

  private getActiveOpponentName(): string {
    if (this.mode === 'pvp') return 'P2';
    if (!this.tournament) return 'AI';
    const currentMatch = this.getCurrentTournamentMatch();
    if (!currentMatch) return 'AI';
    const aiEntrant = currentMatch.home.isHuman ? currentMatch.away : currentMatch.home;
    return aiEntrant.name;
  }

  private getDefaultOutfieldIndex(squad: PlayerState[]): number {
    const idx = squad.findIndex((p) => p.role !== 'gk');
    return idx >= 0 ? idx : 0;
  }

  private assignControlToPlayer(playerId: string): void {
    const humanSquad = this.getHumanSquad();
    const p1Idx = humanSquad.findIndex((m) => m.id === playerId);
    if (p1Idx >= 0) {
      this.activeP1Index = p1Idx;
      return;
    }

    if (this.mode === 'pvp') {
      const p2Idx = this.team2.findIndex((m) => m.id === playerId);
      if (p2Idx >= 0) {
        this.activeP2Index = p2Idx;
      }
    }
  }

  private clearInputEdgeFlags(): void {
    this.p1Input.kickJustReleased = false;
    this.p1Input.passJustPressed = false;
    this.p1Input.switchPlayer = false;
    this.p2Input.kickJustReleased = false;
    this.p2Input.passJustPressed = false;
    this.p2Input.switchPlayer = false;
  }

  private createInitialBall(): BallState {
    return {
      pos: { x: PITCH_CONFIG.width / 2, y: PITCH_CONFIG.height / 2 },
      vel: { x: 0, y: 0 },
      radius: PITCH_CONFIG.ballRadius,
      spin: 0,
      possessedByPlayerId: null,
    };
  }

  private createInitialReferee(): RefereeState {
    return {
      pos: { x: PITCH_CONFIG.width * 0.5, y: PITCH_CONFIG.marginY + 26 },
      targetX: PITCH_CONFIG.width * 0.5,
      targetY: PITCH_CONFIG.marginY + 26,
      speed: 155,
    };
  }

  private createTeam(team: TeamId): PlayerState[] {
    const isTeam1 = team === 'team1';
    const fieldLeft = PITCH_CONFIG.marginX;
    const fieldWidth = PITCH_CONFIG.width - PITCH_CONFIG.marginX * 2;
    const fieldHeight = PITCH_CONFIG.height;
    const speed = this.isHumanTeamPlayer(team)
      ? HUMAN_PLAYER_MAX_SPEED
      : DIFFICULTY_CONFIG[this.difficulty].cpuMaxSpeed;

    return TEAM_FORMATION_SPECS.map((spec, index) => {
      const xRatio = isTeam1 ? spec.xRatio : 1 - spec.xRatio;
      const homeX = fieldLeft + fieldWidth * xRatio;
      const homeY = fieldHeight * spec.yRatio;

      return {
        id: `${team}-${spec.role}-${index}`,
        team,
        role: spec.role,
        homePos: { x: homeX, y: homeY },
        pos: { x: homeX, y: homeY },
        vel: { x: 0, y: 0 },
        radius: spec.role === 'gk' ? PITCH_CONFIG.goalkeeperRadius : PITCH_CONFIG.playerRadius,
        maxSpeed: speed,
        charge: 0,
        stamina: 100,
        kickCooldown: 0,
      };
    });
  }

  private resetPositionsForKickoff(): void {
    this.team1 = this.createTeam('team1');
    this.team2 = this.createTeam('team2');
    this.ball = this.createInitialBall();
    this.referee = this.createInitialReferee();
    this.activeP1Index = this.getDefaultOutfieldIndex(this.getHumanSquad());
    this.activeP2Index = this.getDefaultOutfieldIndex(this.team2);
    this.p1SupportCallTimer = 0;
    this.p2SupportCallTimer = 0;
  }

  private applyKickoffForTeam(kickingTeam: TeamId): void {
    const squad = kickingTeam === 'team1' ? this.team1 : this.team2;
    const centerPlayer = squad.find((p) => p.role !== 'gk') ?? squad[0];
    if (!centerPlayer) return;

    const offsetX = kickingTeam === 'team1' ? -14 : 14;
    centerPlayer.pos.x = PITCH_CONFIG.width / 2 + offsetX;
    centerPlayer.pos.y = PITCH_CONFIG.height / 2;
    centerPlayer.vel.x = 0;
    centerPlayer.vel.y = 0;
    centerPlayer.kickCooldown = 0;

    this.ball.pos.x = PITCH_CONFIG.width / 2;
    this.ball.pos.y = PITCH_CONFIG.height / 2;
    this.ball.vel.x = 0;
    this.ball.vel.y = 0;
    this.ball.possessedByPlayerId = centerPlayer.id;

    if (this.isHumanTeamPlayer(kickingTeam)) {
      this.assignControlToPlayer(centerPlayer.id);
    }
  }

  public getMode(): GameMode {
    return this.mode;
  }

  public setMode(mode: GameMode): void {
    this.mode = mode;
    if (mode !== 'tournament') {
      this.tournament = null;
      this.goldenGoal = false;
      this.humanEliminatedInTournament = false;
    }
    this.nextKickoffTeam = null;
    this.resetPositionsForKickoff();
    this.emitHud();
    this.renderFrame();
  }

  public getTournamentState(): TournamentState | null {
    return this.tournament;
  }

  public startTournamentMode(humanTeam: TeamId = 'team2'): void {
    this.startKnockoutTournament(humanTeam);
  }

  public startKnockoutTournament(humanTeam: TeamId = 'team2'): void {
    if (!this.adMuted) {
      try {
        void this.audio.unlock();
      } catch {}
    }
    this.mode = 'tournament';
    this.humanEliminatedInTournament = false;
    this.tournament = createFourTeamKnockout(humanTeam);
    this.startSingleMatch(true);
  }

  public advanceTournamentMatch(): void {
    if (!this.tournament || !this.tournament.active) return;
    this.startSingleMatch(true);
  }

  private startSingleMatch(keepTournament: boolean): void {
    if (!keepTournament) {
      this.tournament = null;
      this.humanEliminatedInTournament = false;
    }
    this.player1Score = 0;
    this.player2Score = 0;
    this.victory = false;
    this.finished = false;
    this.goldenGoal = false;
    this.paused = false;
    this.running = true;
    this.nextKickoffTeam = null;
    this.timeLeft = Math.max(
      1,
      safeNum(this.matchDurationSeconds, PITCH_CONFIG.matchDurationSeconds),
    );
    this.celebration = createEmptyCelebration();

    this.clearInputEdgeFlags();
    this.resetPositionsForKickoff();
    this.playSound('whistle');
    this.emitHud();
    this.startLoop();
  }

  public setDifficulty(difficulty: DifficultyLevel): void {
    this.difficulty = difficulty;
    const cpuSpeed = DIFFICULTY_CONFIG[difficulty].cpuMaxSpeed;
    for (const p of [...this.team1, ...this.team2]) {
      if (!this.isHumanTeamPlayer(p.team)) {
        p.maxSpeed = cpuSpeed;
      }
    }
    this.emitHud();
  }

  public getMatchDuration(): number {
    return this.matchDurationSeconds;
  }

  public setMatchDuration(seconds: number): void {
    const validSeconds = Math.max(10, safeNum(seconds, PITCH_CONFIG.matchDurationSeconds));
    this.matchDurationSeconds = validSeconds;
    if (!this.running && !this.finished) {
      this.timeLeft = validSeconds;
      this.emitHud();
    }
  }

  public setPlayerInputs(p1: SoccerInputState, p2: SoccerInputState): void {
    this.p1Input = {
      moveX: safeNum(p1.moveX),
      moveY: safeNum(p1.moveY),
      sprint: Boolean(p1.sprint),
      kickHeld: Boolean(p1.kickHeld),
      kickJustReleased: this.p1Input.kickJustReleased || Boolean(p1.kickJustReleased),
      passJustPressed: this.p1Input.passJustPressed || Boolean(p1.passJustPressed),
      switchPlayer: this.p1Input.switchPlayer || Boolean(p1.switchPlayer),
    };
    this.p2Input = {
      moveX: safeNum(p2.moveX),
      moveY: safeNum(p2.moveY),
      sprint: Boolean(p2.sprint),
      kickHeld: Boolean(p2.kickHeld),
      kickJustReleased: this.p2Input.kickJustReleased || Boolean(p2.kickJustReleased),
      passJustPressed: this.p2Input.passJustPressed || Boolean(p2.passJustPressed),
      switchPlayer: this.p2Input.switchPlayer || Boolean(p2.switchPlayer),
    };
  }

  public startMatch(): void {
    if (this.mode === 'tournament') {
      this.startKnockoutTournament(this.getHumanTeam());
      return;
    }
    this.startSingleMatch(false);
  }

  public togglePause(): void {
    if (!this.running || this.finished) return;
    this.paused = !this.paused;
    this.clearInputEdgeFlags();
    this.emitHud();
    if (!this.paused) {
      if (!this.adMuted) {
        try {
          void this.audio.unlock();
        } catch {}
      }
      this.lastTimestamp = performance.now();
      this.startLoop();
    } else {
      this.stopLoop();
      this.renderFrame();
    }
  }

  public exitToMenu(): void {
    this.stopLoop();
    this.running = false;
    this.paused = false;
    this.finished = false;
    this.victory = false;
    this.goldenGoal = false;
    this.humanEliminatedInTournament = false;
    this.tournament = null;
    this.nextKickoffTeam = null;
    this.celebration.active = false;
    this.timeLeft = this.matchDurationSeconds;
    this.clearInputEdgeFlags();
    this.resetPositionsForKickoff();
    this.emitHud();
    this.renderFrame();
  }

  public toggleMute(): void {
    try {
      this.audio.toggleMute();
    } catch {}
    this.emitHud();
  }

  public setMuted(muted: boolean): void {
    try {
      const audioWithSetter = this.audio as SoccerAudioController & {
        setMuted?: (value: boolean) => void;
      };
      if (typeof audioWithSetter.setMuted === 'function') {
        audioWithSetter.setMuted(muted);
      } else if (this.audio.isMuted() !== muted) {
        this.audio.toggleMute();
      }
    } catch {}
    this.emitHud();
  }

  public setAdMuted(muted: boolean): void {
    this.adMuted = muted;
    try {
      const audioWithAdSetter = this.audio as SoccerAudioController & {
        setAdMuted?: (value: boolean) => void;
      };
      if (typeof audioWithAdSetter.setAdMuted === 'function') {
        audioWithAdSetter.setAdMuted(muted);
      } else if (this.audio.isMuted() !== muted) {
        this.audio.toggleMute();
      }
      if (!muted) {
        void this.audio.unlock();
      }
    } catch {}

    if (muted) {
      this.stopLoop();
    } else if (!this.paused && (this.running || (this.finished && this.victory))) {
      this.startLoop();
    }
  }

  public dispose(): void {
    this.stopLoop();
    try {
      this.audio.dispose();
    } catch {}
  }

  private startLoop(): void {
    if (this.rafId !== null || this.adMuted) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      if (this.adMuted) {
        this.rafId = null;
        return;
      }

      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(SOCCER_RUNTIME_CONFIG.maxDeltaSeconds, Math.max(0, safeNum(rawDt)));

      this.step(dt);
      this.renderFrame();

      const keepAnimatingVictory = this.finished && this.victory && !this.paused;
      if ((this.running && !this.paused) || keepAnimatingVictory) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.rafId = null;
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private getOutfieldDistanceRanking(squad: PlayerState[]): PlayerState[] {
    return squad
      .filter((p) => p.role !== 'gk')
      .slice()
      .sort(
        (a, b) =>
          Math.hypot(this.ball.pos.x - a.pos.x, this.ball.pos.y - a.pos.y) -
          Math.hypot(this.ball.pos.x - b.pos.x, this.ball.pos.y - b.pos.y),
      );
  }

  private computeTeamRoleAssignments(
    team: TeamId,
    carrier: PlayerState | null,
    p1ControlledId: string | null,
    p2ControlledId: string | null,
  ): TeamRoleAssignments {
    const squad = team === 'team1' ? this.team1 : this.team2;
    const outfields = squad.filter((p) => p.role !== 'gk');
    const ranked = this.getOutfieldDistanceRanking(squad);

    const presser = ranked.find((p) => p.id !== p1ControlledId && p.id !== p2ControlledId) ?? null;

    const goalX = team === 'team1' ? PITCH_CONFIG.width : 0;
    const runner =
      outfields
        .filter((p) => p.id !== carrier?.id && p.id !== p1ControlledId && p.id !== p2ControlledId)
        .sort((a, b) => Math.abs(goalX - a.pos.x) - Math.abs(goalX - b.pos.x))[0] ?? null;

    const anchorX = carrier ? carrier.pos.x : this.ball.pos.x;
    const anchorY = carrier ? carrier.pos.y : this.ball.pos.y;
    const shortSupport =
      outfields
        .filter(
          (p) =>
            p.id !== carrier?.id &&
            p.id !== runner?.id &&
            p.id !== p1ControlledId &&
            p.id !== p2ControlledId,
        )
        .sort((a, b) => {
          const distA = Math.hypot(a.pos.x - anchorX, a.pos.y - anchorY);
          const distB = Math.hypot(b.pos.x - anchorX, b.pos.y - anchorY);
          return Math.abs(distA - 125) - Math.abs(distB - 125);
        })[0] ?? null;

    return {
      presserId: presser?.id ?? null,
      runnerId: runner?.id ?? null,
      shortSupportId: shortSupport?.id ?? null,
    };
  }

  private findBestCollectivePassTarget(
    passer: PlayerState,
    teammates: PlayerState[],
    opponents: PlayerState[],
  ): { mate: PlayerState; score: number } | null {
    const candidates = teammates.filter((m) => m.id !== passer.id && m.role !== 'gk');
    if (candidates.length === 0) return null;

    const targetGoalX =
      passer.team === 'team1' ? PITCH_CONFIG.width - PITCH_CONFIG.marginX : PITCH_CONFIG.marginX;
    const targetGoalY = PITCH_CONFIG.height * 0.5;

    let best: { mate: PlayerState; score: number } | null = null;

    for (const mate of candidates) {
      const dx = mate.pos.x - passer.pos.x;
      const dy = mate.pos.y - passer.pos.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 45 || dist > 330) continue;

      const forwardGain =
        passer.team === 'team1'
          ? (mate.pos.x - passer.pos.x) / PITCH_CONFIG.width
          : (passer.pos.x - mate.pos.x) / PITCH_CONFIG.width;

      let nearestOppToMate = Number.POSITIVE_INFINITY;
      for (const opp of opponents) {
        if (opp.role === 'gk') continue;
        const d = Math.hypot(opp.pos.x - mate.pos.x, opp.pos.y - mate.pos.y);
        if (d < nearestOppToMate) nearestOppToMate = d;
      }

      let laneBlockedPenalty = 0;
      const midX = (passer.pos.x + mate.pos.x) * 0.5;
      const midY = (passer.pos.y + mate.pos.y) * 0.5;
      for (const opp of opponents) {
        const dLane = Math.hypot(opp.pos.x - midX, opp.pos.y - midY);
        if (dLane < 34) {
          laneBlockedPenalty += 0.65;
        }
      }

      const goalProximity =
        1 - Math.hypot(targetGoalX - mate.pos.x, targetGoalY - mate.pos.y) / PITCH_CONFIG.width;
      const freedomBonus = Math.min(1, nearestOppToMate / 110);

      const score =
        forwardGain * 1.35 + goalProximity * 0.55 + freedomBonus * 0.8 - laneBlockedPenalty;

      if (!best || score > best.score) {
        best = { mate, score };
      }
    }

    return best;
  }

  private stepCelebrationPhase(dt: number): boolean {
    if (!this.celebration.active) return false;

    stepGoalCelebration(this.celebration, dt);
    if (!this.celebration.active) {
      if (this.goldenGoal && this.player1Score !== this.player2Score) {
        this.finishMatch();
        return true;
      }
      const kickingTeam = this.nextKickoffTeam;
      this.nextKickoffTeam = null;
      this.resetPositionsForKickoff();
      if (kickingTeam) {
        this.applyKickoffForTeam(kickingTeam);
      }
      this.playSound('whistle');
    }
    return true;
  }

  private stepMatchClock(dt: number): boolean {
    if (this.goldenGoal) return false;

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft > 0) return false;

    if (this.tournament?.active && this.player1Score === this.player2Score) {
      this.goldenGoal = true;
      this.playSound('whistle');
      this.emitHud();
      return false;
    }

    this.finishMatch();
    return true;
  }

  private updateSupportCallTimers(
    dt: number,
    humanTeam: TeamId,
    humanSquad: PlayerState[],
    p1ControlledId: string | null,
    p2ControlledId: string | null,
  ): void {
    this.p1SupportCallTimer = Math.max(0, this.p1SupportCallTimer - dt);
    this.p2SupportCallTimer = Math.max(0, this.p2SupportCallTimer - dt);

    if (this.p1Input.passJustPressed && p1ControlledId) {
      const p1Player = humanSquad.find((m) => m.id === p1ControlledId);
      if (p1Player && this.ball.possessedByPlayerId !== p1Player.id) {
        const dist = Math.hypot(this.ball.pos.x - p1Player.pos.x, this.ball.pos.y - p1Player.pos.y);
        if (dist > p1Player.radius + this.ball.radius + 14) {
          this.p1SupportCallTimer = CALL_SUPPORT_DURATION_SECONDS;
        }
      }
    }

    if (this.mode === 'pvp' && this.p2Input.passJustPressed && p2ControlledId) {
      const p2Player = this.team2.find((m) => m.id === p2ControlledId);
      if (p2Player && this.ball.possessedByPlayerId !== p2Player.id) {
        const dist = Math.hypot(this.ball.pos.x - p2Player.pos.x, this.ball.pos.y - p2Player.pos.y);
        if (dist > p2Player.radius + this.ball.radius + 14) {
          this.p2SupportCallTimer = CALL_SUPPORT_DURATION_SECONDS;
        }
      }
    }

    void humanTeam;
  }

  private computeAiOutfieldAdjustment(
    player: PlayerState,
    teammates: PlayerState[],
    opponents: PlayerState[],
    carrier: PlayerState | null,
    roles: TeamRoleAssignments,
    supportActive: boolean,
    base: {
      moveX: number;
      moveY: number;
      sprint: boolean;
      kickHeld: boolean;
      kickJustReleased: boolean;
      passJustPressed: boolean;
    },
  ) {
    let { moveX, moveY, sprint, kickHeld, kickJustReleased, passJustPressed } = base;
    const distToBall = Math.hypot(this.ball.pos.x - player.pos.x, this.ball.pos.y - player.pos.y);
    const opponentHasBall = Boolean(carrier && carrier.team !== player.team);
    const isPresser = roles.presserId === player.id;
    const isRunner = roles.runnerId === player.id;
    const isShortSupport = roles.shortSupportId === player.id;

    const attackDirX = player.team === 'team1' ? 1 : -1;
    const targetGoalX =
      player.team === 'team1' ? PITCH_CONFIG.width - PITCH_CONFIG.marginX : PITCH_CONFIG.marginX;
    const ownGoalX =
      player.team === 'team1' ? PITCH_CONFIG.marginX : PITCH_CONFIG.width - PITCH_CONFIG.marginX;
    const targetGoalY = PITCH_CONFIG.height * 0.5;

    if (supportActive) {
      if (distToBall > 14) {
        moveX = (this.ball.pos.x - player.pos.x) / distToBall;
        moveY = (this.ball.pos.y - player.pos.y) / distToBall;
        sprint = true;
      }
    } else if (this.ball.possessedByPlayerId === player.id) {
      const toGoalX = targetGoalX - player.pos.x;
      const toGoalY = targetGoalY - player.pos.y;
      const goalDist = Math.max(1, Math.hypot(toGoalX, toGoalY));

      let nearestOppDist = Number.POSITIVE_INFINITY;
      for (const opp of opponents) {
        if (opp.role === 'gk') continue;
        const d = Math.hypot(opp.pos.x - player.pos.x, opp.pos.y - player.pos.y);
        if (d < nearestOppDist) nearestOppDist = d;
      }

      const bestPass = this.findBestCollectivePassTarget(player, teammates, opponents);

      if (goalDist < 190 && player.kickCooldown <= 0) {
        moveX = toGoalX / goalDist;
        moveY = toGoalY / goalDist;
        sprint = true;
        kickHeld = true;
        if (goalDist < 148) {
          kickJustReleased = true;
        }
      } else if (
        bestPass &&
        player.kickCooldown <= 0 &&
        (nearestOppDist < 58 || bestPass.score > 1.05)
      ) {
        const pmx = bestPass.mate.pos.x - player.pos.x;
        const pmy = bestPass.mate.pos.y - player.pos.y;
        const pmd = Math.hypot(pmx, pmy) || 1;
        moveX = pmx / pmd;
        moveY = pmy / pmd;
        passJustPressed = true;
      } else {
        const dodgeY = nearestOppDist < 65 ? (player.pos.y < targetGoalY ? -0.45 : 0.45) : 0;
        const rawX = toGoalX / goalDist;
        const rawY = toGoalY / goalDist + dodgeY;
        const norm = Math.hypot(rawX, rawY) || 1;
        moveX = rawX / norm;
        moveY = rawY / norm;
        sprint = goalDist > 95;
      }
    } else if (opponentHasBall) {
      if (isPresser) {
        const leadX = this.ball.pos.x + this.ball.vel.x * 0.08 - player.pos.x;
        const leadY = this.ball.pos.y + this.ball.vel.y * 0.08 - player.pos.y;
        const bDist = Math.max(1, Math.hypot(leadX, leadY));
        moveX = leadX / bDist;
        moveY = leadY / bDist;
        sprint = true;

        if (distToBall <= player.radius + this.ball.radius + 20 && player.kickCooldown <= 0.14) {
          kickHeld = true;
          kickJustReleased = true;
        }
      } else {
        const lineFactor = player.role === 'def' ? 0.62 : 0.42;
        const markX = Math.max(
          PITCH_CONFIG.marginX + 55,
          Math.min(
            PITCH_CONFIG.width - PITCH_CONFIG.marginX - 55,
            this.ball.pos.x * lineFactor + ownGoalX * (1 - lineFactor),
          ),
        );
        const spreadY =
          player.homePos.y < targetGoalY
            ? Math.max(PITCH_CONFIG.marginY + 36, this.ball.pos.y - 78)
            : Math.min(PITCH_CONFIG.height - PITCH_CONFIG.marginY - 36, this.ball.pos.y + 78);
        const dx = markX - player.pos.x;
        const dy = spreadY - player.pos.y;
        const d = Math.hypot(dx, dy);
        if (d > 12) {
          moveX = dx / d;
          moveY = dy / d;
          sprint = d > 95;
        }
        if (distToBall <= player.radius + this.ball.radius + 16 && player.kickCooldown <= 0.14) {
          kickHeld = true;
          kickJustReleased = true;
        }
      }
    } else if (!carrier) {
      if (isPresser && distToBall > 6) {
        const predX = this.ball.pos.x + this.ball.vel.x * 0.12 - player.pos.x;
        const predY = this.ball.pos.y + this.ball.vel.y * 0.12 - player.pos.y;
        const d = Math.hypot(predX, predY) || 1;
        moveX = predX / d;
        moveY = predY / d;
        sprint = true;
      } else {
        const openX = Math.max(
          PITCH_CONFIG.marginX + 60,
          Math.min(
            PITCH_CONFIG.width - PITCH_CONFIG.marginX - 60,
            this.ball.pos.x + attackDirX * 95,
          ),
        );
        const openY =
          player.homePos.y < targetGoalY ? PITCH_CONFIG.height * 0.28 : PITCH_CONFIG.height * 0.72;
        const dx = openX - player.pos.x;
        const dy = openY - player.pos.y;
        const d = Math.hypot(dx, dy);
        if (d > 14) {
          moveX = dx / d;
          moveY = dy / d;
          sprint = d > 95;
        }
      }
    } else if (isRunner) {
      const runX = Math.max(
        PITCH_CONFIG.marginX + 70,
        Math.min(PITCH_CONFIG.width - PITCH_CONFIG.marginX - 55, carrier.pos.x + attackDirX * 165),
      );
      const runY =
        carrier.pos.y < targetGoalY ? PITCH_CONFIG.height * 0.62 : PITCH_CONFIG.height * 0.38;
      const dx = runX - player.pos.x;
      const dy = runY - player.pos.y;
      const d = Math.hypot(dx, dy);
      if (d > 12) {
        moveX = dx / d;
        moveY = dy / d;
        sprint = true;
      }
    } else if (isShortSupport) {
      const supX = Math.max(
        PITCH_CONFIG.marginX + 65,
        Math.min(PITCH_CONFIG.width - PITCH_CONFIG.marginX - 65, carrier.pos.x + attackDirX * 70),
      );
      const supY =
        carrier.pos.y < targetGoalY
          ? Math.min(PITCH_CONFIG.height - PITCH_CONFIG.marginY - 40, carrier.pos.y + 95)
          : Math.max(PITCH_CONFIG.marginY + 40, carrier.pos.y - 95);
      const dx = supX - player.pos.x;
      const dy = supY - player.pos.y;
      const d = Math.hypot(dx, dy);
      if (d > 12) {
        moveX = dx / d;
        moveY = dy / d;
        sprint = d > 80;
      }
    } else {
      const widthX = Math.max(
        PITCH_CONFIG.marginX + 60,
        Math.min(PITCH_CONFIG.width - PITCH_CONFIG.marginX - 65, carrier.pos.x + attackDirX * 95),
      );
      const widthY =
        player.homePos.y < targetGoalY ? PITCH_CONFIG.height * 0.22 : PITCH_CONFIG.height * 0.78;
      const dx = widthX - player.pos.x;
      const dy = widthY - player.pos.y;
      const d = Math.hypot(dx, dy);
      if (d > 14) {
        moveX = dx / d;
        moveY = dy / d;
        sprint = d > 95;
      }
    }

    return { moveX, moveY, sprint, kickHeld, kickJustReleased, passJustPressed };
  }

  private executeHumanDirectShot(
    player: PlayerState,
    moveX: number,
    moveY: number,
    shotPower: number,
  ): boolean {
    const currentDist = Math.hypot(this.ball.pos.x - player.pos.x, this.ball.pos.y - player.pos.y);
    const canShoot =
      this.ball.possessedByPlayerId === player.id ||
      currentDist <= player.radius + this.ball.radius + 16;

    if (!canShoot) return false;

    const isRedTeam = player.team === 'team2';
    const attackingRight = player.team === 'team1';
    const goalTargetX = attackingRight
      ? PITCH_CONFIG.width - PITCH_CONFIG.marginX
      : PITCH_CONFIG.marginX;

    const offsetRatio = Math.max(
      -0.65,
      Math.min(0.65, (player.pos.y - PITCH_CONFIG.height * 0.5) / (PITCH_CONFIG.goalWidth * 0.65)),
    );
    const goalTargetY = PITCH_CONFIG.height * 0.5 - offsetRatio * (PITCH_CONFIG.goalWidth * 0.28);

    const toGoalX = goalTargetX - this.ball.pos.x;
    const toGoalY = goalTargetY - this.ball.pos.y;
    const goalDist = Math.max(1, Math.hypot(toGoalX, toGoalY));
    const normGoalX = toGoalX / goalDist;
    const normGoalY = toGoalY / goalDist;

    const inputMag = Math.hypot(moveX, moveY);
    let dirX: number;
    let dirY: number;

    if (inputMag > 0.15) {
      const normInputX = moveX / inputMag;
      const normInputY = moveY / inputMag;

      const aimDot = normInputX * normGoalX + normInputY * normGoalY;
      const baseAssist = isRedTeam ? 0.52 : 0.25;
      const assist = aimDot > 0.2 ? baseAssist : isRedTeam ? 0.22 : 0;

      const mixX = normInputX * (1 - assist) + normGoalX * assist;
      const mixY = normInputY * (1 - assist) + normGoalY * assist;
      const mixLen = Math.max(0.001, Math.hypot(mixX, mixY));

      dirX = mixX / mixLen;
      dirY = mixY / mixLen;
    } else {
      dirX = normGoalX;
      dirY = normGoalY;
    }

    if (isRedTeam && goalDist > 260) {
      dirY *= 0.82;
      const reLen = Math.max(0.001, Math.hypot(dirX, dirY));
      dirX /= reLen;
      dirY /= reLen;
    }

    const minShotSpeed = isRedTeam ? 410 : 380;
    const maxShotSpeed = isRedTeam ? 740 : 760;
    const shotSpeed = minShotSpeed + (maxShotSpeed - minShotSpeed) * Math.min(1, shotPower);

    this.ball.possessedByPlayerId = null;
    this.ball.pos.x = player.pos.x + dirX * (player.radius + this.ball.radius + 4);
    this.ball.pos.y = player.pos.y + dirY * (player.radius + this.ball.radius + 4);
    this.ball.vel.x = dirX * shotSpeed;
    this.ball.vel.y = dirY * shotSpeed;
    this.ball.spin = Math.max(-1, Math.min(1, dirY * 0.72 * shotPower));

    player.kickCooldown = 0.22;
    player.charge = 0;
    this.playSound('kick');
    return true;
  }

  private step(dt: number): void {
    this.elapsedTime += dt;

    if (this.finished && this.victory) {
      return;
    }

    if (this.stepCelebrationPhase(dt)) {
      return;
    }

    if (!this.running || this.paused || this.finished) {
      return;
    }

    if (this.stepMatchClock(dt)) {
      return;
    }

    const humanTeam = this.getHumanTeam();
    const humanSquad = this.getHumanSquad();

    if (this.p1Input.switchPlayer) {
      this.cycleControlledPlayer(humanTeam);
    }
    if (this.mode === 'pvp' && this.p2Input.switchPlayer) {
      this.cycleControlledPlayer('team2');
    }

    const p1ControlledId = humanSquad[this.activeP1Index]?.id ?? null;
    const p2ControlledId =
      this.mode === 'pvp' ? (this.team2[this.activeP2Index]?.id ?? null) : null;

    this.updateSupportCallTimers(dt, humanTeam, humanSquad, p1ControlledId, p2ControlledId);

    const allPlayers = [...this.team1, ...this.team2];
    const carrier = this.ball.possessedByPlayerId
      ? (allPlayers.find((p) => p.id === this.ball.possessedByPlayerId) ?? null)
      : null;

    const rolesByTeam: Record<TeamId, TeamRoleAssignments> = {
      team1: this.computeTeamRoleAssignments('team1', carrier, p1ControlledId, p2ControlledId),
      team2: this.computeTeamRoleAssignments('team2', carrier, p1ControlledId, p2ControlledId),
    };

    for (const player of allPlayers) {
      const isP1 = player.id === p1ControlledId;
      const isP2 = player.id === p2ControlledId;
      const isHuman = isP1 || isP2;
      const isHumanSidePlayer = this.isHumanTeamPlayer(player.team);
      const humanInput = isP1 ? this.p1Input : isP2 ? this.p2Input : undefined;
      const teammates = player.team === 'team1' ? this.team1 : this.team2;
      const opponents = player.team === 'team1' ? this.team2 : this.team1;

      const cmd = computeRoleInput({
        player,
        ball: this.ball,
        teammates,
        opponents,
        difficulty: this.difficulty,
        isHumanControlled: isHuman,
        ...(humanInput ? { humanInput } : {}),
      });

      const supportActive =
        !isHuman &&
        player.role !== 'gk' &&
        ((player.team === humanTeam && this.p1SupportCallTimer > 0) ||
          (this.mode === 'pvp' && player.team === 'team2' && this.p2SupportCallTimer > 0));

      const resolvedAction =
        !isHuman && player.role !== 'gk'
          ? this.computeAiOutfieldAdjustment(
              player,
              teammates,
              opponents,
              carrier,
              rolesByTeam[player.team],
              supportActive,
              cmd,
            )
          : cmd;

      const { moveX, moveY, sprint, kickHeld, kickJustReleased, passJustPressed } = resolvedAction;

      const speedOverride = isHumanSidePlayer
        ? HUMAN_PLAYER_MAX_SPEED
        : DIFFICULTY_CONFIG[this.difficulty].cpuMaxSpeed;

      stepPlayerPhysics(player, dt, moveX, moveY, sprint, speedOverride);

      if (kickHeld) {
        player.charge = Math.min(1, player.charge + dt * 1.45);
      }

      if (passJustPressed) {
        const currentDist = Math.hypot(
          this.ball.pos.x - player.pos.x,
          this.ball.pos.y - player.pos.y,
        );
        if (
          this.ball.possessedByPlayerId === player.id ||
          currentDist <= player.radius + this.ball.radius + 14
        ) {
          const receiver = executeDirectedPass(player, teammates, this.ball, moveX, moveY);
          this.playSound('pass');
          if (receiver) {
            if (player.team === humanTeam) {
              const idx = humanSquad.findIndex((m) => m.id === receiver.id);
              if (idx >= 0) this.activeP1Index = idx;
            } else if (this.mode === 'pvp' && player.team === 'team2') {
              const idx = this.team2.findIndex((m) => m.id === receiver.id);
              if (idx >= 0) this.activeP2Index = idx;
            }
          }
        }
      }

      const releasedShot = kickJustReleased;
      const shotPower = releasedShot ? Math.max(0.58, player.charge) : player.charge;
      const didDirectShot =
        releasedShot && isHuman
          ? this.executeHumanDirectShot(player, moveX, moveY, shotPower)
          : false;

      if (!didDirectShot) {
        const touched = resolvePlayerBallCollision(player, this.ball, shotPower, releasedShot);

        if (touched) {
          if (isHumanSidePlayer) {
            this.assignControlToPlayer(player.id);
          }
          if (releasedShot || shotPower > 0.34) {
            this.playSound('kick');
          }
        }
      }

      if (releasedShot) {
        player.charge = 0;
      }
    }

    resolvePlayerSeparations(allPlayers);

    if (this.ball.possessedByPlayerId) {
      const activeCarrier = allPlayers.find((p) => p.id === this.ball.possessedByPlayerId);
      if (activeCarrier) {
        if (this.isHumanTeamPlayer(activeCarrier.team)) {
          this.assignControlToPlayer(activeCarrier.id);
        }
        updateBallPossessionDribble(activeCarrier, this.ball, dt);
      } else {
        this.ball.possessedByPlayerId = null;
      }
    }

    stepBallPhysics(this.ball, dt);
    this.stepReferee(dt);

    this.clearInputEdgeFlags();

    const goalCheck = checkGoalScored(this.ball);
    if (goalCheck.scoredBy) {
      this.handleGoalScored(goalCheck.scoredBy);
    }
  }

  private cycleControlledPlayer(team: TeamId): void {
    const squad = team === 'team1' ? this.team1 : this.team2;
    const outfieldIndices = squad
      .map((p, idx) => ({ p, idx }))
      .filter(({ p }) => p.role !== 'gk')
      .map(({ idx }) => idx);

    if (outfieldIndices.length === 0) return;

    const isP2Target = this.mode === 'pvp' && team === 'team2';
    const currentIdx = isP2Target ? this.activeP2Index : this.activeP1Index;
    const posInList = outfieldIndices.indexOf(currentIdx);
    const nextIdx =
      outfieldIndices[(posInList + 1) % outfieldIndices.length] ?? outfieldIndices[0]!;

    if (isP2Target) {
      this.activeP2Index = nextIdx;
    } else {
      this.activeP1Index = nextIdx;
    }
  }

  private stepReferee(dt: number): void {
    const minX = PITCH_CONFIG.marginX + 60;
    const maxX = PITCH_CONFIG.width - PITCH_CONFIG.marginX - 60;
    const desiredX = Math.max(minX, Math.min(maxX, this.ball.pos.x - 45));
    const desiredY =
      this.ball.pos.y < PITCH_CONFIG.height * 0.5
        ? PITCH_CONFIG.height - PITCH_CONFIG.marginY - 34
        : PITCH_CONFIG.marginY + 34;

    const dx = desiredX - this.referee.pos.x;
    const dy = desiredY - this.referee.pos.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 4) {
      const step = Math.min(dist, this.referee.speed * dt);
      this.referee.pos.x += (dx / dist) * step;
      this.referee.pos.y += (dy / dist) * step;
    }
  }

  private handleGoalScored(scoringTeam: TeamId): void {
    const isHumanScored = this.isHumanTeamPlayer(scoringTeam);

    if (this.isAiOpponentMode()) {
      if (isHumanScored) {
        this.player1Score += 1;
      } else {
        this.player2Score += 1;
      }
    } else if (scoringTeam === 'team1') {
      this.player1Score += 1;
    } else {
      this.player2Score += 1;
    }

    const diff = this.player1Score - this.player2Score;
    if (diff > this.bestGoalDiff) {
      this.bestGoalDiff = diff;
      this.saveBestGoalDiff(diff);
    }

    this.nextKickoffTeam = scoringTeam === 'team1' ? 'team2' : 'team1';
    this.ball.possessedByPlayerId = null;
    this.celebration = createGoalCelebration(scoringTeam);
    this.playSound('goal');
    this.emitHud();
  }

  private finishMatch(): void {
    this.finished = true;
    this.running = false;
    this.paused = false;

    if (this.tournament) {
      const team1ActualScore = this.isAiOpponentMode() ? this.player2Score : this.player1Score;
      const team2ActualScore = this.isAiOpponentMode() ? this.player1Score : this.player2Score;

      const outcome = resolveTournamentMatchResult(
        this.tournament,
        team1ActualScore,
        team2ActualScore,
      );
      this.tournament = outcome.nextState;
      this.humanEliminatedInTournament = outcome.humanEliminated;
      this.victory = outcome.tournamentWon;
      this.playSound(this.victory ? 'victory' : 'fulltime');
      this.emitHud();
      this.renderFrame();

      if (this.victory) {
        this.startLoop();
      } else {
        this.stopLoop();
      }
      return;
    }

    this.victory = this.player1Score > this.player2Score;
    this.playSound(this.victory ? 'victory' : 'fulltime');
    this.emitHud();
    this.renderFrame();

    if (this.victory) {
      this.startLoop();
    } else {
      this.stopLoop();
    }
  }

  private buildTournamentHudSnapshot(): TournamentHudSnapshot | null {
    if (!this.tournament) return null;

    const currentMatch = this.getCurrentTournamentMatch();

    const stageLabel =
      this.tournament.stage === 'champion'
        ? 'TOURNAMENT CHAMPION'
        : (currentMatch?.label ?? 'TOURNAMENT');

    const canAdvanceNextMatch = Boolean(
      this.finished && this.tournament.active && !this.humanEliminatedInTournament && !this.victory,
    );

    return {
      active: this.tournament.active,
      stageLabel,
      goldenGoal: this.goldenGoal,
      canAdvanceNextMatch,
      eliminated: this.humanEliminatedInTournament,
      championName: this.tournament.champion?.name ?? null,
      opponentName: this.getActiveOpponentName(),
      opponentKit: this.getActiveOpponentKit(),
      matches: this.tournament.matches.map((m) => ({
        id: m.id,
        label: m.label,
        homeName: m.home.name,
        awayName: m.away.name,
        homeScore: m.homeScore,
        awayScore: m.awayScore,
      })),
    };
  }

  private computePhase(): SoccerPhase {
    if (!this.running && !this.finished) return 'menu';
    if (this.finished) return 'full_time';
    if (this.paused) return 'paused';
    if (this.celebration.active) return 'goal';
    return 'playing';
  }

  private renderFrame(): void {
    if (!this.canvas || this.canvas.width <= 0 || this.canvas.height <= 0) return;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;

    const controlledIds = new Set<string>();
    const carrierId = this.ball.possessedByPlayerId;

    if (carrierId) {
      controlledIds.add(carrierId);
    } else {
      const humanSquad = this.getHumanSquad();
      const p1 = humanSquad[this.activeP1Index];
      if (p1) controlledIds.add(p1.id);

      if (this.mode === 'pvp') {
        const p2 = this.team2[this.activeP2Index];
        if (p2) controlledIds.add(p2.id);
      }
    }

    renderSoccerScene({
      ctx,
      ball: this.ball,
      players: [...this.team1, ...this.team2],
      referee: this.referee,
      controlledPlayerIds: controlledIds,
      celebration: this.celebration,
      elapsedTime: this.elapsedTime,
      mode: this.mode,
      opponentKit: this.getActiveOpponentKit(),
      victory: {
        finished: this.finished,
        victory: this.victory,
        player1Score: this.player1Score,
        player2Score: this.player2Score,
      },
    });
  }

  private emitHud(): void {
    this.onHudChange({
      phase: this.computePhase(),
      running: this.running,
      paused: this.paused,
      finished: this.finished,
      victory: this.victory,
      mode: this.mode,
      humanTeam: this.getHumanTeam(),
      player1Score: this.player1Score,
      player2Score: this.player2Score,
      bestGoalDiff: this.bestGoalDiff,
      timeLeft: this.timeLeft,
      matchDurationSeconds: this.matchDurationSeconds,
      difficulty: this.difficulty,
      isMuted: this.audio.isMuted(),
      mobileSupported: SOCCER_RUNTIME_CONFIG.mobileSupported,
      goldenGoal: this.goldenGoal,
      opponentName: this.getActiveOpponentName(),
      opponentKit: this.getActiveOpponentKit(),
      tournament: this.buildTournamentHudSnapshot(),
    });
  }

  private loadBestGoalDiff(): number {
    if (typeof window === 'undefined') return 0;
    try {
      const raw = window.localStorage.getItem(BEST_GOAL_DIFF_STORAGE_KEY);
      const parsed = raw ? Number.parseInt(raw, 10) : 0;
      return Number.isFinite(parsed) ? parsed : 0;
    } catch {
      return 0;
    }
  }

  private saveBestGoalDiff(value: number): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(BEST_GOAL_DIFF_STORAGE_KEY, String(value));
    } catch {}
  }
}
