// The autopilot — the R65 racing line + R93 DRAG-M10 braking, in the small.
// It steers at a lookahead point (Ld = 55 + 0.12 * speed), takes the corner
// speed the curvature annotation allows (times the 0.90 safety), and starts
// braking exactly when the drag distance says it must. The same function drives
// all three AI rivals and the player in ?shot= scenes, so the screenshots show
// the real race, not a staged pose.
import { PILOT } from './config.js';
import { vAllow } from './track.js';
import { dragDist, brakeDist } from './physics.js';

function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export function autopilotInput(track, car, maxSpeed) {
  const speed = car.speed ?? 0;
  const step = track.spacing;
  const lookahead = PILOT.lookaheadBase + PILOT.lookaheadSpeed * speed;
  const lookIdx = (car.trackIndex + Math.round(lookahead / step)) % track.count;
  const target = track.samples[lookIdx];
  const desired = Math.atan2(target.y - car.y, target.x - car.x);
  const diff = wrapAngle(desired - car.angle);

  // Corner speed here and at the lookahead point, with the safety factor.
  const vHere = vAllow(track.radiusAt[car.trackIndex]) * PILOT.safety;

  // DRAG-M10, measured the right way: scan the road ahead for the slowest
  // corner and brake when the drag distance to it is shorter than the road
  // left to it. (Comparing against the lookahead distance instead deadlocks:
  // at full speed the lookahead is always ~103 px, longer than the ~67 px
  // braking distance, so the car never brakes at all.)
  let vMin = Infinity;
  let dMin = 0;
  for (let d = 0; d <= 420; d += 30) {
    const idx = (car.trackIndex + Math.round(d / step)) % track.count;
    const v = vAllow(track.radiusAt[idx]) * PILOT.safety;
    if (v < vMin) {
      vMin = v;
      dMin = d;
    }
  }
  const needBrake =
    (speed > vMin && dMin < dragDist(speed, vMin) + 10) ||
    speed > vHere * 1.05 ||
    (Math.abs(diff) > PILOT.brakeAngle && speed > PILOT.brakeSpeed * maxSpeed);

  // R63 wedge recovery: nearly stopped and facing the wrong way — back up.
  // Brake becomes reverse thrust below 10 px/s. While reversing, the nose
  // rotates the OPPOSITE way for the same steering input (the yaw rate flips
  // sign with the velocity), so the steering command is inverted here: the
  // autopilot steers the NOSE toward the target, and the wheels follow.
  if (speed < 20 && Math.abs(diff) > 1.0) {
    return {
      accelerate: false,
      brake: true,
      left: diff > PILOT.steerDead,
      right: diff < -PILOT.steerDead,
      _vTarget: Math.min(vMin, vHere),
      _diff: diff,
    };
  }

  return {
    accelerate: Math.abs(diff) < PILOT.gasAngle && !needBrake,
    // R64 rule (a): gas stays on while turning unless the brake law says brake.
    // When the brake law fires we brake; we never coast into a corner.
    brake: needBrake,
    left: diff < -PILOT.steerDead,
    right: diff > PILOT.steerDead,
    _vTarget: Math.min(vMin, vHere),
    _diff: diff,
  };
}

// Rubber-band (R62): only maxSpeed, from the gap in seconds to the player.
// Positive gap = this car is behind the player. Returns a multiplier.
export function rubberBandMultiplier(gapSeconds, playerGapAhead) {
  let mult = 1;
  if (gapSeconds > 0) mult += Math.min(gapSeconds * 0.03, 0.12);
  else mult += Math.max(gapSeconds * 0.06, -0.24);
  // Pace-match: an AI far ahead of the player cruises at 90% of the player's pace.
  if (playerGapAhead !== undefined && playerGapAhead > 3.5) {
    mult = Math.min(mult, 0.9);
  }
  return Math.max(mult, 0.3);
}

export { wrapAngle, brakeDist };
