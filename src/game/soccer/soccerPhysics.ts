import { PITCH_CONFIG } from './soccerConfig';
import type { BallState, GoalCelebrationState, PlayerState, TeamId } from './soccerTypes';

export interface GoalCheckResult {
  scoredBy: TeamId | null;
}

const MAX_BALL_SPEED = 450;
const WALL_BOUNCE = 0.74;
const POST_BOUNCE = 0.72;
const EXHAUSTED_RECOVERY_THRESHOLD = 22;

export function stepPlayerPhysics(
  player: PlayerState,
  dt: number,
  moveX: number,
  moveY: number,
  sprint: boolean,
  maxSpeedOverride?: number,
): void {
  player.kickCooldown = Math.max(0, player.kickCooldown - dt);

  const mag = Math.hypot(moveX, moveY);
  const nx = mag > 0 ? moveX / mag : 0;
  const ny = mag > 0 ? moveY / mag : 0;

  const isExhausted = player.stamina <= 0;
  const canSprint = sprint && mag > 0.05 && !isExhausted && player.stamina > 2;

  if (canSprint) {
    player.stamina = Math.max(0, player.stamina - dt * 22);
  } else {
    const recoveryRate = mag > 0.05 ? 14 : 21;
    const nextStamina = Math.min(100, player.stamina + dt * recoveryRate);
    player.stamina =
      isExhausted && nextStamina < EXHAUSTED_RECOVERY_THRESHOLD
        ? Math.min(EXHAUSTED_RECOVERY_THRESHOLD, nextStamina)
        : nextStamina;
  }

  const baseMax = maxSpeedOverride ?? player.maxSpeed;
  const fatigueFactor = player.stamina < EXHAUSTED_RECOVERY_THRESHOLD ? 0.88 : 1;
  const speedMultiplier = canSprint ? PITCH_CONFIG.sprintMultiplier : fatigueFactor;
  const targetSpeed = baseMax * speedMultiplier * Math.min(1, mag);

  const targetVx = nx * targetSpeed;
  const targetVy = ny * targetSpeed;

  const accelRate = mag > 0.05 ? 10.5 : 9.5;
  const blend = Math.min(1, accelRate * dt);

  player.vel.x += (targetVx - player.vel.x) * blend;
  player.vel.y += (targetVy - player.vel.y) * blend;

  player.pos.x += player.vel.x * dt;
  player.pos.y += player.vel.y * dt;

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
  const minGap = 4;
  const iterations = 3;

  const minXBase = PITCH_CONFIG.marginX;
  const maxXBase = PITCH_CONFIG.width - PITCH_CONFIG.marginX;
  const minYBase = PITCH_CONFIG.marginY;
  const maxYBase = PITCH_CONFIG.height - PITCH_CONFIG.marginY;

  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const a = players[i]!;
        const b = players[j]!;

        const dx = b.pos.x - a.pos.x;
        const dy = b.pos.y - a.pos.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius + minGap;

        if (dist < minDist) {
          const nx = dist > 0.0001 ? dx / dist : (i + j) % 2 === 0 ? 1 : -1;
          const ny = dist > 0.0001 ? dy / dist : (i + j) % 2 === 0 ? -0.4 : 0.4;
          const overlap = (minDist - dist) * 0.5;

          a.pos.x -= nx * overlap;
          a.pos.y -= ny * overlap;
          b.pos.x += nx * overlap;
          b.pos.y += ny * overlap;
        }
      }
    }

    for (const p of players) {
      p.pos.x = Math.max(minXBase + p.radius, Math.min(maxXBase - p.radius, p.pos.x));
      p.pos.y = Math.max(minYBase + p.radius, Math.min(maxYBase - p.radius, p.pos.y));
    }
  }
}

export function updateBallPossessionDribble(
  player: PlayerState,
  ball: BallState,
  dt: number,
): void {
  if (ball.possessedByPlayerId !== player.id) return;

  const speed = Math.hypot(player.vel.x, player.vel.y);
  const dirX = speed > 12 ? player.vel.x / speed : player.team === 'team1' ? 1 : -1;
  const dirY = speed > 12 ? player.vel.y / speed : 0;

  const offsetDist = player.radius + ball.radius * 0.72;
  const targetX = player.pos.x + dirX * offsetDist;
  const targetY = player.pos.y + dirY * offsetDist;

  const followBlend = Math.min(1, 12 * dt);
  ball.pos.x += (targetX - ball.pos.x) * followBlend;
  ball.pos.y += (targetY - ball.pos.y) * followBlend;

  ball.vel.x = player.vel.x * 0.92;
  ball.vel.y = player.vel.y * 0.92;
}

