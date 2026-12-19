import { PITCH_CONFIG } from './soccerConfig';
import type {
  BallState,
  GameMode,
  GoalCelebrationState,
  KitVariant,
  PlayerState,
  RefereeState,
} from './soccerTypes';

export interface VictoryVisualState {
  finished: boolean;
  victory: boolean;
  player1Score: number;
  player2Score: number;
}

export interface RenderSoccerSceneParams {
  ctx: CanvasRenderingContext2D;
  ball: BallState;
  players: PlayerState[];
  referee: RefereeState;
  controlledPlayerIds: Set<string>;
  celebration: GoalCelebrationState;
  elapsedTime: number;
  mode?: GameMode;
  opponentKit?: KitVariant;
  victory?: VictoryVisualState;
}

type RenderableEntity =
  | { kind: 'referee'; y: number }
  | { kind: 'ball'; y: number }
  | { kind: 'player'; y: number; player: PlayerState };

interface KitPalette {
  spriteRow: number;
  baseColor: string;
  lightColor: string;
  strokeColor: string;
  labelColor: string;
  goalFill: string;
  goalStroke: string;
}

const ATLAS_COLS = 6;
const ATLAS_ROWS = 6;
const ATLAS_PADDING_RATIO = 0.04;
const ATLAS_SRC = './images/AtlasSoccer.png';

// Ajuste estes valores para deixar os sprites maiores ou menores
const PLAYER_SPRITE_HEIGHT = 64;
const GK_SPRITE_HEIGHT = 66;
const REF_SPRITE_HEIGHT = 60;

const PITCH_COLORS = {
  background: '#0b1726',
  stripeEven: '#1b6b38',
  stripeOdd: '#165c30',
  line: 'rgba(248, 250, 252, 0.85)',
  netLine: 'rgba(241, 245, 249, 0.25)',
  rightGoalFill: 'rgba(248, 113, 113, 0.16)',
  rightGoalStroke: '#f87171',
} as const;

const PITCH_MARKINGS = {
  stripeCount: 12,
  centerCircleRadius: 62,
  centerSpotRadius: 4,
  penAreaW: 108,
  penAreaH: 220,
  goalBoxW: 42,
  goalBoxH: 126,
  goalDepth: 26,
  netStep: 8,
} as const;

let atlasImage: HTMLImageElement | null = null;
let atlasLoaded = false;

function ensureAtlasLoaded(): HTMLImageElement | null {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return null;

  if (!atlasImage) {
    const img = new Image();
    img.src = ATLAS_SRC;
    img.onload = () => {
      atlasLoaded = img.naturalWidth > 0 && img.naturalHeight > 0;
    };
    img.onerror = () => {
      atlasLoaded = false;
    };
    atlasImage = img;
  }

  return atlasLoaded &&
    atlasImage.complete &&
    atlasImage.naturalWidth > 0 &&
    atlasImage.naturalHeight > 0
    ? atlasImage
    : null;
}

function resolveKitPalette(
  team: PlayerState['team'],
  mode: GameMode,
  opponentKit: KitVariant,
): KitPalette {
  const isTeam1 = team === 'team1';

  if (mode === 'tournament' && isTeam1) {
    if (opponentKit === 'yellow') {
      return {
        spriteRow: 0,
        baseColor: '#eab308',
        lightColor: '#fde047',
        strokeColor: '#0f172a',
        labelColor: '#0f172a',
        goalFill: 'rgba(250, 204, 21, 0.18)',
        goalStroke: '#facc15',
      };
    }
    if (opponentKit === 'white') {
      return {
        spriteRow: 3,
        baseColor: '#f8fafc',
        lightColor: '#ffffff',
        strokeColor: '#0f172a',
        labelColor: '#0f172a',
        goalFill: 'rgba(248, 250, 252, 0.16)',
        goalStroke: '#f8fafc',
      };
    }
  }

  if (isTeam1) {
    return {
      spriteRow: 2,
      baseColor: '#2563eb',
      lightColor: '#60a5fa',
      strokeColor: '#f8fafc',
      labelColor: '#ffffff',
      goalFill: 'rgba(56, 189, 248, 0.16)',
      goalStroke: '#38bdf8',
    };
  }

  return {
    spriteRow: 1,
    baseColor: '#dc2626',
    lightColor: '#f87171',
    strokeColor: '#f8fafc',
    labelColor: '#ffffff',
    goalFill: PITCH_COLORS.rightGoalFill,
    goalStroke: PITCH_COLORS.rightGoalStroke,
  };
}

