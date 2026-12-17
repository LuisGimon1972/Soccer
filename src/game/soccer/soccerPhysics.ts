import { PITCH_CONFIG } from './soccerConfig';
import type { BallState, GoalCelebrationState, PlayerState, TeamId } from './soccerTypes';

export interface GoalCheckResult {
  scoredBy: TeamId | null;
}

const PHYSICS_CONSTANTS = {
  maxDt: 0.05,
  maxBallSpeed: 460,
  wallBounce: 0.76,
  postBounce: 0.74,
  goalBackNetBounce: 0.25,
  postRadius: 4,
  playerSeparationGap: 1,
  playerSeparationIterations: 2,
  playerSeparationFactor: 0.22,
  exhaustedRecoveryThreshold: 22,
  sprintMinStamina: 2,
  sprintDrainPerSec: 18,
  movingStaminaRecoveryPerSec: 16,
  idleStaminaRecoveryPerSec: 24,
  fatiguedSpeedFactor: 0.9,
  movingAccelRate: 13,
  idleAccelRate: 10.5,
  dribbleFollowRate: 18,
  dribbleBallRetention: 0.96,
  ballTouchMargin: 7,
  stealCooldownThreshold: 0.14,
  stealCooldownDuration: 0.2,
  shotCooldownDuration: 0.22,
  shotMinPowerRatio: 0.55,
  shotHighPowerThreshold: 0.34,
  spinMaxSpeedDivisor: 170,
  spinCurveForce: 85,
  spinDecayPerSec: 0.25,
  passMinTargetDist: 16,
  passLeadSeconds: 0.22,
  passIdealDist: 210,
  passDistPenaltyDivisor: 380,
  passMinSpeed: 230,
  passMaxSpeed: 350,
  passSpeedFactor: 1.35,
  passCooldownDuration: 0.24,
  celebrationDuration: 2.2,
  celebrationShakeIntensity: 11,
  celebrationShakeDecayPerSec: 14,
  celebrationParticleCount: 48,
  celebrationGravity: 95,
  celebrationParticleDragPerSec: 0.35,
} as const;

interface GoalBounds {
  top: number;
  bottom: number;
  leftLineX: number;
  rightLineX: number;
}

function clampDt(dt: number): number {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  return Math.min(dt, PHYSICS_CONSTANTS.maxDt);
}

function safeNum(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
}

function getGoalBounds(): GoalBounds {
  const halfGoal = PITCH_CONFIG.goalWidth * 0.5;
  const centerY = PITCH_CONFIG.height * 0.5;

  return {
    top: centerY - halfGoal,
    bottom: centerY + halfGoal,
    leftLineX: PITCH_CONFIG.marginX,
    rightLineX: PITCH_CONFIG.width - PITCH_CONFIG.marginX,
  };
}

function updatePlayerStamina(
  player: PlayerState,
  dt: number,
  sprint: boolean,
  hasMovementInput: boolean,
): boolean {
  const isExhausted = player.stamina <= 0;
  const canSprint =
    sprint &&
    hasMovementInput &&
    !isExhausted &&
    player.stamina > PHYSICS_CONSTANTS.sprintMinStamina;

  if (canSprint) {
    player.stamina = Math.max(0, player.stamina - dt * PHYSICS_CONSTANTS.sprintDrainPerSec);
    return true;
  }

  const recoveryRate = hasMovementInput
    ? PHYSICS_CONSTANTS.movingStaminaRecoveryPerSec
    : PHYSICS_CONSTANTS.idleStaminaRecoveryPerSec;
  const nextStamina = Math.min(100, player.stamina + dt * recoveryRate);

  player.stamina =
    isExhausted && nextStamina < PHYSICS_CONSTANTS.exhaustedRecoveryThreshold
      ? Math.min(PHYSICS_CONSTANTS.exhaustedRecoveryThreshold, nextStamina)
      : nextStamina;

  return false;
}

function clampPlayerToPitch(player: PlayerState): void {
  const minX = PITCH_CONFIG.marginX + player.radius;
  const maxX = PITCH_CONFIG.width - PITCH_CONFIG.marginX - player.radius;
  const minY = PITCH_CONFIG.marginY + player.radius;
  const maxY = PITCH_CONFIG.height - PITCH_CONFIG.marginY - player.radius;

  if (player.pos.x < minX) {
    player.pos.x = minX;
    if (player.vel.x < 0) player.vel.x = 0;
  } else if (player.pos.x > maxX) {
    player.pos.x = maxX;
    if (player.vel.x > 0) player.vel.x = 0;
  }

  if (player.pos.y < minY) {
    player.pos.y = minY;
    if (player.vel.y < 0) player.vel.y = 0;
  } else if (player.pos.y > maxY) {
    player.pos.y = maxY;
    if (player.vel.y > 0) player.vel.y = 0;
  }
}

