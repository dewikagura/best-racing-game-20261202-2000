// The circuit: a closed Catmull-Rom spline through the 10 waypoints, sampled densely
// so the game can ask "where is the road here?" anywhere. Curvature is annotated the
// R65 way (circle through samples +-chordPx) and drives the speed law; the corridor
// check is distance-to-centreline, which is the R64 rule "clamp distance-to-WALL,
// not to centreline" applied to a ribbon track.
import { TRACK } from './config.js';

// Centripetal Catmull-Rom: parametrised by sqrt(distance), so a sharp corner
// rounds over a wide arc instead of pinching into a cusp the way uniform
// Catmull-Rom does. The hook and chicane keep their shape; the radius at the
// apex grows to something the car can actually turn through (R >= ~56).
function catmullRomPoint(p0, p1, p2, p3, t) {
  const d01 = Math.max(Math.hypot(p1.x - p0.x, p1.y - p0.y) ** 0.5, 1e-6);
  const d12 = Math.max(Math.hypot(p2.x - p1.x, p2.y - p1.y) ** 0.5, 1e-6);
  const d23 = Math.max(Math.hypot(p3.x - p2.x, p3.y - p2.y) ** 0.5, 1e-6);
  const t0 = 0;
  const t1 = t0 + d01;
  const t2 = t1 + d12;
  const t3 = t2 + d23;
  const tt = t1 + t * (t2 - t1);
  const lerp = (a, b, ta, tb) => {
    const f = (tt - ta) / (tb - ta);
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  };
  const a1 = lerp(p0, p1, t0, t1);
  const a2 = lerp(p1, p2, t1, t2);
  const a3 = lerp(p2, p3, t2, t3);
  const b1 = lerp(a1, a2, t0, t2);
  const b2 = lerp(a2, a3, t1, t3);
  return lerp(b1, b2, t1, t2);
}

