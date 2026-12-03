/**
 * 原创的黑色签字笔。笔尖落在路径当前点上，笔杆从笔尖向右下方倾斜，像右手握着在写。
 * 不跟着笔画的切线转，也不立成从上到下。
 * 形状是本文件里画的，不是商业白板的笔刷、手型或照片。
 */

/**
 * 笔杆画在竖直向上的本地坐标里。旋转后笔尖在左上，笔杆向右下方倾斜约 45°。
 */
export const WRITING_TILT = Math.PI * 3 / 4;

export function markerTilt(): number {
  return WRITING_TILT;
}

export function drawFeltMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  alpha: number,
  lift: number,
  viewWidth: number,
  style: "marker" | "fountain" = "marker",
): void {
  if (alpha <= 0.02) return;
  const scale = Math.min(2.2, Math.max(0.95, viewWidth / 860));
  const tilt = markerTilt();
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);
  ctx.translate(0, -lift * 58);
  ctx.globalAlpha *= alpha;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  ctx.save();
  ctx.translate(4, 6);
  ctx.globalAlpha *= 0.2;
  ctx.fillStyle = "#3a2c22";
  ctx.beginPath();
  ctx.ellipse(0, -70, 11, 58, 0.02, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawCap(ctx);
  drawBarrel(ctx);
  if (style === "fountain") {
    ctx.fillStyle = "#c8ccd0";
    ctx.beginPath();
    ctx.moveTo(-5, -19);
    ctx.lineTo(-4, -10);
    ctx.lineTo(0, 0);
    ctx.lineTo(4, -10);
    ctx.lineTo(5, -19);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#565d64";
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(0, -2); ctx.stroke();
  } else {
    drawNib(ctx);
  }
  ctx.restore();
}

function drawCap(ctx: CanvasRenderingContext2D): void {
  const cap = ctx.createLinearGradient(-8.6, 0, 8.6, 0);
  cap.addColorStop(0, "#2c2c2c");
  cap.addColorStop(0.22, "#5c5c5c");
  cap.addColorStop(0.42, "#1a1a1a");
  cap.addColorStop(1, "#070707");
  ctx.fillStyle = cap;
  traceRoundRect(ctx, -8.6, -154, 17.2, 48, 7.6);
  ctx.fill();
  ctx.fillStyle = "#4a4a4a";
  ctx.fillRect(-8.6, -110, 17.2, 3);
  ctx.fillStyle = "#d0d0d0";
  traceRoundRect(ctx, 6.6, -148, 2.2, 28, 1);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.fillRect(6.9, -144, 0.7, 16);
}

function drawBarrel(ctx: CanvasRenderingContext2D): void {
  const body = ctx.createLinearGradient(-8.2, 0, 8.2, 0);
  body.addColorStop(0, "#343434");
  body.addColorStop(0.24, "#6d6d6d");
  body.addColorStop(0.46, "#262626");
  body.addColorStop(1, "#0c0c0c");
  ctx.fillStyle = body;
  traceRoundRect(ctx, -8, -112, 16, 90, 7.4);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  traceRoundRect(ctx, -5.4, -104, 2.4, 68, 1.2);
  ctx.fill();

  ctx.fillStyle = "#f3f0ea";
  traceRoundRect(ctx, -6.4, -26.5, 12.8, 8.2, 1.8);
  ctx.fill();
  ctx.fillStyle = "#b9b4ac";
  ctx.fillRect(-6.4, -19.6, 12.8, 1.2);
}

function drawNib(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(-4.6, -17);
  ctx.quadraticCurveTo(-3.6, -7, -1.7, -2.4);
  ctx.quadraticCurveTo(0, 0.8, 1.7, -2.4);
  ctx.quadraticCurveTo(3.6, -7, 4.6, -17);
  ctx.quadraticCurveTo(0, -19.4, -4.6, -17);
  ctx.closePath();
  const felt = ctx.createLinearGradient(-5, 0, 5, -16);
  felt.addColorStop(0, "#161311");
  felt.addColorStop(0.42, "#3c342e");
  felt.addColorStop(1, "#0e0c0b");
  ctx.fillStyle = felt;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-0.6, -1.4);
  ctx.quadraticCurveTo(0.15, -8, 0.55, -15.5);
  ctx.lineTo(-0.45, -15.5);
  ctx.closePath();
  ctx.fillStyle = "rgba(255,255,255,0.2)";
  ctx.fill();
}

function traceRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
