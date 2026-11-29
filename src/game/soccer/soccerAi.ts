import { DIFFICULTY_CONFIG, PITCH_CONFIG } from './soccerConfig';
import type { BallState, DifficultyLevel, PlayerState, SoccerInputState } from './soccerTypes';

export interface ComputeRoleInputParams {
  player: PlayerState;
  ball: BallState;
  teammates?: PlayerState[];
  difficulty: DifficultyLevel;
  isHumanControlled: boolean;
  humanInput?: SoccerInputState;
}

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

function normalizeInputVector(moveX: number, moveY: number): { moveX: number; moveY: number } {
  const mag = Math.hypot(moveX, moveY);
  if (mag > 1) {
    return {
      moveX: moveX / mag,
      moveY: moveY / mag,
    };
  }
  return { moveX, moveY };
}

function clampTargetToSafePitch(
  x: number,
  y: number,
  padX = 34,
  padY = 30,
): { x: number; y: number } {
  const minX = PITCH_CONFIG.marginX + padX;
  const maxX = PITCH_CONFIG.width - PITCH_CONFIG.marginX - padX;
  const minY = PITCH_CONFIG.marginY + padY;
  const maxY = PITCH_CONFIG.height - PITCH_CONFIG.marginY - padY;

  return {
    x: Math.max(minX, Math.min(maxX, x)),
    y: Math.max(minY, Math.min(maxY, y)),
  };
}