export function createTrack() {
  const pts = TRACK.waypoints;
  const n = pts.length;
  // Dense samples: 48 per segment, ~480 points around the loop.
  const samples = [];
  const per = 48;
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let k = 0; k < per; k += 1) {
      samples.push(catmullRomPoint(p0, p1, p2, p3, k / per));
    }
  }
  const count = samples.length;
  // Arc lengths, so checkpoints and lookahead use real road distance.
  const arc = new Array(count + 1).fill(0);
  for (let i = 1; i <= count; i += 1) {
    const a = samples[i - 1];
    const b = samples[i % count];
    arc[i] = arc[i - 1] + Math.hypot(b.x - a.x, b.y - a.y);
  }
  const totalLength = arc[count];
  const spacing = totalLength / count;
  // Curvature annotation from LOCAL curvature (heading change per sample,
  // curvature averaged over +-3 samples). Windowed measures both lie on this
  // track: the +-128 px chord reads the start corner as R=370-643 (true local
  // R ~270 but the slide still throws the car wide), and the +-65 px heading
  // window reads minR 103.8 while the hook's true local radius is 35-51.
  // Local curvature is what the car actually has to turn through.
  const heading = new Array(count);
  for (let i = 0; i < count; i += 1) {
    heading[i] = Math.atan2(
      samples[(i + 1) % count].y - samples[i].y,
      samples[(i + 1) % count].x - samples[i].x,
    );
  }
  const wrapAngle = (a) => {
    while (a > Math.PI) a -= 2 * Math.PI;
    while (a < -Math.PI) a += 2 * Math.PI;
    return a;
  };
  const radiusAt = new Array(count);
  let minRadius = Infinity;
  for (let i = 0; i < count; i += 1) {
    let kappa = 0;
    for (let j = -3; j <= 3; j += 1) {
      const idx = (i + j + count) % count;
      const prev = (idx - 1 + count) % count;
      kappa += Math.abs(wrapAngle(heading[idx] - heading[prev])) / spacing;
    }
    kappa /= 7;
    const r = kappa < 1e-9 ? Infinity : 1 / kappa;
    radiusAt[i] = Math.min(Math.max(r, 25), 600);
    if (radiusAt[i] < minRadius) minRadius = radiusAt[i];
  }
  // Checkpoints: evenly spaced by arc length, radius 42.
  const checkpoints = [];
  for (let c = 0; c < TRACK.checkpoints; c += 1) {
    const target = (c / TRACK.checkpoints) * totalLength;
    let lo = 0;
    let hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arc[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    const idx = Math.min(lo, count - 1);
    checkpoints.push({ x: samples[idx].x, y: samples[idx].y, radius: 42, index: idx });
  }
  // Start line: the first checkpoint's neighbourhood on the main straight.
  const start = samples[0];
  const ahead = samples[8 % count];
  const startAngle = Math.atan2(ahead.y - start.y, ahead.x - start.x);

  function sampleAtArc(distance) {
    const d = ((distance % totalLength) + totalLength) % totalLength;
    let lo = 0;
    let hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arc[mid] < d) lo = mid + 1;
      else hi = mid;
    }
    return samples[Math.min(lo, count - 1)];
  }

  function nearestIndex(x, y, hint) {
    // Local search around the last known sample; full scan only to recover.
    // The window is deliberately narrow (±24 samples ≈ ±145 px of road): the
    // chicane legs run ~132 px apart, and a wide window would snap the car
    // onto the neighbouring leg and shove it through the wrong wall.
    const window = 24;
    let best = hint ?? 0;
    let bestD = Infinity;
    const scan = (from, to) => {
      for (let i = from; i < to; i += 1) {
        const s = samples[((i % count) + count) % count];
        const dx = x - s.x;
        const dy = y - s.y;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = ((i % count) + count) % count;
        }
      }
    };
    if (hint === undefined || hint === null) {
      scan(0, count);
    } else {
      scan(hint - window, hint + window);
      // If the local window looks bad (car teleported or lost), rescan fully.
      if (bestD > (TRACK.halfWidth + 40) * (TRACK.halfWidth + 40)) {
        scan(0, count);
      }
    }
    return { index: best, dist: Math.sqrt(bestD) };
  }

  // Minimum clearance between non-adjacent parts of the road (chicane safety).
  function minSelfClearance() {
    let min = Infinity;
    let pair = null;
    for (let i = 0; i < count; i += 6) {
      for (let j = i + 60; j < count; j += 6) {
        if (count - (j - i) < 60) continue; // neighbours along the loop
        const d = Math.hypot(samples[i].x - samples[j].x, samples[i].y - samples[j].y);
        if (d < min) {
          min = d;
          pair = [i, j];
        }
      }
    }
    return { min, pair };
  }

  return {
    samples,
    count,
    arc,
    totalLength,
    spacing,
    radiusAt,
    minRadius,
    checkpoints,
    start: { x: start.x, y: start.y, angle: startAngle },
    sampleAtArc,
    nearestIndex,
    minSelfClearance,
  };
}

// Speed the corner allows (R68, exact prompt form): full speed on a gentle
// bend, then 0.72 * R, never below 30 px/s.
export function vAllow(radius) {
  if (radius >= 125) return 400;
  return Math.max(30, 0.8 * radius * 0.9);
}

// Corridor wall: push a car back inside the ribbon and bounce it the R48 way
// (restitution 0.2, tangential drag x0.7). Returns true on a hit.
export function resolveCorridor(track, car) {
  const near = track.nearestIndex(car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  const limit = TRACK.halfWidth - (car.r ?? 12);
  if (near.dist <= limit) return false;
  const s = track.samples[near.index];
  let nx = car.x - s.x;
  let ny = car.y - s.y;
  const d = Math.hypot(nx, ny) || 1;
  nx /= d;
  ny /= d;
  const pen = near.dist - limit;
  car.x -= nx * pen;
  car.y -= ny * pen;
  const vn = car.vx * nx + car.vy * ny;
  if (vn > 0) {
    const e = 0.2;
    car.vx -= (1 + e) * vn * nx;
    car.vy -= (1 + e) * vn * ny;
    car.vx *= 0.7;
    car.vy *= 0.7;
    car.speed = Math.hypot(car.vx, car.vy);
  }
  return true;
}