export function resolvePlayerBallCollision(
  player: PlayerState,
  ball: BallState,
  kickPowerNormalized: number,
  triggerShot = false,
): boolean {
  const dx = ball.pos.x - player.pos.x;
  const dy = ball.pos.y - player.pos.y;
  const dist = Math.hypot(dx, dy);
  const minDist = player.radius + ball.radius + 2;

  if (dist >= minDist || dist <= 0.0001) {
    return false;
  }

  const nx = dx / dist;
  const ny = dy / dist;

  ball.pos.x = player.pos.x + nx * (minDist + 0.5);
  ball.pos.y = player.pos.y + ny * (minDist + 0.5);

  const clampedPower = Math.max(0.1, Math.min(1, kickPowerNormalized));
  const playerSpeed = Math.hypot(player.vel.x, player.vel.y);
  const attackDirX = player.team === 'team1' ? 1 : -1;

  if (triggerShot || clampedPower > 0.34) {
    ball.possessedByPlayerId = null;
    player.kickCooldown = 0.25;

    const aimX =
      playerSpeed > 18
        ? nx * 0.35 + (player.vel.x / playerSpeed) * 0.45 + attackDirX * 0.2
        : nx * 0.45 + attackDirX * 0.55;
    const aimY = playerSpeed > 18 ? ny * 0.35 + (player.vel.y / playerSpeed) * 0.65 : ny * 0.65;

    const aimMag = Math.hypot(aimX, aimY) || 1;
    const kickSpeed =
      PITCH_CONFIG.minKickSpeed +
      (PITCH_CONFIG.maxKickSpeed - PITCH_CONFIG.minKickSpeed) * clampedPower;

    ball.vel.x = (aimX / aimMag) * kickSpeed + player.vel.x * 0.14;
    ball.vel.y = (aimY / aimMag) * kickSpeed + player.vel.y * 0.14;

    const perpX = -aimY / aimMag;
    const perpY = aimX / aimMag;
    const lateralVel = player.vel.x * perpX + player.vel.y * perpY;
    ball.spin = Math.max(-1, Math.min(1, lateralVel / 180)) * clampedPower;

    return true;
  }

  if (player.kickCooldown <= 0) {
    const canTakePossession =
      !ball.possessedByPlayerId || ball.possessedByPlayerId === player.id || playerSpeed > 85;

    if (canTakePossession) {
      ball.possessedByPlayerId = player.id;
      ball.spin = 0;
      const touchSpeed = Math.max(playerSpeed * 0.98, 72);
      ball.vel.x = nx * touchSpeed * 0.45 + player.vel.x * 0.5;
      ball.vel.y = ny * touchSpeed * 0.45 + player.vel.y * 0.5;
      return true;
    }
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
    if (dist < 18) continue;

    const ux = toMateX / dist;
    const uy = toMateY / dist;
    const alignment = ux * dirX + uy * dirY;
    const forwardBonus =
      passer.team === 'team1'
        ? (mate.pos.x - passer.pos.x) / PITCH_CONFIG.width
        : (passer.pos.x - mate.pos.x) / PITCH_CONFIG.width;

    const distPenalty = Math.abs(dist - 210) / 360;
    const score = alignment * 1.45 + forwardBonus * 0.45 - distPenalty;

    if (score > bestScore) {
      bestScore = score;
      bestTarget = mate;
    }
  }

  if (!bestTarget) return null;

  const leadX = bestTarget.pos.x + bestTarget.vel.x * 0.2 - ball.pos.x;
  const leadY = bestTarget.pos.y + bestTarget.vel.y * 0.2 - ball.pos.y;
  const leadDist = Math.hypot(leadX, leadY) || 1;

  const passSpeed = Math.max(220, Math.min(340, leadDist * 1.3));
  ball.possessedByPlayerId = null;
  ball.spin = 0;
  ball.vel.x = (leadX / leadDist) * passSpeed;
  ball.vel.y = (leadY / leadDist) * passSpeed;
  passer.kickCooldown = 0.28;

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
  if (!ball.possessedByPlayerId && Math.abs(ball.spin) > 0.02) {
    const speed = Math.hypot(ball.vel.x, ball.vel.y);
    if (speed > 40) {
      const perpX = -ball.vel.y / speed;
      const perpY = ball.vel.x / speed;
      const curveForce = ball.spin * 85 * dt;
      ball.vel.x += perpX * curveForce;
      ball.vel.y += perpY * curveForce;
    }
    ball.spin *= Math.pow(0.25, dt);
  }

  ball.pos.x += ball.vel.x * dt;
  ball.pos.y += ball.vel.y * dt;

  if (!ball.possessedByPlayerId) {
    const damping = Math.pow(PITCH_CONFIG.ballFriction, dt);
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

  celebration.timer = Math.max(0, celebration.timer - dt);
  celebration.shakeIntensity = Math.max(0, celebration.shakeIntensity - dt * 14);

  for (const p of celebration.particles) {
    p.life = Math.max(0, p.life - dt);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.pow(0.35, dt);
    p.vy = p.vy * Math.pow(0.35, dt) + 95 * dt;
    p.alpha = p.maxLife > 0 ? p.life / p.maxLife : 0;
  }

  if (celebration.timer <= 0) {
    celebration.active = false;
    celebration.scoringTeam = null;
    celebration.shakeIntensity = 0;
    celebration.particles = [];
  }
}
