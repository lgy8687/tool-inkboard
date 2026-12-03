// Arc length drives both visible ink and nib position. Reserve part of the
// movement for lifting and travelling to the next disconnected stroke.
interface Point { x: number; y: number }
interface Stroke {
  curve: SVGPathElement;
  length: number;
  start: Point;
  end: Point;
  travel: number;
}

const cache = new WeakMap<string[], Stroke[]>();

export function strokePosition(paths: string[], progress: number) {
  let strokes = cache.get(paths);
  if (!strokes) {
    strokes = [];
    for (const d of paths) {
      const curve = document.createElementNS("http://www.w3.org/2000/svg", "path");
      curve.setAttribute("d", d);
      const length = curve.getTotalLength();
      if (!length) continue;
      const start = curve.getPointAtLength(0);
      const previous = strokes.at(-1);
      const travel = previous ? Math.hypot(start.x - previous.end.x, start.y - previous.end.y) * 0.42 : 0;
      strokes.push({ curve, length, start, end: curve.getPointAtLength(length), travel });
    }
    cache.set(paths, strokes);
  }
  const totalInk = strokes.reduce((sum, stroke) => sum + stroke.length, 0);
  let distance = progress * strokes.reduce((sum, stroke) => sum + stroke.length + stroke.travel, 0);
  let drawn = 0;
  for (const [i, stroke] of strokes.entries()) {
    if (distance < stroke.travel) {
      const t = distance / stroke.travel;
      const from = strokes[i - 1]!.end;
      return { ink: drawn / totalInk, lift: Math.sin(t * Math.PI), x: from.x + (stroke.start.x - from.x) * t, y: from.y + (stroke.start.y - from.y) * t };
    }
    distance -= stroke.travel;
    if (distance <= stroke.length) {
      const { x, y } = stroke.curve.getPointAtLength(distance);
      return { ink: (drawn + distance) / totalInk, lift: 0, x, y };
    }
    distance -= stroke.length;
    drawn += stroke.length;
  }
  return { ink: 1, lift: 0, x: strokes.at(-1)?.end.x ?? 0, y: strokes.at(-1)?.end.y ?? 0 };
}
