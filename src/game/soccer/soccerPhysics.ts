import { PITCH_CONFIG } from './soccerConfig';
import type { BallState, GoalCelebrationState, PlayerState, TeamId } from './soccerTypes';

export interface GoalCheckResult {
  scoredBy: TeamId | null;
}

const MAX_BALL_SPEED = 460;
const WALL_BOUNCE = 0.76;
const POST_BOUNCE = 0.74;
const EXHAUSTED_RECOVERY_THRESHOLD = 22;

function clampDt(dt: number): number {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  return Math.min(dt, 0.05);
}

function safeNum(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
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
  const nx = mag > 0.0001 ? safeMoveX / mag : 0;
  const ny = mag > 0.0001 ? safeMoveY / mag : 0;

  const isExhausted = player.stamina <= 0;
  const canSprint = sprint && mag > 0.05 && !isExhausted && player.stamina > 2;

  if (canSprint) {
    player.stamina = Math.max(0, player.stamina - safeDt * 18);
  } else {
    const recoveryRate = mag > 0.05 ? 16 : 24;
    const nextStamina = Math.min(100, player.stamina + safeDt * recoveryRate);
    player.stamina =
      isExhausted && nextStamina < EXHAUSTED_RECOVERY_THRESHOLD
        ? Math.min(EXHAUSTED_RECOVERY_THRESHOLD, nextStamina)
        : nextStamina;
  }

  const baseMax = maxSpeedOverride ?? safeNum(player.maxSpeed, 180);
  const fatigueFactor = player.stamina < EXHAUSTED_RECOVERY_THRESHOLD ? 0.9 : 1;
  const speedMultiplier = canSprint ? PITCH_CONFIG.sprintMultiplier : fatigueFactor;
  const targetSpeed = baseMax * speedMultiplier * Math.min(1, mag);

  const targetVx = nx * targetSpeed;
  const targetVy = ny * targetSpeed;

  const accelRate = mag > 0.05 ? 13 : 10.5;
  const blend = Math.min(1, accelRate * safeDt);

  player.vel.x += (targetVx - player.vel.x) * blend;
  player.vel.y += (targetVy - player.vel.y) * blend;

  player.pos.x += player.vel.x * safeDt;
  player.pos.y += player.vel.y * safeDt;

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

export function resolvePlayerSeparations(players: PlayerState[]): void {
  const minGap = 1;
  const iterations = 2;

  const minXBase = PITCH_CONFIG.marginX;
  const maxXBase = PITCH_CONFIG.width - PITCH_CONFIG.marginX;
  const minYBase = PITCH_CONFIG.marginY;
  const maxYBase = PITCH_CONFIG.height - PITCH_CONFIG.marginY;

  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const a = players[i]!;
        const b = players[j]!;

        const dx = safeNum(b.pos.x) - safeNum(a.pos.x);
        const dy = safeNum(b.pos.y) - safeNum(a.pos.y);
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius + minGap;

        if (dist < minDist) {
          const nx = dist > 0.0001 ? dx / dist : (i + j) % 2 === 0 ? 1 : -1;
          const ny = dist > 0.0001 ? dy / dist : (i + j) % 2 === 0 ? -0.4 : 0.4;
          const overlap = (minDist - dist) * 0.22;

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

  const followBlend = Math.min(1, 18 * safeDt);
  ball.pos.x += (targetX - ball.pos.x) * followBlend;
  ball.pos.y += (targetY - ball.pos.y) * followBlend;

  ball.vel.x = player.vel.x * 0.96;
  ball.vel.y = player.vel.y * 0.96;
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
  const minDist = player.radius + ball.radius + 7;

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
  if (opponentHasBall && player.kickCooldown <= 0.14) {
    ball.possessedByPlayerId = null;
    ball.spin = 0;
    player.kickCooldown = 0.2;

    const stealDirX = nx * 0.4 + attackDirX * 0.6;
    const stealDirY = ny * 0.85;
    const stealMag = Math.hypot(stealDirX, stealDirY) || 1;
    const stealSpeed = Math.max(150, Math.min(310, playerSpeed * 1.15 + 95));

    ball.vel.x = (stealDirX / stealMag) * stealSpeed;
    ball.vel.y = (stealDirY / stealMag) * stealSpeed;
    return true;
  }

  // Chute forte ou finalização quando acionado ou com potência alta
  if ((triggerShot || clampedPower > 0.34) && (hasBall || !ball.possessedByPlayerId)) {
    ball.possessedByPlayerId = null;
    player.kickCooldown = 0.22;

    const aimX =
      playerSpeed > 14
        ? nx * 0.3 + (player.vel.x / playerSpeed) * 0.45 + attackDirX * 0.25
        : nx * 0.4 + attackDirX * 0.6;
    const aimY = playerSpeed > 14 ? ny * 0.3 + (player.vel.y / playerSpeed) * 0.7 : ny * 0.7;

    const aimMag = Math.hypot(aimX, aimY) || 1;
    const kickSpeed =
      PITCH_CONFIG.minKickSpeed +
      (PITCH_CONFIG.maxKickSpeed - PITCH_CONFIG.minKickSpeed) * Math.max(0.55, clampedPower);

    ball.vel.x = (aimX / aimMag) * kickSpeed + player.vel.x * 0.16;
    ball.vel.y = (aimY / aimMag) * kickSpeed + player.vel.y * 0.16;

    const perpX = -aimY / aimMag;
    const perpY = aimX / aimMag;
    const lateralVel = player.vel.x * perpX + player.vel.y * perpY;
    ball.spin = Math.max(-1, Math.min(1, lateralVel / 170)) * clampedPower;

    return true;
  }

  // Condução / tomada de posse quando a bola está solta ou já é do jogador
  if (player.kickCooldown <= 0 && (!ball.possessedByPlayerId || hasBall)) {
    ball.possessedByPlayerId = player.id;
    ball.spin = 0;
    const touchSpeed = Math.max(playerSpeed * 1.02, 85);
    ball.vel.x = nx * touchSpeed * 0.4 + player.vel.x * 0.55;
    ball.vel.y = ny * touchSpeed * 0.4 + player.vel.y * 0.55;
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
    if (dist < 16) continue;

    const ux = toMateX / dist;
    const uy = toMateY / dist;
    const alignment = ux * dirX + uy * dirY;
    const forwardBonus =
      passer.team === 'team1'
        ? (mate.pos.x - passer.pos.x) / PITCH_CONFIG.width
        : (passer.pos.x - mate.pos.x) / PITCH_CONFIG.width;

    const distPenalty = Math.abs(dist - 210) / 380;
    const score = alignment * 1.5 + forwardBonus * 0.5 - distPenalty;

    if (score > bestScore) {
      bestScore = score;
      bestTarget = mate;
    }
  }

  if (!bestTarget) return null;

  const leadX = bestTarget.pos.x + bestTarget.vel.x * 0.22 - ball.pos.x;
  const leadY = bestTarget.pos.y + bestTarget.vel.y * 0.22 - ball.pos.y;
  const leadDist = Math.hypot(leadX, leadY) || 1;

  const passSpeed = Math.max(230, Math.min(350, leadDist * 1.35));
  ball.possessedByPlayerId = null;
  ball.spin = 0;
  ball.vel.x = (leadX / leadDist) * passSpeed;
  ball.vel.y = (leadY / leadDist) * passSpeed;
  passer.kickCooldown = 0.24;

  return bestTarget;
}

function resolveGoalPostsCollision(ball: BallState): void {
  const leftLineX = PITCH_CONFIG.marginX;
  const rightLineX = PITCH_CONFIG.width - PITCH_CONFIG.marginX;
  const goalTopY = PITCH_CONFIG.height / 2 - PITCH_CONFIG.goalWidth / 2;
  const goalBottomY = PITCH_CONFIG.height / 2 + PITCH_CONFIG.goalWidth / 2;
  const postRadius = 4;

  const posts = [
    { x: leftLineX, y: goalTopY },
    { x: leftLineX, y: goalBottomY },
    { x: rightLineX, y: goalTopY },
    { x: rightLineX, y: goalBottomY },
  ];

  for (const post of posts) {
    const dx = ball.pos.x - post.x;
    const dy = ball.pos.y - post.y;
    const dist = Math.hypot(dx, dy);
    const minDist = ball.radius + postRadius;

    if (dist > 0.0001 && dist < minDist) {
      const nx = dx / dist;
      const ny = dy / dist;
      ball.pos.x = post.x + nx * (minDist + 0.5);
      ball.pos.y = post.y + ny * (minDist + 0.5);

      const vn = ball.vel.x * nx + ball.vel.y * ny;
      if (vn < 0) {
        ball.vel.x -= (1 + POST_BOUNCE) * vn * nx;
        ball.vel.y -= (1 + POST_BOUNCE) * vn * ny;
      }
    }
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

  if (!ball.possessedByPlayerId && Math.abs(ball.spin) > 0.02) {
    const speed = Math.hypot(ball.vel.x, ball.vel.y);
    if (speed > 40) {
      const perpX = -ball.vel.y / speed;
      const perpY = ball.vel.x / speed;
      const curveForce = ball.spin * 85 * safeDt;
      ball.vel.x += perpX * curveForce;
      ball.vel.y += perpY * curveForce;
    }
    ball.spin *= Math.pow(0.25, safeDt);
  }

  ball.pos.x += ball.vel.x * safeDt;
  ball.pos.y += ball.vel.y * safeDt;

  if (!ball.possessedByPlayerId) {
    const damping = Math.pow(PITCH_CONFIG.ballFriction, safeDt);
    ball.vel.x *= damping;
    ball.vel.y *= damping;

    const currentSpeed = Math.hypot(ball.vel.x, ball.vel.y);
    if (currentSpeed > MAX_BALL_SPEED) {
      const scale = MAX_BALL_SPEED / currentSpeed;
      ball.vel.x *= scale;
      ball.vel.y *= scale;
    } else if (currentSpeed < 2) {
      ball.vel.x = 0;
      ball.vel.y = 0;
    }
  }

  resolveGoalPostsCollision(ball);

  const fieldTop = PITCH_CONFIG.marginY + ball.radius;
  const fieldBottom = PITCH_CONFIG.height - PITCH_CONFIG.marginY - ball.radius;
  const fieldLeft = PITCH_CONFIG.marginX + ball.radius;
  const fieldRight = PITCH_CONFIG.width - PITCH_CONFIG.marginX - ball.radius;

  const goalTop = PITCH_CONFIG.height / 2 - PITCH_CONFIG.goalWidth / 2 + ball.radius * 0.5;
  const goalBottom = PITCH_CONFIG.height / 2 + PITCH_CONFIG.goalWidth / 2 - ball.radius * 0.5;
  const insideGoalMouthY = ball.pos.y >= goalTop && ball.pos.y <= goalBottom;

  if (ball.pos.y < fieldTop) {
    ball.pos.y = fieldTop;
    ball.vel.y = Math.abs(ball.vel.y) * WALL_BOUNCE;
  } else if (ball.pos.y > fieldBottom) {
    ball.pos.y = fieldBottom;
    ball.vel.y = -Math.abs(ball.vel.y) * WALL_BOUNCE;
  }

  if (!insideGoalMouthY) {
    if (ball.pos.x < fieldLeft) {
      ball.pos.x = fieldLeft;
      ball.vel.x = Math.abs(ball.vel.x) * WALL_BOUNCE;
    } else if (ball.pos.x > fieldRight) {
      ball.pos.x = fieldRight;
      ball.vel.x = -Math.abs(ball.vel.x) * WALL_BOUNCE;
    }
  } else {
    const maxGoalX =
      PITCH_CONFIG.width - PITCH_CONFIG.marginX + PITCH_CONFIG.goalDepth - ball.radius;
    const minGoalX = PITCH_CONFIG.marginX - PITCH_CONFIG.goalDepth + ball.radius;

    if (ball.pos.x > maxGoalX) {
      ball.pos.x = maxGoalX;
      ball.vel.x = -Math.abs(ball.vel.x) * 0.25;
    } else if (ball.pos.x < minGoalX) {
      ball.pos.x = minGoalX;
      ball.vel.x = Math.abs(ball.vel.x) * 0.25;
    }
  }
}

export function checkGoalScored(ball: BallState): GoalCheckResult {
  const goalTop = PITCH_CONFIG.height / 2 - PITCH_CONFIG.goalWidth / 2;
  const goalBottom = PITCH_CONFIG.height / 2 + PITCH_CONFIG.goalWidth / 2;
  const inMouthY = ball.pos.y > goalTop && ball.pos.y < goalBottom;

  if (!inMouthY) {
    return { scoredBy: null };
  }

  const rightGoalLineX = PITCH_CONFIG.width - PITCH_CONFIG.marginX;
  if (ball.pos.x > rightGoalLineX + ball.radius * 0.35) {
    return { scoredBy: 'team1' };
  }

  const leftGoalLineX = PITCH_CONFIG.marginX;
  if (ball.pos.x < leftGoalLineX - ball.radius * 0.35) {
    return { scoredBy: 'team2' };
  }

  return { scoredBy: null };
}

export function createGoalCelebration(scoringTeam: TeamId): GoalCelebrationState {
  const colors =
    scoringTeam === 'team1'
      ? ['#38bdf8', '#fde047', '#4ade80', '#ffffff']
      : ['#f87171', '#facc15', '#fb923c', '#ffffff'];

  const originX =
    scoringTeam === 'team1' ? PITCH_CONFIG.width - PITCH_CONFIG.marginX : PITCH_CONFIG.marginX;
  const originY = PITCH_CONFIG.height * 0.5;

  const particles = Array.from({ length: 48 }, (_, idx) => {
    const angle = (Math.PI * 2 * idx) / 48 + (Math.random() - 0.5) * 0.25;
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
    timer: 2.2,
    duration: 2.2,
    shakeIntensity: 11,
    particles,
  };
}

export function stepGoalCelebration(celebration: GoalCelebrationState, dt: number): void {
  if (!celebration.active) return;

  const safeDt = clampDt(dt);
  if (safeDt <= 0) return;

  celebration.timer = Math.max(0, celebration.timer - safeDt);
  celebration.shakeIntensity = Math.max(0, celebration.shakeIntensity - safeDt * 14);

  for (const p of celebration.particles) {
    p.life = Math.max(0, p.life - safeDt);
    p.x += p.vx * safeDt;
    p.y += p.vy * safeDt;
    p.vx *= Math.pow(0.35, safeDt);
    p.vy = p.vy * Math.pow(0.35, safeDt) + 95 * safeDt;
    p.alpha = p.maxLife > 0 ? p.life / p.maxLife : 0;
  }

  if (celebration.timer <= 0) {
    celebration.active = false;
    celebration.scoringTeam = null;
    celebration.shakeIntensity = 0;
    celebration.particles = [];
  }
}