function getPlayerSpriteRow(player: PlayerState, mode: GameMode, opponentKit: KitVariant): number {
  if (player.role === 'gk') return 4;
  return resolveKitPalette(player.team, mode, opponentKit).spriteRow;
}

function resolveSpriteColumn(vx: number, vy: number, elapsedTime: number, phaseOffset = 0): number {
  const speed = Math.hypot(vx, vy);
  if (speed < 12) {
    return vy < -10 ? 2 : 0;
  }

  if (Math.abs(vx) >= Math.abs(vy)) {
    if (vx >= 0) return 1;
    const stride = Math.floor((elapsedTime * 8 + phaseOffset) % 2);
    return stride === 0 ? 3 : 4;
  }

  return vy < 0 ? 2 : 0;
}

function isAiGoalkeeper(player: PlayerState, mode: GameMode): boolean {
  if (player.role !== 'gk') return false;
  return (mode === 'pve' || mode === 'tournament') && player.team === 'team1';
}

function resolveGoalkeeperSpriteColumn(
  player: PlayerState,
  elapsedTime: number,
  phaseOffset = 0,
): number {
  const speed = Math.hypot(player.vel.x, player.vel.y);
  if (speed < 10 || Math.abs(player.vel.y) >= Math.abs(player.vel.x)) {
    return 0;
  }

  const stride = Math.floor((elapsedTime * 7 + phaseOffset) % 2);
  return stride === 0 ? 1 : 3;
}

function drawAtlasCell(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  row: number,
  col: number,
  centerX: number,
  centerY: number,
  targetHeight: number,
  bobOffset = 0,
): void {
  const cellW = img.naturalWidth / ATLAS_COLS;
  const cellH = img.naturalHeight / ATLAS_ROWS;

  const padX = cellW * ATLAS_PADDING_RATIO;
  const padY = cellH * ATLAS_PADDING_RATIO;
  const sx = col * cellW + padX;
  const sy = row * cellH + padY;
  const sw = Math.max(1, cellW - padX * 2);
  const sh = Math.max(1, cellH - padY * 2);

  const aspect = sw / sh;
  const drawH = targetHeight;
  const drawW = drawH * aspect;
  const dx = centerX - drawW * 0.5;
  const dy = centerY + bobOffset - drawH * 0.56;

  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, drawW, drawH);
}