export function stepPlayerPhysics(
  player: PlayerState,
  dt: number,
  moveX: number,
  moveY: number,
  sprint: boolean,
  maxSpeedOverride?: number,
): void {
  const safeDt = clampDt(dt);
  if (safeDt <= 0) return;

  player.pos.x = safeNum(player.pos.x, PITCH_CONFIG.width * 0.5);
  player.pos.y = safeNum(player.pos.y, PITCH_CONFIG.height * 0.5);
  player.vel.x = safeNum(player.vel.x, 0);
  player.vel.y = safeNum(player.vel.y, 0);
  player.stamina = safeNum(player.stamina, 100);
  player.kickCooldown = Math.max(0, safeNum(player.kickCooldown, 0) - safeDt);

  const safeMoveX = safeNum(moveX, 0);
  const safeMoveY = safeNum(moveY, 0);
  const mag = Math.hypot(safeMoveX, safeMoveY);
  const hasMovementInput = mag > 0.05;
  const nx = mag > 0.0001 ? safeMoveX / mag : 0;
  const ny = mag > 0.0001 ? safeMoveY / mag : 0;

  const isSprinting = updatePlayerStamina(player, safeDt, sprint, hasMovementInput);

  const baseMax = maxSpeedOverride ?? safeNum(player.maxSpeed, 180);
  const fatigueFactor =
    player.stamina < PHYSICS_CONSTANTS.exhaustedRecoveryThreshold
      ? PHYSICS_CONSTANTS.fatiguedSpeedFactor
      : 1;
  const speedMultiplier = isSprinting ? PITCH_CONFIG.sprintMultiplier : fatigueFactor;
  const targetSpeed = baseMax * speedMultiplier * Math.min(1, mag);

  const targetVx = nx * targetSpeed;
  const targetVy = ny * targetSpeed;

  const accelRate = hasMovementInput
    ? PHYSICS_CONSTANTS.movingAccelRate
    : PHYSICS_CONSTANTS.idleAccelRate;
  const blend = Math.min(1, accelRate * safeDt);

  player.vel.x += (targetVx - player.vel.x) * blend;
  player.vel.y += (targetVy - player.vel.y) * blend;

  player.pos.x += player.vel.x * safeDt;
  player.pos.y += player.vel.y * safeDt;

  clampPlayerToPitch(player);
}

export function resolvePlayerSeparations(players: PlayerState[]): void {
  const { playerSeparationGap, playerSeparationIterations, playerSeparationFactor } =
    PHYSICS_CONSTANTS;

  const minXBase = PITCH_CONFIG.marginX;
  const maxXBase = PITCH_CONFIG.width - PITCH_CONFIG.marginX;
  const minYBase = PITCH_CONFIG.marginY;
  const maxYBase = PITCH_CONFIG.height - PITCH_CONFIG.marginY;

  for (let iter = 0; iter < playerSeparationIterations; iter++) {
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const a = players[i]!;
        const b = players[j]!;

        const dx = safeNum(b.pos.x) - safeNum(a.pos.x);
        const dy = safeNum(b.pos.y) - safeNum(a.pos.y);
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius + playerSeparationGap;

        if (dist < minDist) {
          const nx = dist > 0.0001 ? dx / dist : (i + j) % 2 === 0 ? 1 : -1;
          const ny = dist > 0.0001 ? dy / dist : (i + j) % 2 === 0 ? -0.4 : 0.4;
          const overlap = (minDist - dist) * playerSeparationFactor;

          a.pos.x -= nx * overlap;
          a.pos.y -= ny * overlap;
          b.pos.x += nx * overlap;
          b.pos.y += ny * overlap;
        }
      }
    }

    for (const p of players) {
      p.pos.x = Math.max(minXBase + p.radius, Math.min(maxXBase - p.radius, safeNum(p.pos.x)));
      p.pos.y = Math.max(minYBase + p.radius, Math.min(maxYBase - p.radius, safeNum(p.pos.y)));
    }
  }
}

