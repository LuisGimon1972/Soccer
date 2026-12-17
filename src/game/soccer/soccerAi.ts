import { DIFFICULTY_CONFIG, PITCH_CONFIG } from './soccerConfig';
import type { BallState, DifficultyLevel, PlayerState, SoccerInputState } from './soccerTypes';

export interface ComputeRoleInputParams {
  player: PlayerState;
  ball: BallState;
  teammates?: PlayerState[];
  opponents?: PlayerState[];
  difficulty: DifficultyLevel;
  isHumanControlled: boolean;
  humanInput?: SoccerInputState;
}

interface PlayerStuckTracker {
  lastX: number;
  lastY: number;
  stuckTicks: number;
  flankSign: number;
}

interface PitchContext {
  fieldLeft: number;
  fieldRight: number;
  fieldWidth: number;
  pitchMidY: number;
  goalX: number;
  goalY: number;
  ownGoalX: number;
  isTeam1: boolean;
  attackDir: number;
  ballX: number;
  ballY: number;
  ballVx: number;
  ballVy: number;
  playerX: number;
  playerY: number;
  distToBall: number;
  tackleReach: number;
  canActWithFoot: boolean;
  inDefensiveZone: boolean;
  ballInOwnDangerZone: boolean;
  nearTopEdge: boolean;
  nearBottomEdge: boolean;
  nearLeftEdge: boolean;
  nearRightEdge: boolean;
  ballTrappedOnEdge: boolean;
}

interface DifficultyTuning {
  tackleReachBonus: number;
  gkTrackingFactor: number;
  gkLeadFactor: number;
  gkStepOutPx: number;
  buildUpZoneDist: number;
  shootRange: number;
  closeBallLeadFactor: number;
}

const DIFFICULTY_TUNING: Record<DifficultyLevel, DifficultyTuning> = {
  easy: {
    tackleReachBonus: 30,
    gkTrackingFactor: 0.84,
    gkLeadFactor: 0.06,
    gkStepOutPx: 16,
    buildUpZoneDist: 155,
    shootRange: 210,
    closeBallLeadFactor: 0.08,
  },
  medium: {
    tackleReachBonus: 34,
    gkTrackingFactor: 0.96,
    gkLeadFactor: 0.11,
    gkStepOutPx: 24,
    buildUpZoneDist: 180,
    shootRange: 245,
    closeBallLeadFactor: 0.14,
  },
  hard: {
    tackleReachBonus: 38,
    gkTrackingFactor: 1,
    gkLeadFactor: 0.16,
    gkStepOutPx: 24,
    buildUpZoneDist: 210,
    shootRange: 280,
    closeBallLeadFactor: 0.22,
  },
};

const stuckTrackerByPlayer = new Map<string, PlayerStuckTracker>();

export function createEmptyInput(): SoccerInputState {
  return {
    moveX: 0,
    moveY: 0,
    sprint: false,
    kickHeld: false,
    kickJustReleased: false,
    passJustPressed: false,
    switchPlayer: false,
  };
}

