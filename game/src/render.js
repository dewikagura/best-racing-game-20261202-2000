// The renderer: everything the player sees, painted on one 1280x720 canvas.
// The road is drawn from the track's own samples (kerbs, asphalt, centre line,
// chequered start), the cars are the generated illustrations, the HUD keeps to
// the four corners so the road stays clear. No text is ever drawn over the road.
import { VIEW, TOTAL_LAPS, BOOST_PADS, DRIVERS, HUD, TITLE, SUBTITLE } from './config.js';
import { formatTime, ordinal, PHASE_COUNTDOWN, PHASE_FINISHED } from './race.js';

const ASPHALT = '#3B404B';
const KERB_RED = '#D84040';
const KERB_WHITE = '#F2EFE6';
const GRASS = '#69A84F';
const GRASS_DARK = '#5E9847';
const SAND = '#E6C87E';
const SEA = '#2E9BC6';

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, (n >> 16) + amount));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, (n & 0xff) + amount));
  return `rgb(${r},${g},${b})`;
}

export function createRenderer(canvas, track, rng) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;

  // --- Generated illustrations (real art, not code-drawn shapes) ---
  const sprites = {};
  const spriteReady = {};
  for (const d of DRIVERS) {
    const img = new Image();
    img.src = `./assets/${d.sprite}`;
    img.onload = () => { spriteReady[d.name] = true; };
    img.onerror = () => { spriteReady[d.name] = false; };
    sprites[d.name] = img;
  }
  const titleArt = new Image();
  let titleReady = false;
  titleArt.src = './assets/title.jpg';
  titleArt.onload = () => { titleReady = true; };

  // --- Dressing, placed once from the seed: palms and the grandstand sit
  // OUTSIDE the ribbon (never on it, never floating over the road) ---
  const palms = [];
  for (let i = 0; i < 46; i += 1) {
    const x = rng.range(30, VIEW.width - 30);
    const y = rng.range(30, VIEW.height - 30);
    const near = track.nearestIndex(x, y, null);
    if (near.dist < 105) continue; // keep off the road and its kerbs
    if (x > 1160) continue; // the beach keeps its own open sand
    palms.push({ x, y, s: rng.range(0.8, 1.3), lean: rng.range(-0.2, 0.2) });
  }
  const particles = [];
  let banner = null; // {text, sub, until, color}

  function showBanner(text, sub, seconds, color, now) {
    banner = { text, sub: sub || '', until: (now || 0) + seconds, color: color || '#FFFFFF' };
  }

  function spawnParticles(x, y, count, color, speed) {
    for (let i = 0; i < count; i += 1) {
      const a = rng.next() * Math.PI * 2;
      const v = rng.range(speed * 0.3, speed);
      particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: rng.range(0.4, 1.1),
        maxLife: 1.1,
        color,
        size: rng.range(2, 5),
      });
    }
    if (particles.length > 400) particles.splice(0, particles.length - 400);
  }

  function stepParticles(dt) {
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.98;
      p.vy *= 0.98;
      p.life -= dt;
    }
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      if (particles[i].life <= 0) particles.splice(i, 1);
    }
  }

  function drawBackground() {
    // Grass with mow stripes, sand on the east beach, sea at the far edge.
    ctx.fillStyle = GRASS;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.fillStyle = GRASS_DARK;
    for (let y = 0; y < VIEW.height; y += 96) {
      if ((y / 96) % 2 === 0) ctx.fillRect(0, y, VIEW.width, 48);
    }
    ctx.fillStyle = SAND;
    ctx.beginPath();
    ctx.moveTo(1150, 0);
    ctx.bezierCurveTo(1180, 180, 1160, 420, 1190, 560);
    ctx.bezierCurveTo(1200, 640, 1210, 680, 1215, 720);
    ctx.lineTo(VIEW.width, VIEW.height);
    ctx.lineTo(VIEW.width, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = SEA;
    ctx.fillRect(1246, 0, 34, VIEW.height);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    for (let y = 20; y < VIEW.height; y += 64) {
      ctx.beginPath();
      ctx.moveTo(1246, y);
      ctx.quadraticCurveTo(1262, y + 10, 1280, y + 4);
      ctx.stroke();
    }
    // Grandstand along the main straight (south side, off the road).
    ctx.fillStyle = '#2F3542';
    ctx.fillRect(300, 668, 620, 34);
    ctx.fillStyle = '#E8632C';
    ctx.fillRect(300, 664, 620, 8);
    for (let x = 312; x < 910; x += 14) {
      ctx.fillStyle = ['#FFFFFF', '#FFD23F', '#4FC3F7', '#FF6B6B'][Math.floor(x / 14) % 4];
      ctx.beginPath();
      ctx.arc(x, 682, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Label at the stand's right end: the speed panel covers the middle, the
    // controls hint runs along the bottom-left, and black text on the dark
    // stand is unreadable — so it is white, at the right end.
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SUNSET HOOK GRANDSTAND', 855, 700);
  }

  function drawPalm(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.lean);
    ctx.strokeStyle = '#7A5230';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -14 * p.s);
    ctx.stroke();
    ctx.strokeStyle = '#3E8E41';
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, -14 * p.s);
      ctx.quadraticCurveTo(Math.cos(a) * 12 * p.s, -18 * p.s + Math.sin(a) * 5, Math.cos(a) * 17 * p.s, -10 * p.s + Math.sin(a) * 7);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTrack() {
    const s = track.samples;
    const n = track.count;
    // Kerbs: alternating red/white ribbon wider than the asphalt.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const kerbStep = 7; // samples per kerb block
    for (let i = 0; i < n; i += kerbStep) {
      ctx.strokeStyle = (Math.floor(i / kerbStep) % 2 === 0) ? KERB_RED : KERB_WHITE;
      ctx.lineWidth = 128;
      ctx.beginPath();
      ctx.moveTo(s[i].x, s[i].y);
      for (let k = 1; k <= kerbStep; k += 1) {
        const p = s[(i + k) % n];
        ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    // Asphalt.
    ctx.strokeStyle = ASPHALT;
    ctx.lineWidth = 120;
    ctx.beginPath();
    ctx.moveTo(s[0].x, s[0].y);
    for (let i = 1; i <= n; i += 1) ctx.lineTo(s[i % n].x, s[i % n].y);
    ctx.stroke();
    // Centre dashes.
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    ctx.setLineDash([22, 26]);
    ctx.beginPath();
    ctx.moveTo(s[0].x, s[0].y);
    for (let i = 1; i <= n; i += 1) ctx.lineTo(s[i % n].x, s[i % n].y);
    ctx.stroke();
    ctx.setLineDash([]);
    // Edge lines.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    // Chequered start/finish across the road at sample 0.
    const a = s[0];
    const b = s[4 % n];
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(angle);
    const cell = 15;
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#111111' : '#FFFFFF';
        ctx.fillRect(-cell, -60 + col * cell, cell, cell);
      }
    }
    ctx.restore();
    // Boost pads: cyan strips with chevrons on the two straights.
    for (const pad of BOOST_PADS) {
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(pad.angle);
      ctx.fillStyle = 'rgba(64,224,255,0.35)';
      ctx.fillRect(-pad.w / 2, -pad.h / 2, pad.w, pad.h);
      ctx.strokeStyle = '#40E0FF';
      ctx.lineWidth = 3;
      ctx.strokeRect(-pad.w / 2, -pad.h / 2, pad.w, pad.h);
      ctx.fillStyle = '#BFF3FF';
      ctx.font = 'bold 13px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BOOST', 0, 5);
      ctx.restore();
    }
  }

  function drawSkidMarks(marks) {
    ctx.save();
    ctx.strokeStyle = 'rgba(20,20,20,0.25)';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    for (const m of marks) {
      const dx = Math.cos(m.angle);
      const dy = Math.sin(m.angle);
      const px = -dy * 8;
      const py = dx * 8;
      ctx.globalAlpha = Math.min(1, m.life);
      ctx.beginPath();
      ctx.moveTo(m.x + px - dx * 10, m.y + py - dy * 10);
      ctx.lineTo(m.x + px + dx * 10, m.y + py + dy * 10);
      ctx.moveTo(m.x - px - dx * 10, m.y - py - dy * 10);
      ctx.lineTo(m.x - px + dx * 10, m.y - py + dy * 10);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCar(car, cars) {
    const st = car.state;
    const img = sprites[car.driver.name];
    ctx.save();
    ctx.translate(st.x, st.y);
    // Soft shadow under the car.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(2, 3, 16, 24, st.angle, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(st.angle + Math.PI / 2); // sprite points up; heading 0 is east
    if (img && spriteReady[car.driver.name]) {
      ctx.drawImage(img, -12, -24, 24, 48);
    } else {
      // Fallback while the illustration loads: a coloured silhouette.
      ctx.fillStyle = car.driver.color;
      ctx.beginPath();
      ctx.roundRect(-11, -22, 22, 44, 8);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 16px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(car.driver.number), 0, 6);
    }
    ctx.restore();
    // Player marker + name tag, always above the car, never on the road paint.
    if (car.driver.player) {
      ctx.save();
      ctx.translate(st.x, st.y - 34);
      ctx.fillStyle = '#FFD23F';
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.lineTo(-8, -4);
      ctx.lineTo(8, -4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    // Name tag — hidden while the car is in a pack (another car within
    // 65 px), because the tags stack into one unreadable blob on the grid
    // and in a bumper-to-bumper pack. The player arrow always stays.
    const inPack = (cars || []).some(
      (other) =>
        other !== car &&
        Math.hypot(other.state.x - st.x, other.state.y - st.y) < 65,
    );
    if (!inPack) {
      ctx.save();
      ctx.font = 'bold 11px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillText(car.driver.name, st.x + 1, st.y - 40 + 1);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(car.driver.name, st.x, st.y - 40);
      ctx.restore();
    }
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = 'rgba(10,14,22,0.72)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawHUD(race, now) {
    const player = race.cars.find((c) => c.driver.player);
    const lapShown = Math.min(player.timer.lap + 1, TOTAL_LAPS);
    // Top-left: lap + times.
    panel(16, 14, 250, 108);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFD23F';
    ctx.font = '900 34px Arial, sans-serif';
    ctx.fillText(`LAP ${lapShown}/${TOTAL_LAPS}`, 30, 52);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillText(formatTime(race.time), 30, 82);
    ctx.fillStyle = '#B8C4D4';
    ctx.font = '13px Arial, sans-serif';
    ctx.fillText(`BEST ${formatTime(player.timer.bestLap)}   LAST ${formatTime(player.timer.lastLap)}`, 30, 106);
    // Top-right: position.
    panel(1030, 14, 234, 108);
    ctx.textAlign = 'right';
    ctx.fillStyle = player.driver.color;
    ctx.font = '900 52px Arial, sans-serif';
    ctx.fillText(ordinal(player.position), 1248, 70);
    ctx.fillStyle = '#B8C4D4';
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillText(`OF 4  •  ${player.overtakes} OVERTAKE${player.overtakes === 1 ? '' : 'S'}`, 1248, 98);
    // Bottom-centre: speed + bar + boost.
    const kmh = Math.round(player.state.speed * 0.9);
    panel(500, 624, 280, 82);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 40px Arial, sans-serif';
    ctx.fillText(`${kmh}`, 640, 662);
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.fillStyle = '#B8C4D4';
    ctx.fillText('km/h', 700, 662);
    const frac = Math.min(1, player.state.speed / 400);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(520, 676, 240, 10);
    ctx.fillStyle = frac > 0.85 ? '#FF5A5A' : '#40E0FF';
    ctx.fillRect(520, 676, 240 * frac, 10);
    if (player.state.boostUntil > now) {
      ctx.fillStyle = '#40E0FF';
      ctx.font = '900 15px Arial, sans-serif';
      ctx.fillText('BOOST!', 640, 700);
    }
    // Bottom-right: minimap, 1/6 scale.
    panel(HUD.minimapX - 8, HUD.minimapY - 8, HUD.minimapW + 16, HUD.minimapH + 26);
    ctx.save();
    ctx.beginPath();
    ctx.rect(HUD.minimapX, HUD.minimapY, HUD.minimapW, HUD.minimapH);
    ctx.clip();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 5;
    ctx.beginPath();
    const s = track.samples;
    ctx.moveTo(HUD.minimapX + s[0].x / 6, HUD.minimapY + s[0].y / 6);
    for (let i = 1; i <= track.count; i += 1) {
      const p = s[i % track.count];
      ctx.lineTo(HUD.minimapX + p.x / 6, HUD.minimapY + p.y / 6);
    }
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.driver.color;
      ctx.beginPath();
      ctx.arc(HUD.minimapX + car.state.x / 6, HUD.minimapY + car.state.y / 6, car.driver.player ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#B8C4D4';
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SUNSET HOOK  •  3.6 KM', HUD.minimapX + HUD.minimapW / 2, HUD.minimapY + HUD.minimapH + 14);
    // Bottom-left: controls, small and out of the way.
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '12px Arial, sans-serif';
    ctx.fillText('Arrows / WASD drive  •  Down brakes & reverses  •  P pause  •  M mute', 16, 706);
    // Centre banner.
    if (banner && now < banner.until) {
      ctx.textAlign = 'center';
      ctx.fillStyle = banner.color;
      ctx.font = '900 44px Arial, sans-serif';
      ctx.fillText(banner.text, 640, 300);
      if (banner.sub) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 20px Arial, sans-serif';
        ctx.fillText(banner.sub, 640, 332);
      }
    }
    // Countdown lights.
    if (race.phase === PHASE_COUNTDOWN) {
      const n = Math.ceil(race.countdown);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFD23F';
      ctx.font = '900 92px Arial, sans-serif';
      ctx.fillText(n > 0 ? String(n) : 'GO!', 640, 380);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 20px Arial, sans-serif';
      ctx.fillText('GET READY — FIRST TO THE FLAG AFTER 3 LAPS WINS', 640, 420);
    }
  }

  function drawTitle(race, bestMs) {
    drawBackground();
    drawTrack();
    for (const p of palms) drawPalm(p);
    drawSkidMarks(race.skidMarks);
    for (const car of race.cars) drawCar(car, race.cars);
    // Sunset banner across the top: title, numbers, call to race.
    const grad = ctx.createLinearGradient(0, 0, 0, 190);
    grad.addColorStop(0, 'rgba(255,122,26,0.95)');
    grad.addColorStop(1, 'rgba(180,40,90,0.88)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW.width, 190);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 84px Arial, sans-serif';
    ctx.fillText(TITLE, 640, 92);
    ctx.font = 'bold 21px Arial, sans-serif';
    ctx.fillText(SUBTITLE, 640, 128);
    ctx.font = 'bold 16px Arial, sans-serif';
    ctx.fillStyle = '#FFE9A8';
    ctx.fillText('3 LAPS  •  4 CARS  •  14 CHECKPOINTS  •  2 BOOST PADS  •  RUBBER-BAND RIVALS', 640, 160);
    // Start prompt, centred on the road below the banner.
    ctx.fillStyle = 'rgba(10,14,22,0.72)';
    ctx.beginPath();
    ctx.roundRect(360, 300, 560, 96, 12);
    ctx.fill();
    ctx.fillStyle = '#FFD23F';
    ctx.font = '900 29px Arial, sans-serif';
    ctx.fillText('PRESS SPACE OR CLICK TO RACE', 640, 342);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 16px Arial, sans-serif';
    ctx.fillText('Arrows / WASD to drive  •  Down to brake & reverse  •  P to pause', 640, 374);
    if (bestMs) {
      ctx.fillStyle = '#B8C4D4';
      ctx.font = 'bold 15px Arial, sans-serif';
      ctx.fillText(`BEST RACE ${formatTime(bestMs / 1000)}`, 640, 428);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '13px Arial, sans-serif';
    ctx.fillText('You are COMET #7, starting last. Outrun TIDE, EMBER and VIOLET before the last lap.', 640, 470);
  }

  function drawResults(race) {
    // The sunset illustration behind the table, dimmed so the text reads.
    if (titleReady) {
      ctx.drawImage(titleArt, 0, 0, VIEW.width, VIEW.height);
    } else {
      ctx.fillStyle = '#1B2A4A';
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    }
    ctx.fillStyle = 'rgba(8,12,20,0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const results = race.results || [];
    const playerPlace = results.find((r) => r.name === 'COMET')?.place ?? 4;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFD23F';
    ctx.font = '900 58px Arial, sans-serif';
    ctx.fillText(playerPlace === 1 ? 'YOU WIN THE FLAG!' : `YOU FINISH ${ordinal(playerPlace).toUpperCase()}`, 640, 96);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 19px Arial, sans-serif';
    ctx.fillText('SUNSET HOOK — FINAL RESULTS  •  3 LAPS  •  4 CARS', 640, 130);
    // Table.
    const x0 = 340;
    const y0 = 180;
    const rowH = 62;
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.roundRect(x0 - 20, y0 - 44, 640, 44 + results.length * rowH + 20, 12);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#B8C4D4';
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.fillText('PLACE', x0, y0 - 16);
    ctx.fillText('DRIVER', x0 + 110, y0 - 16);
    ctx.fillText('TOTAL TIME', x0 + 320, y0 - 16);
    ctx.fillText('BEST LAP', x0 + 470, y0 - 16);
    results.forEach((r, i) => {
      const y = y0 + i * rowH;
      if (r.name === 'COMET') {
        ctx.fillStyle = 'rgba(255,210,63,0.16)';
        ctx.fillRect(x0 - 20, y - 28, 640, rowH);
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 26px Arial, sans-serif';
      ctx.fillText(ordinal(r.place), x0, y + 8);
      ctx.fillStyle = r.color;
      ctx.beginPath();
      ctx.arc(x0 + 122, y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 20px Arial, sans-serif';
      ctx.fillText(`${r.name}  #${r.number}`, x0 + 140, y + 7);
      ctx.font = '20px Arial, sans-serif';
      ctx.fillText(formatTime(r.time), x0 + 320, y + 7);
      ctx.fillText(formatTime(r.bestLap), x0 + 470, y + 7);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFD23F';
    ctx.font = '900 26px Arial, sans-serif';
    ctx.fillText('PRESS SPACE OR CLICK TO RACE AGAIN', 640, y0 + results.length * rowH + 56);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '15px Arial, sans-serif';
    ctx.fillText('Tip: hit the cyan BOOST pads and draft behind rivals on the straights.', 640, y0 + results.length * rowH + 84);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(8,12,20,0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 56px Arial, sans-serif';
    ctx.fillText('PAUSED', 640, 350);
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillText('Press P or click to keep racing', 640, 390);
  }

  return {
    get spritesReady() {
      return DRIVERS.every((d) => spriteReady[d.name]);
    },
    get titleReady() {
      return titleReady;
    },
    showBanner,
    spawnParticles,
    stepParticles(dt) {
      stepParticles(dt);
    },
    drawParticles() {
      for (const p of particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
    draw(race, screen, bestMs, now) {
      if (screen === 'title') {
        drawTitle(race, bestMs);
        return;
      }
      if (screen === 'results') {
        drawResults(race);
        return;
      }
      drawBackground();
      drawTrack();
      for (const p of palms) drawPalm(p);
      drawSkidMarks(race.skidMarks);
      this.drawParticles();
      // Slowest car first so the leader paints on top at overlaps.
      const ordered = [...race.cars].sort((a, b) => a.progress - b.progress);
      for (const car of ordered) drawCar(car, race.cars);
      drawHUD(race, now);
      if (screen === 'paused') drawPaused();
    },
  };
}

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';