export function updateBallPossessionDribble(
  player: PlayerState,
  ball: BallState,
  dt: number,
): void {
  if (ball.possessedByPlayerId !== player.id) return;

  const safeDt = clampDt(dt);
  if (safeDt <= 0) return;

  const speed = Math.hypot(player.vel.x, player.vel.y);
  const dirX = speed > 10 ? player.vel.x / speed : player.team === 'team1' ? 1 : -1;
  const dirY = speed > 10 ? player.vel.y / speed : 0;

  const offsetDist = player.radius + ball.radius * 0.65;
  const targetX = player.pos.x + dirX * offsetDist;
  const targetY = player.pos.y + dirY * offsetDist;

  const followBlend = Math.min(1, PHYSICS_CONSTANTS.dribbleFollowRate * safeDt);
  ball.pos.x += (targetX - ball.pos.x) * followBlend;
  ball.pos.y += (targetY - ball.pos.y) * followBlend;

  ball.vel.x = player.vel.x * PHYSICS_CONSTANTS.dribbleBallRetention;
  ball.vel.y = player.vel.y * PHYSICS_CONSTANTS.dribbleBallRetention;
}

function applyBallSteal(
  player: PlayerState,
  ball: BallState,
  nx: number,
  ny: number,
  attackDirX: number,
  playerSpeed: number,
): void {
  ball.possessedByPlayerId = null;
  ball.spin = 0;
  player.kickCooldown = PHYSICS_CONSTANTS.stealCooldownDuration;

  const stealDirX = nx * 0.4 + attackDirX * 0.6;
  const stealDirY = ny * 0.85;
  const stealMag = Math.hypot(stealDirX, stealDirY) || 1;
  const stealSpeed = Math.max(150, Math.min(310, playerSpeed * 1.15 + 95));

  ball.vel.x = (stealDirX / stealMag) * stealSpeed;
  ball.vel.y = (stealDirY / stealMag) * stealSpeed;
}

function applyBallShot(
  player: PlayerState,
  ball: BallState,
  nx: number,
  ny: number,
  attackDirX: number,
  playerSpeed: number,
  clampedPower: number,
): void {
  ball.possessedByPlayerId = null;
  player.kickCooldown = PHYSICS_CONSTANTS.shotCooldownDuration;

  const aimX =
    playerSpeed > 14
      ? nx * 0.3 + (player.vel.x / playerSpeed) * 0.45 + attackDirX * 0.25
      : nx * 0.4 + attackDirX * 0.6;
  const aimY = playerSpeed > 14 ? ny * 0.3 + (player.vel.y / playerSpeed) * 0.7 : ny * 0.7;

  const aimMag = Math.hypot(aimX, aimY) || 1;
  const effectivePower = Math.max(PHYSICS_CONSTANTS.shotMinPowerRatio, clampedPower);
  const kickSpeed =
    PITCH_CONFIG.minKickSpeed +
    (PITCH_CONFIG.maxKickSpeed - PITCH_CONFIG.minKickSpeed) * effectivePower;

  ball.vel.x = (aimX / aimMag) * kickSpeed + player.vel.x * 0.16;
  ball.vel.y = (aimY / aimMag) * kickSpeed + player.vel.y * 0.16;

  const perpX = -aimY / aimMag;
  const perpY = aimX / aimMag;
  const lateralVel = player.vel.x * perpX + player.vel.y * perpY;
  ball.spin =
    Math.max(-1, Math.min(1, lateralVel / PHYSICS_CONSTANTS.spinMaxSpeedDivisor)) * clampedPower;
}

function claimBallPossession(
  player: PlayerState,
  ball: BallState,
  nx: number,
  ny: number,
  playerSpeed: number,
): void {
  ball.possessedByPlayerId = player.id;
  ball.spin = 0;

  const touchSpeed = Math.max(playerSpeed * 1.02, 85);
  ball.vel.x = nx * touchSpeed * 0.4 + player.vel.x * 0.55;
  ball.vel.y = ny * touchSpeed * 0.4 + player.vel.y * 0.55;
}