function computeTeammateSpreadOffset(
  player: PlayerState,
  teammates: PlayerState[],
  minSpreadRadius = 46,
): { x: number; y: number } {
  let pushX = 0;
  let pushY = 0;

  for (const mate of teammates) {
    if (mate.id === player.id) continue;
    const dx = player.pos.x - mate.pos.x;
    const dy = player.pos.y - mate.pos.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 0.001 && dist < minSpreadRadius) {
      const weight = ((minSpreadRadius - dist) / minSpreadRadius) * 28;
      pushX += (dx / dist) * weight;
      pushY += (dy / dist) * weight;
    }
  }

  return { x: pushX, y: pushY };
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
      sprint: humanInput?.sprint ?? false,
      kickHeld: humanInput?.kickHeld ?? false,
      kickJustReleased: humanInput?.kickJustReleased ?? false,
      passJustPressed: humanInput?.passJustPressed ?? false,
      switchPlayer: humanInput?.switchPlayer ?? false,
    };
  }

  const diff = DIFFICULTY_CONFIG[difficulty];
  const isTeam1 = player.team === 'team1';
  const attackDir = isTeam1 ? 1 : -1;

  const fieldLeft = PITCH_CONFIG.marginX;
  const fieldRight = PITCH_CONFIG.width - PITCH_CONFIG.marginX;
  const fieldWidth = fieldRight - fieldLeft;
  const pitchMidY = PITCH_CONFIG.height * 0.5;
  const goalX = isTeam1 ? fieldRight : fieldLeft;
  const goalY = pitchMidY;

  if (player.role === 'gk') {
    const gkLineX = isTeam1 ? fieldLeft + 44 : fieldRight - 44;
    const minGkY = pitchMidY - PITCH_CONFIG.goalWidth * 0.42;
    const maxGkY = pitchMidY + PITCH_CONFIG.goalWidth * 0.42;
    const trackingFactor = difficulty === 'easy' ? 0.72 : difficulty === 'medium' ? 0.9 : 1;
    const desiredY = Math.max(
      minGkY,
      Math.min(maxGkY, pitchMidY + (ball.pos.y - pitchMidY) * trackingFactor),
    );

    const distToBall = Math.hypot(ball.pos.x - player.pos.x, ball.pos.y - player.pos.y);
    const stepOut = distToBall < 110 && Math.abs(ball.pos.x - gkLineX) < 105 ? attackDir * 14 : 0;

    const dx = gkLineX + stepOut - player.pos.x;
    const dy = desiredY - player.pos.y;
    const dist = Math.hypot(dx, dy);

    return {
      moveX: dist > 4 ? dx / dist : 0,
      moveY: dist > 4 ? dy / dist : 0,
      sprint: false,
      kickHeld: false,
      kickJustReleased: distToBall < player.radius + ball.radius + 16,
      passJustPressed: false,
      switchPlayer: false,
    };
  }

  const ballCarrier = teammates.find((m) => m.id === ball.possessedByPlayerId);
  const teamHasBall = Boolean(ballCarrier);

  let rawTargetX = player.homePos.x;
  let rawTargetY = player.homePos.y;

  const outfieldTeammates = teammates.filter((m) => m.role !== 'gk');
  const sortedByBallDist = [...outfieldTeammates].sort((a, b) => {
    const distA = Math.hypot(ball.pos.x - a.pos.x, ball.pos.y - a.pos.y);
    const distB = Math.hypot(ball.pos.x - b.pos.x, ball.pos.y - b.pos.y);
    return distA - distB;
  });

  const closestToBall = sortedByBallDist[0]?.id === player.id;
  const secondClosestToBall = sortedByBallDist[1]?.id === player.id;

  if (ball.possessedByPlayerId === player.id) {
    const weaveY = ball.pos.y < pitchMidY ? pitchMidY + 46 : pitchMidY - 46;
    rawTargetX = goalX - attackDir * 115;
    rawTargetY = goalY + (weaveY - goalY) * 0.4;
  } else if (closestToBall) {
    const leadFactor = difficulty === 'hard' ? 0.14 : difficulty === 'medium' ? 0.08 : 0;
    rawTargetX = ball.pos.x + ball.vel.x * leadFactor;
    rawTargetY = ball.pos.y + ball.vel.y * leadFactor;
  } else if (teamHasBall) {
    const roleLaneX = player.role === 'def' ? -45 : player.role === 'mid' ? 68 : 135;
    const roleLaneY =
      player.role === 'def'
        ? PITCH_CONFIG.height * 0.28
        : player.role === 'mid'
          ? PITCH_CONFIG.height * 0.72
          : pitchMidY;

    rawTargetX = Math.max(
      fieldLeft + 90,
      Math.min(fieldRight - 90, ball.pos.x + attackDir * roleLaneX),
    );

    const laneShift = ball.pos.y < pitchMidY ? 28 : -28;
    rawTargetY = Math.max(
      PITCH_CONFIG.marginY + 58,
      Math.min(PITCH_CONFIG.height - PITCH_CONFIG.marginY - 58, roleLaneY + laneShift),
    );
  } else if (secondClosestToBall) {
    rawTargetX = player.homePos.x + (ball.pos.x - player.homePos.x) * 0.45 - attackDir * 24;
    rawTargetY = pitchMidY + (ball.pos.y - pitchMidY) * 0.55;
  } else {
    const shiftX = ((ball.pos.x - fieldLeft) / fieldWidth - 0.5) * 145;
    const shiftY = (ball.pos.y - pitchMidY) * 0.38;
    rawTargetX = Math.max(fieldLeft + 80, Math.min(fieldRight - 80, player.homePos.x + shiftX));
    rawTargetY = Math.max(
      PITCH_CONFIG.marginY + 52,
      Math.min(PITCH_CONFIG.height - PITCH_CONFIG.marginY - 52, player.homePos.y + shiftY),
    );
  }

  const spread = computeTeammateSpreadOffset(player, outfieldTeammates, closestToBall ? 34 : 50);
  const safeTarget = clampTargetToSafePitch(
    rawTargetX + spread.x,
    rawTargetY + spread.y,
    closestToBall ? 22 : 38,
    closestToBall ? 22 : 34,
  );

  const dx = safeTarget.x - player.pos.x;
  const dy = safeTarget.y - player.pos.y;
  const distToTarget = Math.hypot(dx, dy);

  const moveX = distToTarget > 6 ? dx / distToTarget : 0;
  const moveY = distToTarget > 6 ? dy / distToTarget : 0;

  const shouldSprint =
    distToTarget > 115 &&
    ((teamHasBall && player.role !== 'def') || diff.cpuMaxSpeed >= 210) &&
    player.stamina > 22;

  return {
    moveX,
    moveY,
    sprint: shouldSprint,
    kickHeld: false,
    kickJustReleased: false,
    passJustPressed: false,
    switchPlayer: false,
  };
}