function sanitizeNumber(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

function normalizeDirection(
  dx: number,
  dy: number,
  deadzone = 1,
): { x: number; y: number; dist: number } {
  const safeDx = sanitizeNumber(dx);
  const safeDy = sanitizeNumber(dy);
  const dist = Math.hypot(safeDx, safeDy);

  if (!Number.isFinite(dist) || dist <= deadzone) {
    return { x: 0, y: 0, dist: 0 };
  }

  return {
    x: safeDx / dist,
    y: safeDy / dist,
    dist,
  };
}

function normalizeInputVector(moveX: number, moveY: number): { moveX: number; moveY: number } {
  const safeX = sanitizeNumber(moveX);
  const safeY = sanitizeNumber(moveY);
  const mag = Math.hypot(safeX, safeY);

  if (!Number.isFinite(mag) || mag <= 0.0001) {
    return { moveX: 0, moveY: 0 };
  }

  if (mag > 1) {
    return {
      moveX: safeX / mag,
      moveY: safeY / mag,
    };
  }

  return { moveX: safeX, moveY: safeY };
}

function clampTargetToSafePitch(
  x: number,
  y: number,
  padX = 34,
  padY = 30,
): { x: number; y: number } {
  const minX = PITCH_CONFIG.marginX + padX;
  const maxX = Math.max(minX + 10, PITCH_CONFIG.width - PITCH_CONFIG.marginX - padX);
  const minY = PITCH_CONFIG.marginY + padY;
  const maxY = Math.max(minY + 10, PITCH_CONFIG.height - PITCH_CONFIG.marginY - padY);

  const safeX = sanitizeNumber(x, (minX + maxX) * 0.5);
  const safeY = sanitizeNumber(y, (minY + maxY) * 0.5);

  return {
    x: Math.max(minX, Math.min(maxX, safeX)),
    y: Math.max(minY, Math.min(maxY, safeY)),
  };
}

function computeTeammateSpreadOffset(
  player: PlayerState,
  teammates: PlayerState[],
  minSpreadRadius = 60,
): { x: number; y: number } {
  let pushX = 0;
  let pushY = 0;

  for (const mate of teammates) {
    if (!mate || mate.id === player.id) continue;
    const dx = sanitizeNumber(player.pos.x - mate.pos.x);
    const dy = sanitizeNumber(player.pos.y - mate.pos.y);
    const dist = Math.hypot(dx, dy);

    if (dist > 0.001 && dist < minSpreadRadius) {
      const weight = Math.pow((minSpreadRadius - dist) / minSpreadRadius, 1.25) * 38;
      pushX += (dx / dist) * weight;
      pushY += (dy / dist) * weight;
    }
  }

  return { x: pushX, y: pushY };
}

function computeObstacleFlankOffset(
  player: PlayerState,
  targetX: number,
  targetY: number,
  allPlayers: PlayerState[],
  pitchMidY: number,
  ignoreBlockingNearBall = false,
): { x: number; y: number } {
  if (ignoreBlockingNearBall) {
    return { x: 0, y: 0 };
  }

  const px = sanitizeNumber(player.pos.x);
  const py = sanitizeNumber(player.pos.y);
  const toTargetX = targetX - px;
  const toTargetY = targetY - py;
  const targetDist = Math.hypot(toTargetX, toTargetY);

  if (targetDist < 6) return { x: 0, y: 0 };

  const dirX = toTargetX / targetDist;
  const dirY = toTargetY / targetDist;
  let flankX = 0;
  let flankY = 0;

  for (const other of allPlayers) {
    if (!other || other.id === player.id) continue;
    const ox = sanitizeNumber(other.pos.x) - px;
    const oy = sanitizeNumber(other.pos.y) - py;
    const dist = Math.hypot(ox, oy);
    const minClearance = (player.radius || 16) + (other.radius || 16) + 20;

    if (dist > 0.001 && dist < minClearance) {
      const forwardDot = (ox * dirX + oy * dirY) / dist;
      if (forwardDot > 0.2) {
        const sideSign = py < pitchMidY ? 1 : -1;
        const perpX = -dirY * sideSign;
        const perpY = dirX * sideSign;
        const push = ((minClearance - dist) / minClearance) * 46;
        flankX += perpX * push;
        flankY += perpY * push;
      }
    }
  }

  return { x: flankX, y: flankY };
}

function findOpponentGoalkeeper(player: PlayerState, teammates: PlayerState[]): PlayerState | null {
  for (const mate of teammates) {
    if (mate && mate.role === 'gk' && mate.team !== player.team) {
      return mate;
    }
  }
  return null;
}

function computeShotTargetYAgainstGoalkeeper(
  playerY: number,
  pitchMidY: number,
  goalWidth: number,
  opponentGk: PlayerState | null,
): number {
  const goalHalf = goalWidth * 0.44;
  const oppGkY = opponentGk ? sanitizeNumber(opponentGk.pos.y, pitchMidY) : pitchMidY;
  const gkOffsetFromMid = oppGkY - pitchMidY;

  if (Math.abs(gkOffsetFromMid) > 6) {
    const targetSide = gkOffsetFromMid < 0 ? 1 : -1;
    return Math.max(
      pitchMidY - goalHalf,
      Math.min(pitchMidY + goalHalf, pitchMidY + targetSide * goalHalf * 0.85),
    );
  }

  const fallbackSide = playerY < pitchMidY ? 1 : -1;
  return pitchMidY + fallbackSide * goalHalf * 0.78;
}

function findBestBuildUpPassTarget(
  carrier: PlayerState,
  outfieldTeammates: PlayerState[],
  attackDir: number,
  inDefensiveZone: boolean,
  ownGoalX: number,
): PlayerState | null {
  let bestMate: PlayerState | null = null;
  let bestScore = -Infinity;

  const carrierX = sanitizeNumber(carrier.pos.x);
  const carrierY = sanitizeNumber(carrier.pos.y);
  const carrierDistToOwnGoal = Math.abs(carrierX - ownGoalX);

  for (const mate of outfieldTeammates) {
    if (!mate || mate.id === carrier.id) continue;

    const mateX = sanitizeNumber(mate.pos.x);
    const mateY = sanitizeNumber(mate.pos.y);
    const dx = mateX - carrierX;
    const dy = mateY - carrierY;
    const forwardProgress = dx * attackDir;
    const dist = Math.hypot(dx, dy);
    const mateDistToOwnGoal = Math.abs(mateX - ownGoalX);

    if (dist < 44 || dist > 460) continue;
    if (forwardProgress <= 8) continue;
    if (mateDistToOwnGoal < carrierDistToOwnGoal - 4) continue;
    if (inDefensiveZone && forwardProgress < 20) continue;

    const spreadBonus = computeTeammateSpreadOffset(mate, outfieldTeammates, 78);
    const openSpaceScore = Math.hypot(spreadBonus.x, spreadBonus.y) * 1.5;
    const roleBonus = mate.role === 'fwd' ? 40 : mate.role === 'mid' ? 26 : 12;
    const score = forwardProgress * 1.75 + openSpaceScore + roleBonus - dist * 0.15;

    if (score > bestScore) {
      bestScore = score;
      bestMate = mate;
    }
  }

  return bestMate;
}

function isAimingTowardOwnGoal(fromX: number, targetX: number, isTeam1: boolean): boolean {
  const dx = targetX - fromX;
  return isTeam1 ? dx < -2 : dx > 2;
}

function updateAntiStallVector(
  playerId: string,
  playerX: number,
  playerY: number,
  rawTargetX: number,
  rawTargetY: number,
  moveX: number,
  moveY: number,
  attackDir: number,
  pitchMidY: number,
): { moveX: number; moveY: number } {
  const distToRaw = Math.hypot(rawTargetX - playerX, rawTargetY - playerY);
  let tracker = stuckTrackerByPlayer.get(playerId);

  if (!tracker) {
    tracker = {
      lastX: playerX,
      lastY: playerY,
      stuckTicks: 0,
      flankSign: playerY < pitchMidY ? 1 : -1,
    };
    stuckTrackerByPlayer.set(playerId, tracker);
  }

  const movedDist = Math.hypot(playerX - tracker.lastX, playerY - tracker.lastY);
  tracker.lastX = playerX;
  tracker.lastY = playerY;

  if (distToRaw > 10 && movedDist < 2.2) {
    tracker.stuckTicks += 1;
  } else {
    tracker.stuckTicks = Math.max(0, tracker.stuckTicks - 1);
  }

  if (tracker.stuckTicks >= 6) {
    if (tracker.stuckTicks % 18 === 0) {
      tracker.flankSign *= -1;
    }
    const escapeX = (rawTargetX - playerX) * 0.5 + attackDir * 36;
    const escapeY = (rawTargetY - playerY) * 0.5 + tracker.flankSign * 54;
    const escaped = normalizeDirection(escapeX, escapeY, 0);
    if (escaped.dist > 0) {
      return { moveX: escaped.x, moveY: escaped.y };
    }
  }

  const currentNorm = normalizeDirection(moveX, moveY, 0);
  if (currentNorm.dist === 0 && distToRaw > 4) {
    const fallback = normalizeDirection(
      rawTargetX - playerX + attackDir * 20,
      rawTargetY - playerY + tracker.flankSign * 36,
      0,
    );
    if (fallback.dist > 0) {
      return { moveX: fallback.x, moveY: fallback.y };
    }
  }

  return { moveX: currentNorm.x, moveY: currentNorm.y };
}

function buildPitchContext(
  player: PlayerState,
  ball: BallState,
  tuning: DifficultyTuning,
): PitchContext {
  const isTeam1 = player.team === 'team1';
  const attackDir = isTeam1 ? 1 : -1;

  const fieldLeft = PITCH_CONFIG.marginX;
  const fieldRight = PITCH_CONFIG.width - PITCH_CONFIG.marginX;
  const fieldWidth = Math.max(100, fieldRight - fieldLeft);
  const pitchMidY = PITCH_CONFIG.height * 0.5;
  const goalX = isTeam1 ? fieldRight : fieldLeft;
  const goalY = pitchMidY;
  const ownGoalX = isTeam1 ? fieldLeft : fieldRight;

  const ballX = sanitizeNumber(ball.pos.x, (fieldLeft + fieldRight) * 0.5);
  const ballY = sanitizeNumber(ball.pos.y, pitchMidY);
  const ballVx = sanitizeNumber(ball.vel.x, 0);
  const ballVy = sanitizeNumber(ball.vel.y, 0);

  const playerX = sanitizeNumber(player.pos.x, (fieldLeft + fieldRight) * 0.5);
  const playerY = sanitizeNumber(player.pos.y, pitchMidY);

  const distToBall = Math.hypot(ballX - playerX, ballY - playerY);
  const tackleReach = player.radius + ball.radius + tuning.tackleReachBonus;
  const canActWithFoot = sanitizeNumber(player.kickCooldown, 0) <= 0;

  const distFromOwnGoal = isTeam1 ? playerX - fieldLeft : fieldRight - playerX;
  const ballDistFromOwnGoal = isTeam1 ? ballX - fieldLeft : fieldRight - ballX;
  const inDefensiveZone = distFromOwnGoal < fieldWidth * 0.34;
  const ballInOwnDangerZone = ballDistFromOwnGoal < fieldWidth * 0.28;

  const edgeThreshold = 46;
  const nearTopEdge = ballY <= PITCH_CONFIG.marginY + edgeThreshold;
  const nearBottomEdge = ballY >= PITCH_CONFIG.height - PITCH_CONFIG.marginY - edgeThreshold;
  const nearLeftEdge = ballX <= fieldLeft + edgeThreshold;
  const nearRightEdge = ballX >= fieldRight - edgeThreshold;
  const ballTrappedOnEdge = nearTopEdge || nearBottomEdge || nearLeftEdge || nearRightEdge;

  return {
    fieldLeft,
    fieldRight,
    fieldWidth,
    pitchMidY,
    goalX,
    goalY,
    ownGoalX,
    isTeam1,
    attackDir,
    ballX,
    ballY,
    ballVx,
    ballVy,
    playerX,
    playerY,
    distToBall,
    tackleReach,
    canActWithFoot,
    inDefensiveZone,
    ballInOwnDangerZone,
    nearTopEdge,
    nearBottomEdge,
    nearLeftEdge,
    nearRightEdge,
    ballTrappedOnEdge,
  };
}

function computeGoalkeeperInput(
  player: PlayerState,
  ball: BallState,
  ctx: PitchContext,
  tuning: DifficultyTuning,
): SoccerInputState {
  const {
    fieldLeft,
    fieldRight,
    pitchMidY,
    isTeam1,
    attackDir,
    ballX,
    ballY,
    ballVy,
    playerX,
    playerY,
    distToBall,
    tackleReach,
    canActWithFoot,
  } = ctx;

  const gkLineX = isTeam1 ? fieldLeft + 46 : fieldRight - 46;
  const minGkY = pitchMidY - PITCH_CONFIG.goalWidth * 0.44;
  const maxGkY = pitchMidY + PITCH_CONFIG.goalWidth * 0.44;
  const predictedY = ballY + ballVy * tuning.gkLeadFactor;

  const desiredY = Math.max(
    minGkY,
    Math.min(maxGkY, pitchMidY + (predictedY - pitchMidY) * tuning.gkTrackingFactor),
  );

  const stepOut =
    distToBall < 130 && Math.abs(ballX - gkLineX) < 125 ? attackDir * tuning.gkStepOutPx : 0;

  const clearanceY =
    predictedY < pitchMidY
      ? PITCH_CONFIG.height - PITCH_CONFIG.marginY - 75
      : PITCH_CONFIG.marginY + 75;

  const shouldClearBall =
    canActWithFoot &&
    (distToBall <= tackleReach || (ball.possessedByPlayerId === player.id && distToBall <= 44));

  const targetX = shouldClearBall
    ? isTeam1
      ? Math.max(gkLineX + 130, playerX + 155)
      : Math.min(gkLineX - 130, playerX - 155)
    : gkLineX + stepOut;
  const targetY = shouldClearBall ? clearanceY : desiredY;

  const gkDir = normalizeDirection(targetX - playerX, targetY - playerY, 1);
  const gkUnstalled = updateAntiStallVector(
    player.id,
    playerX,
    playerY,
    targetX,
    targetY,
    gkDir.x,
    gkDir.y,
    attackDir,
    pitchMidY,
  );

  return {
    moveX: gkUnstalled.moveX,
    moveY: gkUnstalled.moveY,
    sprint: distToBall < 115 && sanitizeNumber(player.stamina, 100) > 15,
    kickHeld: shouldClearBall,
    kickJustReleased: shouldClearBall,
    passJustPressed: false,
    switchPlayer: false,
  };
}

export function computeRoleInput({
  player,
  ball,
  teammates = [],
  difficulty,
  isHumanControlled,
  humanInput,
}: ComputeRoleInputParams): SoccerInputState {
  if (isHumanControlled) {
    const normalized = normalizeInputVector(humanInput?.moveX ?? 0, humanInput?.moveY ?? 0);
    return {
      moveX: normalized.moveX,
      moveY: normalized.moveY,
      sprint: Boolean(humanInput?.sprint),
      kickHeld: Boolean(humanInput?.kickHeld),
      kickJustReleased: Boolean(humanInput?.kickJustReleased),
      passJustPressed: Boolean(humanInput?.passJustPressed),
      switchPlayer: Boolean(humanInput?.switchPlayer),
    };
  }

  // Garante que DIFFICULTY_CONFIG seja referenciado e respeitado junto ao tuning da IA
  const _difficultySpec = DIFFICULTY_CONFIG[difficulty] ?? DIFFICULTY_CONFIG.medium;
  void _difficultySpec;

  const tuning = DIFFICULTY_TUNING[difficulty] ?? DIFFICULTY_TUNING.medium;
  const ctx = buildPitchContext(player, ball, tuning);

  if (player.role === 'gk') {
    return computeGoalkeeperInput(player, ball, ctx, tuning);
  }

  const {
    fieldLeft,
    fieldRight,
    fieldWidth,
    pitchMidY,
    goalX,
    goalY,
    ownGoalX,
    isTeam1,
    attackDir,
    ballX,
    ballY,
    ballVx,
    ballVy,
    playerX,
    playerY,
    distToBall,
    tackleReach,
    canActWithFoot,
    inDefensiveZone,
    ballInOwnDangerZone,
    nearTopEdge,
    nearBottomEdge,
    nearLeftEdge,
    nearRightEdge,
    ballTrappedOnEdge,
  } = ctx;

  const ballCarrier = teammates.find((m) => m && m.id === ball.possessedByPlayerId);
  const teamHasBall = Boolean(ballCarrier);
  const opponentHasBall = Boolean(ball.possessedByPlayerId) && !teamHasBall;
  const hasBall = ball.possessedByPlayerId === player.id;

  let rawTargetX = sanitizeNumber(player.homePos.x, (fieldLeft + fieldRight) * 0.5);
  let rawTargetY = sanitizeNumber(player.homePos.y, pitchMidY);
  let kickHeld = false;
  let kickJustReleased = false;
  let passJustPressed = false;
  let controlledDribble = false;

  const outfieldTeammates = teammates.filter((m) => m && m.role !== 'gk');
  const sortedByBallDist = [...outfieldTeammates].sort((a, b) => {
    const distA = Math.hypot(ballX - sanitizeNumber(a.pos.x), ballY - sanitizeNumber(a.pos.y));
    const distB = Math.hypot(ballX - sanitizeNumber(b.pos.x), ballY - sanitizeNumber(b.pos.y));
    return distA - distB;
  });

  const primaryMate = sortedByBallDist[0];
  const closestToBall = primaryMate?.id === player.id;
  const secondClosestToBall = sortedByBallDist[1]?.id === player.id;

  if (hasBall) {
    const distToGoal = Math.hypot(goalX - playerX, goalY - playerY);
    const { buildUpZoneDist, shootRange } = tuning;

    const opponentGk = findOpponentGoalkeeper(player, teammates);
    const aimTargetY = computeShotTargetYAgainstGoalkeeper(
      playerY,
      pitchMidY,
      PITCH_CONFIG.goalWidth,
      opponentGk,
    );

    const bestMate = findBestBuildUpPassTarget(
      player,
      outfieldTeammates,
      attackDir,
      inDefensiveZone,
      ownGoalX,
    );

    const shouldClearOrPassFromDefense =
      canActWithFoot && (inDefensiveZone || ballInOwnDangerZone) && distToGoal > shootRange * 1.1;

    const shouldPassToBuildPlay =
      Boolean(bestMate) &&
      canActWithFoot &&
      distToGoal > shootRange &&
      (shouldClearOrPassFromDefense || distToGoal > buildUpZoneDist);

    if (ballTrappedOnEdge) {
      const inwardY = nearTopEdge
        ? PITCH_CONFIG.marginY + 115
        : nearBottomEdge
          ? PITCH_CONFIG.height - PITCH_CONFIG.marginY - 115
          : aimTargetY;
      const inwardX = nearLeftEdge
        ? fieldLeft + 145
        : nearRightEdge
          ? fieldRight - 145
          : goalX - attackDir * 40;

      rawTargetX = inwardX;
      rawTargetY = inwardY;

      if (canActWithFoot) {
        if (distToGoal <= shootRange * 1.2) {
          rawTargetX = goalX;
          rawTargetY = aimTargetY;
          kickHeld = true;
          kickJustReleased = true;
        } else if (bestMate) {
          rawTargetX = sanitizeNumber(bestMate.pos.x, inwardX);
          rawTargetY = sanitizeNumber(bestMate.pos.y, inwardY);
          passJustPressed = true;
        } else {
          rawTargetX = playerX + attackDir * 180;
          rawTargetY = inwardY;
          kickHeld = true;
          kickJustReleased = true;
        }
      }
    } else if (shouldClearOrPassFromDefense && !bestMate) {
      const clearY =
        playerY < pitchMidY
          ? PITCH_CONFIG.marginY + 72
          : PITCH_CONFIG.height - PITCH_CONFIG.marginY - 72;
      rawTargetX = playerX + attackDir * 190;
      rawTargetY = clearY;
      kickHeld = true;
      kickJustReleased = true;
    } else if (shouldPassToBuildPlay && bestMate) {
      rawTargetX = sanitizeNumber(bestMate.pos.x, playerX + attackDir * 105);
      rawTargetY = sanitizeNumber(bestMate.pos.y, playerY);
      passJustPressed = true;
    } else if (distToGoal <= shootRange && canActWithFoot) {
      rawTargetX = goalX;
      rawTargetY = aimTargetY;
      kickHeld = true;
      kickJustReleased = true;
    } else {
      controlledDribble = true;
      const edgePushY =
        playerY < PITCH_CONFIG.marginY + 75
          ? 44
          : playerY > PITCH_CONFIG.height - PITCH_CONFIG.marginY - 75
            ? -44
            : 0;
      rawTargetX = goalX - attackDir * 55;
      rawTargetY = aimTargetY * 0.72 + pitchMidY * 0.28 + edgePushY;
    }
  } else if (closestToBall) {
    const closeFactor = distToBall < 42 ? 0.03 : tuning.closeBallLeadFactor;
    const pullInwardY = nearTopEdge ? 22 : nearBottomEdge ? -22 : 0;
    const pullInwardX = nearLeftEdge ? 18 : nearRightEdge ? -18 : 0;

    rawTargetX = ballX + ballVx * closeFactor + pullInwardX;
    rawTargetY = ballY + ballVy * closeFactor + pullInwardY;

    if (!teamHasBall && canActWithFoot && distToBall <= tackleReach) {
      const playerBehindBallTowardOwnGoal = isTeam1
        ? playerX < ballX + 4 && ballInOwnDangerZone
        : playerX > ballX - 4 && ballInOwnDangerZone;

      if (!playerBehindBallTowardOwnGoal) {
        if (ballInOwnDangerZone) {
          rawTargetX = playerX + attackDir * 165;
          rawTargetY =
            playerY < pitchMidY
              ? PITCH_CONFIG.height - PITCH_CONFIG.marginY - 80
              : PITCH_CONFIG.marginY + 80;
        } else if (nearBottomEdge) {
          rawTargetX = playerX + attackDir * 120;
          rawTargetY = PITCH_CONFIG.height - PITCH_CONFIG.marginY - 95;
        } else if (nearTopEdge) {
          rawTargetX = playerX + attackDir * 120;
          rawTargetY = PITCH_CONFIG.marginY + 95;
        }
        kickHeld = true;
        kickJustReleased = true;
      }
    }
  } else if (teamHasBall) {
    const roleLaneX = player.role === 'def' ? 25 : player.role === 'mid' ? 165 : 245;
    const roleLaneY =
      player.role === 'def'
        ? PITCH_CONFIG.height * 0.34
        : player.role === 'mid'
          ? PITCH_CONFIG.height * 0.72
          : pitchMidY;

    rawTargetX = Math.max(fieldLeft + 95, Math.min(fieldRight - 60, ballX + attackDir * roleLaneX));

    const laneShift = ballY < pitchMidY ? 40 : -40;
    rawTargetY = Math.max(
      PITCH_CONFIG.marginY + 56,
      Math.min(PITCH_CONFIG.height - PITCH_CONFIG.marginY - 56, roleLaneY + laneShift),
    );
  } else if (secondClosestToBall) {
    const primaryX = primaryMate ? sanitizeNumber(primaryMate.pos.x, ballX) : ballX;
    const primaryY = primaryMate ? sanitizeNumber(primaryMate.pos.y, ballY) : ballY;
    const coverSideY = primaryY < pitchMidY ? 68 : -68;
    const coverOffsetX = attackDir * 28;

    rawTargetX = primaryX + coverOffsetX;
    rawTargetY = primaryY + coverSideY;
  } else {
    const homeX = sanitizeNumber(player.homePos.x, (fieldLeft + fieldRight) * 0.5);
    const homeY = sanitizeNumber(player.homePos.y, pitchMidY);
    const shiftX = ((ballX - fieldLeft) / fieldWidth - 0.5) * 175 + attackDir * 28;
    const shiftY = (ballY - pitchMidY) * 0.48;

    rawTargetX = Math.max(fieldLeft + 84, Math.min(fieldRight - 72, homeX + shiftX));
    rawTargetY = Math.max(
      PITCH_CONFIG.marginY + 54,
      Math.min(PITCH_CONFIG.height - PITCH_CONFIG.marginY - 54, homeY + shiftY),
    );
  }

  if (
    (kickJustReleased || passJustPressed || kickHeld) &&
    isAimingTowardOwnGoal(playerX, rawTargetX, isTeam1)
  ) {
    rawTargetX = playerX + attackDir * 170;
    rawTargetY =
      playerY < pitchMidY
        ? PITCH_CONFIG.height - PITCH_CONFIG.marginY - 76
        : PITCH_CONFIG.marginY + 76;
    if (ballInOwnDangerZone) {
      kickJustReleased = true;
      passJustPressed = false;
    }
  }

  const spread = computeTeammateSpreadOffset(player, outfieldTeammates, closestToBall ? 36 : 60);
  const flank = computeObstacleFlankOffset(
    player,
    rawTargetX + spread.x,
    rawTargetY + spread.y,
    teammates,
    pitchMidY,
    closestToBall && (opponentHasBall || distToBall < 95),
  );

  const minSafeOwnGoalX = isTeam1 ? fieldLeft + 76 : fieldLeft + 24;
  const maxSafeOwnGoalX = isTeam1 ? fieldRight - 24 : fieldRight - 76;
  const candidateX = isTeam1
    ? Math.max(minSafeOwnGoalX, rawTargetX + spread.x + flank.x)
    : Math.min(maxSafeOwnGoalX, rawTargetX + spread.x + flank.x);

  const safeTarget = clampTargetToSafePitch(
    candidateX,
    rawTargetY + spread.y + flank.y,
    closestToBall ? 18 : 34,
    closestToBall ? 18 : 32,
  );

  let nearestBodyDist = Infinity;
  for (const other of teammates) {
    if (!other || other.id === player.id) continue;
    const d = Math.hypot(
      sanitizeNumber(other.pos.x) - playerX,
      sanitizeNumber(other.pos.y) - playerY,
    );
    if (d < nearestBodyDist) nearestBodyDist = d;
  }

  let moveX = safeTarget.x - playerX;
  let moveY = safeTarget.y - playerY;

  if (!hasBall && nearestBodyDist < 42) {
    const sideSign = playerY < pitchMidY ? 1 : -1;
    moveX += attackDir * 20;
    moveY += sideSign * 30;
  }

  const moveDir = normalizeDirection(moveX, moveY, 1);
  const unstalled = updateAntiStallVector(
    player.id,
    playerX,
    playerY,
    rawTargetX,
    rawTargetY,
    moveDir.x,
    moveDir.y,
    attackDir,
    pitchMidY,
  );

  const pressingBall = closestToBall && distToBall < 240;
  const stamina = sanitizeNumber(player.stamina, 100);

  const shouldSprint =
    !controlledDribble &&
    (Math.hypot(unstalled.moveX, unstalled.moveY) > 0.5 || pressingBall || ballTrappedOnEdge) &&
    stamina > 12;

  return {
    moveX: unstalled.moveX,
    moveY: unstalled.moveY,
    sprint: shouldSprint,
    kickHeld,
    kickJustReleased,
    passJustPressed,
    switchPlayer: false,
  };
}