export function resolvePlayerBallCollision(
  player: PlayerState,
  ball: BallState,
  kickPowerNormalized: number,
  triggerShot = false,
): boolean {
  ball.pos.x = safeNum(ball.pos.x, PITCH_CONFIG.width * 0.5);
  ball.pos.y = safeNum(ball.pos.y, PITCH_CONFIG.height * 0.5);

  const dx = ball.pos.x - player.pos.x;
  const dy = ball.pos.y - player.pos.y;
  const dist = Math.hypot(dx, dy);
  const minDist = player.radius + ball.radius + PHYSICS_CONSTANTS.ballTouchMargin;

  if (dist >= minDist || dist <= 0.0001) {
    return false;
  }

  const nx = dx / dist;
  const ny = dy / dist;

  ball.pos.x = player.pos.x + nx * (minDist + 0.5);
  ball.pos.y = player.pos.y + ny * (minDist + 0.5);

  const clampedPower = Math.max(0.1, Math.min(1, safeNum(kickPowerNormalized, 0.5)));
  const playerSpeed = Math.hypot(player.vel.x, player.vel.y);
  const attackDirX = player.team === 'team1' ? 1 : -1;
  const hasBall = ball.possessedByPlayerId === player.id;
  const opponentHasBall = Boolean(ball.possessedByPlayerId) && !hasBall;

  // Desarme ativo: arranca a bola do adversário e empurra em direção ofensiva
  if (opponentHasBall && player.kickCooldown <= PHYSICS_CONSTANTS.stealCooldownThreshold) {
    applyBallSteal(player, ball, nx, ny, attackDirX, playerSpeed);
    return true;
  }

  // Chute forte ou finalização quando acionado ou com potência alta
  if (
    (triggerShot || clampedPower > PHYSICS_CONSTANTS.shotHighPowerThreshold) &&
    (hasBall || !ball.possessedByPlayerId)
  ) {
    applyBallShot(player, ball, nx, ny, attackDirX, playerSpeed, clampedPower);
    return true;
  }

  // Condução / tomada de posse quando a bola está solta ou já é do jogador
  if (player.kickCooldown <= 0 && (!ball.possessedByPlayerId || hasBall)) {
    claimBallPossession(player, ball, nx, ny, playerSpeed);
    return true;
  }

  return false;
}

export function executeDirectedPass(
  passer: PlayerState,
  teammates: PlayerState[],
  ball: BallState,
  aimX: number,
  aimY: number,
): PlayerState | null {
  const candidates = teammates.filter((m) => m.id !== passer.id && m.role !== 'gk');
  if (candidates.length === 0) return null;

  const hasAim = Math.hypot(aimX, aimY) > 0.15;
  const aimMag = Math.hypot(aimX, aimY) || 1;
  const dirX = hasAim ? aimX / aimMag : passer.team === 'team1' ? 1 : -1;
  const dirY = hasAim ? aimY / aimMag : 0;

  let bestTarget: PlayerState | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const mate of candidates) {
    const toMateX = mate.pos.x - passer.pos.x;
    const toMateY = mate.pos.y - passer.pos.y;
    const dist = Math.hypot(toMateX, toMateY);
    if (dist < PHYSICS_CONSTANTS.passMinTargetDist) continue;

    const ux = toMateX / dist;
    const uy = toMateY / dist;
    const alignment = ux * dirX + uy * dirY;
    const forwardBonus =
      passer.team === 'team1'
        ? (mate.pos.x - passer.pos.x) / PITCH_CONFIG.width
        : (passer.pos.x - mate.pos.x) / PITCH_CONFIG.width;

    const distPenalty =
      Math.abs(dist - PHYSICS_CONSTANTS.passIdealDist) / PHYSICS_CONSTANTS.passDistPenaltyDivisor;
    const score = alignment * 1.5 + forwardBonus * 0.5 - distPenalty;

    if (score > bestScore) {
      bestScore = score;
      bestTarget = mate;
    }
  }

  if (!bestTarget) return null;

  const leadX =
    bestTarget.pos.x + bestTarget.vel.x * PHYSICS_CONSTANTS.passLeadSeconds - ball.pos.x;
  const leadY =
    bestTarget.pos.y + bestTarget.vel.y * PHYSICS_CONSTANTS.passLeadSeconds - ball.pos.y;
  const leadDist = Math.hypot(leadX, leadY) || 1;

  const passSpeed = Math.max(
    PHYSICS_CONSTANTS.passMinSpeed,
    Math.min(PHYSICS_CONSTANTS.passMaxSpeed, leadDist * PHYSICS_CONSTANTS.passSpeedFactor),
  );
  ball.possessedByPlayerId = null;
  ball.spin = 0;
  ball.vel.x = (leadX / leadDist) * passSpeed;
  ball.vel.y = (leadY / leadDist) * passSpeed;
  passer.kickCooldown = PHYSICS_CONSTANTS.passCooldownDuration;

  return bestTarget;
}

