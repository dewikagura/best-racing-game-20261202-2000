// Car physics — the R48 core, verbatim in behaviour: exponential drag,
// speed-proportional steering, drift as lateral grip; plus the R63 wedge fix
// (steering minimum 0.25 while throttle is down, reverse gear at 140 px/s with
// steering flipped while reversing). One function, no DOM, so Node can race it.
import { CAR } from './config.js';

// DRAG-M10 (R93-A): distance a car coasts from v down to vt under drag 0.8.
// brakeDist(v) = dragDist(v, 0) + 10. Used by the autopilot, never by the player.
export function dragDist(v, vt) {
  const d = CAR.drag;
  const vv = Math.max(v, vt);
  if (vv <= vt) return 0;
  return (vv - vt) / d - 1875 * Math.log((1200 + d * vv) / (1200 + d * vt));
}
export function brakeDist(v) {
  return dragDist(v, 0) + 10;
}

export function createCarState(x, y, angle) {
  return {
    x, y, angle,
    vx: 0, vy: 0, speed: 0, drift: 0,
    r: CAR.radius,
    trackIndex: 0,
    boostUntil: 0,
    boostCooldownUntil: 0,
    wallHits: 0,
  };
}

export function updateCar(car, input, dt, maxSpeed, now) {
  const accel = CAR.accel * (car.boostUntil > now ? 1.9 : 1);
  const gas = input.accelerate ? 1 : 0;
  const brake = input.brake ? 1 : 0;
  const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const speed = Math.hypot(car.vx, car.vy);
  const forward = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
  const reversing = forward < -1;

  if (gas) {
    car.vx += Math.cos(car.angle) * accel * dt;
    car.vy += Math.sin(car.angle) * accel * dt;
  }
  if (brake) {
    if (speed > 10) {
      // Braking scrubs speed along the velocity vector, forward or reverse.
      const dec = Math.min(CAR.brake * dt, speed);
      car.vx -= (car.vx / speed) * dec;
      car.vy -= (car.vy / speed) * dec;
    } else {
      // R63 reverse gear: from a near-standstill, brake becomes reverse.
      car.vx -= Math.cos(car.angle) * accel * 0.7 * dt;
      car.vy -= Math.sin(car.angle) * accel * 0.7 * dt;
    }
  }

  // Steering: proportional to speed, floored at 0.25 while the throttle is
  // down (R63 wedge fix — a stopped car facing a wall can still turn out),
  // and flipped while reversing so the wheel feels the same.
  const speedRatio = Math.min(Math.abs(forward) / maxSpeed, 1);
  const steerAuthority = gas ? Math.max(speedRatio, CAR.steerMin) : speedRatio;
  const steerSign = reversing ? -1 : 1;
  car.angle += steer * steerSign * CAR.steer * steerAuthority * dt;

  // Split velocity into forward and lateral parts; drift eats lateral grip.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  let fwd = car.vx * fx + car.vy * fy;
  let latX = car.vx - fx * fwd;
  let latY = car.vy - fy * fwd;

  const drifting = steer !== 0 && speedRatio > 0.4;
  if (drifting) car.drift = Math.min(1, (car.drift ?? 0) + speedRatio * dt * 3);
  else car.drift = Math.max(0, (car.drift ?? 0) - CAR.gripRecover * dt);

  const grip = Math.min(1, CAR.gripRecover * dt) * (1 - CAR.drift * (car.drift ?? 0));
  latX *= 1 - grip;
  latY *= 1 - grip;

  // Exponential drag on both components.
  const fr = Math.exp(-CAR.drag * dt);
  fwd *= fr;
  latX *= fr;
  latY *= fr;

  car.vx = fx * fwd + latX;
  car.vy = fy * fwd + latY;

  // Speed cap: forward cap, reverse cap 140.
  const capped = Math.hypot(car.vx, car.vy);
  const fwdNow = car.vx * fx + car.vy * fy;
  if (fwdNow > maxSpeed && capped > 0) {
    const keep = Math.min(capped, maxSpeed);
    car.vx = (car.vx / capped) * keep;
    car.vy = (car.vy / capped) * keep;
  } else if (fwdNow < -CAR.reverseMax && capped > 0) {
    const keep = Math.min(capped, CAR.reverseMax);
    car.vx = (car.vx / capped) * keep;
    car.vy = (car.vy / capped) * keep;
  }

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
  return car;
}