function drawPitch(ctx: CanvasRenderingContext2D, mode: GameMode, opponentKit: KitVariant): void {
  const { width, height, marginX, marginY, goalWidth } = PITCH_CONFIG;
  const {
    stripeCount,
    centerCircleRadius,
    centerSpotRadius,
    penAreaW,
    penAreaH,
    goalBoxW,
    goalBoxH,
    goalDepth,
    netStep,
  } = PITCH_MARKINGS;

  ctx.fillStyle = PITCH_COLORS.background;
  ctx.fillRect(0, 0, width, height);

  const pitchLeft = marginX;
  const pitchTop = marginY;
  const pitchWidth = width - marginX * 2;
  const pitchHeight = height - marginY * 2;

  const stripeWidth = pitchWidth / stripeCount;
  for (let i = 0; i < stripeCount; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? PITCH_COLORS.stripeEven : PITCH_COLORS.stripeOdd;
    ctx.fillRect(pitchLeft + i * stripeWidth, pitchTop, stripeWidth + 0.5, pitchHeight);
  }

  ctx.strokeStyle = PITCH_COLORS.line;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(pitchLeft, pitchTop, pitchWidth, pitchHeight);

  const midX = pitchLeft + pitchWidth * 0.5;
  const midY = pitchTop + pitchHeight * 0.5;

  ctx.beginPath();
  ctx.moveTo(midX, pitchTop);
  ctx.lineTo(midX, pitchTop + pitchHeight);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(midX, midY, centerCircleRadius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(midX, midY, centerSpotRadius, 0, Math.PI * 2);
  ctx.fill();

  const penAreaTop = midY - penAreaH * 0.5;
  ctx.strokeRect(pitchLeft, penAreaTop, penAreaW, penAreaH);
  ctx.strokeRect(pitchLeft + pitchWidth - penAreaW, penAreaTop, penAreaW, penAreaH);

  const goalBoxTop = midY - goalBoxH * 0.5;
  ctx.strokeRect(pitchLeft, goalBoxTop, goalBoxW, goalBoxH);
  ctx.strokeRect(pitchLeft + pitchWidth - goalBoxW, goalBoxTop, goalBoxW, goalBoxH);

  const goalHalf = goalWidth * 0.5;
  const goalTop = midY - goalHalf;
  const leftPalette = resolveKitPalette('team1', mode, opponentKit);

  ctx.fillStyle = leftPalette.goalFill;
  ctx.fillRect(pitchLeft - goalDepth, goalTop, goalDepth, goalWidth);
  ctx.strokeStyle = leftPalette.goalStroke;
  ctx.lineWidth = 3;
  ctx.strokeRect(pitchLeft - goalDepth, goalTop, goalDepth, goalWidth);

  ctx.fillStyle = PITCH_COLORS.rightGoalFill;
  ctx.fillRect(pitchLeft + pitchWidth, goalTop, goalDepth, goalWidth);
  ctx.strokeStyle = PITCH_COLORS.rightGoalStroke;
  ctx.lineWidth = 3;
  ctx.strokeRect(pitchLeft + pitchWidth, goalTop, goalDepth, goalWidth);

  ctx.strokeStyle = PITCH_COLORS.netLine;
  ctx.lineWidth = 1;
  for (let y = goalTop + netStep; y < goalTop + goalWidth; y += netStep) {
    ctx.beginPath();
    ctx.moveTo(pitchLeft - goalDepth, y);
    ctx.lineTo(pitchLeft, y);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(pitchLeft + pitchWidth, y);
    ctx.lineTo(pitchLeft + pitchWidth + goalDepth, y);
    ctx.stroke();
  }
}

export function renderSoccerScene({
  ctx,
  ball,
  players,
  referee,
  controlledPlayerIds,
  celebration,
  elapsedTime,
  mode = 'pve',
  opponentKit = 'default',
}: RenderSoccerSceneParams): void {
  const atlas = ensureAtlasLoaded();

  ctx.save();

  if (celebration.active && celebration.shakeIntensity > 0) {
    const dx = Math.sin(elapsedTime * 58) * celebration.shakeIntensity;
    const dy = Math.cos(elapsedTime * 49) * celebration.shakeIntensity;
    ctx.translate(dx, dy);
  }

  drawPitch(ctx, mode, opponentKit);

  const entities: RenderableEntity[] = [
    { kind: 'referee', y: referee.pos.y },
    { kind: 'ball', y: ball.pos.y },
    ...players.map((player): RenderableEntity => ({
      kind: 'player',
      y: player.pos.y,
      player,
    })),
  ];

  entities.sort((a, b) => a.y - b.y);

  for (const item of entities) {
    if (item.kind === 'referee') {
      drawReferee(ctx, referee, elapsedTime, atlas);
    } else if (item.kind === 'ball') {
      drawBall(ctx, ball, elapsedTime);
    } else {
      const hasPossession = ball.possessedByPlayerId === item.player.id;
      const showIndicator = controlledPlayerIds.has(item.player.id);
      drawPlayer(
        ctx,
        item.player,
        showIndicator,
        hasPossession,
        elapsedTime,
        atlas,
        mode,
        opponentKit,
      );
    }
  }

  if (celebration.active) {
    drawCelebrationParticles(ctx, celebration);
    drawGoalBanner(ctx, celebration, mode);
  }

  ctx.restore();
}

function drawReferee(
  ctx: CanvasRenderingContext2D,
  referee: RefereeState,
  elapsedTime: number,
  atlas: HTMLImageElement | null,
): void {
  const { x, y } = referee.pos;
  const vx = referee.targetX - referee.pos.x;
  const vy = referee.targetY - referee.pos.y;
  const speed = Math.hypot(vx, vy);
  const bob = speed > 2 ? Math.sin(elapsedTime * 14) * 2.2 : Math.sin(elapsedTime * 5) * 0.9;

  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.beginPath();
  ctx.ellipse(x, y + 13, 14, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (atlas) {
    const col = resolveSpriteColumn(vx, vy, elapsedTime, 0.4);
    drawAtlasCell(ctx, atlas, 5, col, x, y + 5, REF_SPRITE_HEIGHT, bob);
  } else {
    ctx.fillStyle = '#eab308';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y + bob, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 9px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('REF', x, y + bob + 0.5);
  }

  ctx.restore();
}

function drawStaminaBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  stamina: number,
): void {
  const barW = 28;
  const barH = 4;
  const barX = x - barW * 0.5;
  const ratio = Math.max(0, Math.min(1, stamina / 100));

  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fillRect(barX, y, barW, barH);

  ctx.fillStyle = ratio > 0.45 ? '#38bdf8' : ratio > 0.2 ? '#facc15' : '#ef4444';
  ctx.fillRect(barX, y, barW * ratio, barH);
}

function drawChargeBar(ctx: CanvasRenderingContext2D, x: number, y: number, charge: number): void {
  const barW = 32;
  const barH = 5;
  const barX = x - barW * 0.5;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(barX, y, barW, barH);

  ctx.fillStyle = charge > 0.75 ? '#ef4444' : '#facc15';
  ctx.fillRect(barX, y, barW * Math.min(1, charge), barH);
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  showIndicator: boolean,
  hasPossession: boolean,
  elapsedTime: number,
  atlas: HTMLImageElement | null,
  mode: GameMode,
  opponentKit: KitVariant,
): void {
  const { x, y } = player.pos;
  const palette = resolveKitPalette(player.team, mode, opponentKit);

  const speed = Math.hypot(player.vel.x, player.vel.y);
  const walkBob = speed > 14 ? Math.sin(elapsedTime * 16 + x * 0.05) * 2.5 : 0;

  const spriteHeight = player.role === 'gk' ? GK_SPRITE_HEIGHT : PLAYER_SPRITE_HEIGHT;
  const visualRadius = Math.max(player.radius * 1.25, spriteHeight * 0.34);

  ctx.save();

  if (hasPossession) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.ellipse(x, y + 5, visualRadius + 9, (visualRadius + 9) * 0.65, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.ellipse(
    x,
    y + visualRadius * 0.72,
    visualRadius * 0.95,
    visualRadius * 0.42,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  if (showIndicator) {
    const pulse = 1 + Math.sin(elapsedTime * 8) * 0.07;
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(
      x,
      y + 4,
      (visualRadius + 6) * pulse,
      (visualRadius + 6) * 0.68 * pulse,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }

  if (atlas) {
    const row = getPlayerSpriteRow(player, mode, opponentKit);
    const phaseOffset = (x + y) * 0.01;
    const col = isAiGoalkeeper(player, mode)
      ? 1
      : player.role === 'gk'
        ? resolveGoalkeeperSpriteColumn(player, elapsedTime, phaseOffset)
        : resolveSpriteColumn(player.vel.x, player.vel.y, elapsedTime, phaseOffset);
    drawAtlasCell(ctx, atlas, row, col, x, y + 5, spriteHeight, walkBob);
  } else {
    ctx.fillStyle = player.role === 'gk' ? palette.lightColor : palette.baseColor;
    ctx.strokeStyle = palette.strokeColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, visualRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.labelColor;
    ctx.font = 'bold 10px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(player.role.toUpperCase(), x, y + 0.5);
  }

  if (showIndicator || player.stamina < 99) {
    drawStaminaBar(ctx, x, y + visualRadius + 7, player.stamina);
  }

  if (player.charge > 0.02) {
    drawChargeBar(ctx, x, y - spriteHeight * 0.58 - 10, player.charge);
  }

  ctx.restore();
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotation: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i += 1) {
    const angle = rotation + (i * Math.PI * 2) / sides - Math.PI * 0.5;
    const px = cx + Math.cos(angle) * radius;
    const py = cy + Math.sin(angle) * radius;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
}

function drawBall(ctx: CanvasRenderingContext2D, ball: BallState, elapsedTime: number): void {
  const { x, y } = ball.pos;
  const r = ball.radius;
  const speed = Math.hypot(ball.vel.x, ball.vel.y);
  const rollAngle =
    (ball.spin || 0) * 0.35 + (speed > 6 ? elapsedTime * Math.min(18, speed * 0.03) : 0);

  ctx.save();

  if (!ball.possessedByPlayerId && speed > 240) {
    const dirX = ball.vel.x / speed;
    const dirY = ball.vel.y / speed;
    const trailLen = Math.min(24, (speed - 240) * 0.06);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = r * 1.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - dirX * trailLen, y - dirY * trailLen);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.78, r * 0.92, r * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(x - r, y - r, r * 2, r * 2);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rollAngle);

  const centerPentR = r * 0.42;
  drawPolygon(ctx, 0, 0, centerPentR, 5, 0);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  const outerPatchR = r * 0.32;
  const outerDist = r * 0.96;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = Math.max(1.2, r * 0.12);
  ctx.lineCap = 'round';

  for (let i = 0; i < 5; i += 1) {
    const vertexAngle = (i * Math.PI * 2) / 5 - Math.PI * 0.5;
    const vx = Math.cos(vertexAngle) * centerPentR;
    const vy = Math.sin(vertexAngle) * centerPentR;

    const ox = Math.cos(vertexAngle) * outerDist;
    const oy = Math.sin(vertexAngle) * outerDist;

    ctx.beginPath();
    ctx.moveTo(vx, vy);
    ctx.lineTo(ox, oy);
    ctx.stroke();

    drawPolygon(ctx, ox, oy, outerPatchR, 5, vertexAngle + Math.PI);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
  }

  ctx.restore();

  const shading = ctx.createRadialGradient(x - r * 0.32, y - r * 0.35, r * 0.1, x, y, r);
  shading.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
  shading.addColorStop(0.7, 'rgba(15, 23, 42, 0.04)');
  shading.addColorStop(1, 'rgba(15, 23, 42, 0.32)');
  ctx.fillStyle = shading;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function drawCelebrationParticles(
  ctx: CanvasRenderingContext2D,
  celebration: GoalCelebrationState,
): void {
  if (celebration.particles.length === 0) return;

  ctx.save();
  for (const p of celebration.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawGoalBanner(
  ctx: CanvasRenderingContext2D,
  celebration: GoalCelebrationState,
  mode: GameMode,
): void {
  if (!celebration.active || !celebration.scoringTeam) return;

  const isHumanGoal =
    mode === 'pve' || mode === 'tournament'
      ? celebration.scoringTeam === 'team2'
      : celebration.scoringTeam === 'team1';

  const teamText =
    mode === 'pve' || mode === 'tournament'
      ? isHumanGoal
        ? 'P1 SCORES!'
        : 'CPU SCORES!'
      : celebration.scoringTeam === 'team1'
        ? 'P1 SCORES!'
        : 'P2 SCORES!';

  const accentColor = celebration.scoringTeam === 'team1' ? '#38bdf8' : '#f87171';
  const progress = Math.min(1, celebration.timer / Math.max(0.1, celebration.duration));
  const scale = progress < 0.2 ? 0.75 + (progress / 0.2) * 0.35 : 1.1 - (progress - 0.2) * 0.1;

  ctx.save();
  ctx.translate(PITCH_CONFIG.width * 0.5, PITCH_CONFIG.height * 0.42);
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 3;
  roundRectPath(ctx, -185, -48, 370, 96, 16);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = '900 34px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#fde047';
  ctx.fillText('GOOOAL!', 0, -10);

  ctx.font = '800 14px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = accentColor;
  ctx.fillText(teamText, 0, 22);

  ctx.restore();
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}