function resolveGoalPostsCollision(ball: BallState): void {
  const { top, bottom, leftLineX, rightLineX } = getGoalBounds();
  const posts = [
    { x: leftLineX, y: top },
    { x: leftLineX, y: bottom },
    { x: rightLineX, y: top },
    { x: rightLineX, y: bottom },
  ];

  for (const post of posts) {
    const dx = ball.pos.x - post.x;
    const dy = ball.pos.y - post.y;
    const dist = Math.hypot(dx, dy);
    const minDist = ball.radius + PHYSICS_CONSTANTS.postRadius;

    if (dist > 0.0001 && dist < minDist) {
      const nx = dx / dist;
      const ny = dy / dist;
      ball.pos.x = post.x + nx * (minDist + 0.5);
      ball.pos.y = post.y + ny * (minDist + 0.5);

      const vn = ball.vel.x * nx + ball.vel.y * ny;
      if (vn < 0) {
        ball.vel.x -= (1 + PHYSICS_CONSTANTS.postBounce) * vn * nx;
        ball.vel.y -= (1 + PHYSICS_CONSTANTS.postBounce) * vn * ny;
      }
    }
  }
}

function applyBallSpinCurve(ball: BallState, dt: number): void {
  if (ball.possessedByPlayerId || Math.abs(ball.spin) <= 0.02) return;

  const speed = Math.hypot(ball.vel.x, ball.vel.y);
  if (speed > 40) {
    const perpX = -ball.vel.y / speed;
    const perpY = ball.vel.x / speed;
    const curveForce = ball.spin * PHYSICS_CONSTANTS.spinCurveForce * dt;
    ball.vel.x += perpX * curveForce;
    ball.vel.y += perpY * curveForce;
  }

  ball.spin *= Math.pow(PHYSICS_CONSTANTS.spinDecayPerSec, dt);
}

function applyBallFrictionAndSpeedCap(ball: BallState, dt: number): void {
  if (ball.possessedByPlayerId) return;

  const damping = Math.pow(PITCH_CONFIG.ballFriction, dt);
  ball.vel.x *= damping;
  ball.vel.y *= damping;

  const currentSpeed = Math.hypot(ball.vel.x, ball.vel.y);
  if (currentSpeed > PHYSICS_CONSTANTS.maxBallSpeed) {
    const scale = PHYSICS_CONSTANTS.maxBallSpeed / currentSpeed;
    ball.vel.x *= scale;
    ball.vel.y *= scale;
  } else if (currentSpeed < 2) {
    ball.vel.x = 0;
    ball.vel.y = 0;
  }
}

function resolveBallPitchBoundaries(ball: BallState): void {
  const { top: rawGoalTop, bottom: rawGoalBottom, leftLineX, rightLineX } = getGoalBounds();
  const goalMouthTop = rawGoalTop + ball.radius * 0.5;
  const goalMouthBottom = rawGoalBottom - ball.radius * 0.5;
  const insideGoalMouthY = ball.pos.y >= goalMouthTop && ball.pos.y <= goalMouthBottom;

  const fieldTop = PITCH_CONFIG.marginY + ball.radius;
  const fieldBottom = PITCH_CONFIG.height - PITCH_CONFIG.marginY - ball.radius;
  const fieldLeft = leftLineX + ball.radius;
  const fieldRight = rightLineX - ball.radius;

  if (ball.pos.y < fieldTop) {
    ball.pos.y = fieldTop;
    ball.vel.y = Math.abs(ball.vel.y) * PHYSICS_CONSTANTS.wallBounce;
  } else if (ball.pos.y > fieldBottom) {
    ball.pos.y = fieldBottom;
    ball.vel.y = -Math.abs(ball.vel.y) * PHYSICS_CONSTANTS.wallBounce;
  }

  if (!insideGoalMouthY) {
    if (ball.pos.x < fieldLeft) {
      ball.pos.x = fieldLeft;
      ball.vel.x = Math.abs(ball.vel.x) * PHYSICS_CONSTANTS.wallBounce;
    } else if (ball.pos.x > fieldRight) {
      ball.pos.x = fieldRight;
      ball.vel.x = -Math.abs(ball.vel.x) * PHYSICS_CONSTANTS.wallBounce;
    }
    return;
  }

  const maxGoalX = rightLineX + PITCH_CONFIG.goalDepth - ball.radius;
  const minGoalX = leftLineX - PITCH_CONFIG.goalDepth + ball.radius;

  if (ball.pos.x > maxGoalX) {
    ball.pos.x = maxGoalX;
    ball.vel.x = -Math.abs(ball.vel.x) * PHYSICS_CONSTANTS.goalBackNetBounce;
  } else if (ball.pos.x < minGoalX) {
    ball.pos.x = minGoalX;
    ball.vel.x = Math.abs(ball.vel.x) * PHYSICS_CONSTANTS.goalBackNetBounce;
  }
}

