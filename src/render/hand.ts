/**
 * 推移壁画时用的一只手。扁平插画，掌心按在纸上，手指指向纸被推开的方向。
 * 轮廓是一条连在一起的路径，指头从掌心长出去，不是分开贴上的形状。
 * 不是照片，也不是别的白板软件的手型。
 */

import type { PanHandPose } from "../core/panHand.ts";

export function drawSlideHand(
  ctx: CanvasRenderingContext2D,
  pose: PanHandPose,
  frameHeight: number,
): void {
  if (pose.alpha <= 0.02) return;
  const scale = Math.min(1.35, Math.max(0.72, frameHeight / 640));
  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.rotate(pose.angle);
  ctx.scale(scale, scale);
  ctx.globalAlpha *= pose.alpha;

  ctx.save();
  ctx.rotate(-pose.angle);
  ctx.translate(7, 12);
  ctx.rotate(pose.angle);
  ctx.fillStyle = "rgba(36, 28, 22, 0.22)";
  tracePushHand(ctx);
  ctx.fill();
  ctx.restore();

  const skin = ctx.createLinearGradient(-36, -78, 40, 70);
  skin.addColorStop(0, "#f7d7bd");
  skin.addColorStop(0.42, "#e7b48f");
  skin.addColorStop(1, "#c98462");
  ctx.fillStyle = skin;
  tracePushHand(ctx);
  ctx.fill();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = "#6a4032";
  ctx.lineWidth = 2.6;
  tracePushHand(ctx);
  ctx.stroke();

  ctx.fillStyle = "rgba(255, 236, 220, 0.55)";
  nail(ctx, -16, -60, 7, 8, -0.15);
  nail(ctx, 4, -70, 8, 9, 0.04);
  nail(ctx, 22, -50, 7, 8, 0.2);
  nail(ctx, 36, -30, 6, 7, 0.35);

  ctx.fillStyle = "#4a3b34";
  traceCuff(ctx);
  ctx.fill();
  ctx.strokeStyle = "#2c241e";
  ctx.lineWidth = 2.2;
  traceCuff(ctx);
  ctx.stroke();
  ctx.restore();
}

/** 右手手背朝上，手指指向本地坐标的正上方，拇指在左侧。腕部接到袖口里。 */
function tracePushHand(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(-18, 58);
  ctx.bezierCurveTo(-34, 48, -36, 28, -30, 12);
  ctx.bezierCurveTo(-34, 10, -54, 16, -60, 4);
  ctx.bezierCurveTo(-66, -8, -52, -16, -36, -2);
  ctx.bezierCurveTo(-30, 4, -28, 6, -26, 2);
  ctx.bezierCurveTo(-28, -16, -26, -40, -22, -58);
  ctx.bezierCurveTo(-20, -70, -8, -72, -8, -56);
  ctx.bezierCurveTo(-8, -40, -6, -24, -4, -18);
  ctx.bezierCurveTo(-4, -32, -2, -52, 2, -68);
  ctx.bezierCurveTo(5, -82, 16, -80, 16, -64);
  ctx.bezierCurveTo(16, -46, 14, -28, 14, -16);
  ctx.bezierCurveTo(16, -28, 20, -44, 24, -54);
  ctx.bezierCurveTo(28, -66, 38, -62, 36, -48);
  ctx.bezierCurveTo(34, -34, 30, -18, 28, -8);
  ctx.bezierCurveTo(32, -16, 38, -26, 42, -34);
  ctx.bezierCurveTo(48, -44, 54, -36, 50, -24);
  ctx.bezierCurveTo(46, -12, 40, 4, 38, 14);
  ctx.bezierCurveTo(40, 32, 32, 50, 22, 62);
  ctx.lineTo(-14, 64);
  ctx.closePath();
}

function traceCuff(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(-22, 50);
  ctx.lineTo(24, 48);
  ctx.bezierCurveTo(30, 60, 26, 86, 16, 92);
  ctx.lineTo(-16, 94);
  ctx.bezierCurveTo(-28, 86, -30, 64, -22, 50);
  ctx.closePath();
}

function nail(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rotation: number,
): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
  ctx.fill();
}