export function stepBallPhysics(ball: BallState, dt: number): void {
  const safeDt = clampDt(dt);
  if (safeDt <= 0) return;

  ball.pos.x = safeNum(ball.pos.x, PITCH_CONFIG.width * 0.5);
  ball.pos.y = safeNum(ball.pos.y, PITCH_CONFIG.height * 0.5);
  ball.vel.x = safeNum(ball.vel.x, 0);
  ball.vel.y = safeNum(ball.vel.y, 0);
  ball.spin = safeNum(ball.spin, 0);

  applyBallSpinCurve(ball, safeDt);

  ball.pos.x += ball.vel.x * safeDt;
  ball.pos.y += ball.vel.y * safeDt;

  applyBallFrictionAndSpeedCap(ball, safeDt);
  resolveGoalPostsCollision(ball);
  resolveBallPitchBoundaries(ball);
}

export function checkGoalScored(ball: BallState): GoalCheckResult {
  const { top, bottom, leftLineX, rightLineX } = getGoalBounds();
  const inMouthY = ball.pos.y > top && ball.pos.y < bottom;

  if (!inMouthY) {
    return { scoredBy: null };
  }

  if (ball.pos.x > rightLineX + ball.radius * 0.35) {
    return { scoredBy: 'team1' };
  }

  if (ball.pos.x < leftLineX - ball.radius * 0.35) {
    return { scoredBy: 'team2' };
  }

  return { scoredBy: null };
}

export function createGoalCelebration(scoringTeam: TeamId): GoalCelebrationState {
  const colors =
    scoringTeam === 'team1'
      ? ['#38bdf8', '#fde047', '#4ade80', '#ffffff']
      : ['#f87171', '#facc15', '#fb923c', '#ffffff'];

  const { leftLineX, rightLineX } = getGoalBounds();
  const originX = scoringTeam === 'team1' ? rightLineX : leftLineX;
  const originY = PITCH_CONFIG.height * 0.5;
  const count = PHYSICS_CONSTANTS.celebrationParticleCount;

  const particles = Array.from({ length: count }, (_, idx) => {
    const angle = (Math.PI * 2 * idx) / count + (Math.random() - 0.5) * 0.25;
    const speed = 90 + Math.random() * 260;
    const maxLife = 1.1 + Math.random() * 0.9;
    return {
      x: originX,
      y: originY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 40,
      size: 4 + Math.random() * 5,
      color: colors[idx % colors.length]!,
      alpha: 1,
      life: maxLife,
      maxLife,
    };
  });

  return {
    active: true,
    scoringTeam,
    timer: PHYSICS_CONSTANTS.celebrationDuration,
    duration: PHYSICS_CONSTANTS.celebrationDuration,
    shakeIntensity: PHYSICS_CONSTANTS.celebrationShakeIntensity,
    particles,
  };
}

export function stepGoalCelebration(celebration: GoalCelebrationState, dt: number): void {
  if (!celebration.active) return;

  const safeDt = clampDt(dt);
  if (safeDt <= 0) return;

  celebration.timer = Math.max(0, celebration.timer - safeDt);
  celebration.shakeIntensity = Math.max(
    0,
    celebration.shakeIntensity - safeDt * PHYSICS_CONSTANTS.celebrationShakeDecayPerSec,
  );

  const drag = Math.pow(PHYSICS_CONSTANTS.celebrationParticleDragPerSec, safeDt);
  const gravityDelta = PHYSICS_CONSTANTS.celebrationGravity * safeDt;

  for (const p of celebration.particles) {
    p.life = Math.max(0, p.life - safeDt);
    p.x += p.vx * safeDt;
    p.y += p.vy * safeDt;
    p.vx *= drag;
    p.vy = p.vy * drag + gravityDelta;
    p.alpha = p.maxLife > 0 ? p.life / p.maxLife : 0;
  }

  if (celebration.timer <= 0) {
    celebration.active = false;
    celebration.scoringTeam = null;
    celebration.shakeIntensity = 0;
    celebration.particles = [];
  }
}
