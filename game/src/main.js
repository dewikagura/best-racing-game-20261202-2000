// Boot and the one loop: input is read every frame, the race advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. Four screens: title, racing, paused, results.
// ?seed=N fixes the race. ?shot=start|play|end|overtake (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { STEP, BEST_KEY, TOTAL_LAPS } from './config.js';
import { createRandom } from './random.js';
import { createTrack } from './track.js';
import { createRace, stepRace, PHASE_RACING, PHASE_COUNTDOWN } from './race.js';
import { createInput, ACTION_CONFIRM, ACTION_PAUSE, ACTION_MUTE, ACTION_RESTART } from './input.js';
import { createRenderer, SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSED, SCREEN_RESULTS } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const rng = createRandom(seed);
const track = createTrack();
const race = createRace(track, rng);
const renderer = createRenderer(canvas, track, createRandom(seed + 7));

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

// The shot scenes run the real race forward; wait for the illustrations to
// load before painting, or the screenshots would catch grey fallback cars.
function runShot(name) {
  const scene = stageShot(name, race);
  let painted = 0;
  function paint() {
    renderer.draw(race, scene.screen, scene.bestMs, race.time);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  function waitForArt() {
    if (renderer.spritesReady || painted > 0) {
      requestAnimationFrame(paint);
      return;
    }
    setTimeout(waitForArt, 50);
  }
  waitForArt();
}

function runGame() {
  const input = createInput(canvas);
  const audio = createAudio();
  let screen = SCREEN_TITLE;
  let bestMs = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastCountBeep = 4;

  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    const fresh = createRace(track, createRandom(seed));
    // Swap the fresh race's state into the live one (same object identity
    // the renderer already holds).
    Object.keys(fresh).forEach((k) => {
      race[k] = fresh[k];
    });
    race.phase = PHASE_COUNTDOWN;
    race.countdown = 3.0;
    race.time = 0;
    screen = SCREEN_PLAY;
    lastCountBeep = 4;
    announce('Racing. Three laps, four cars. First to the flag wins.');
  }

  function finishRace() {
    screen = SCREEN_RESULTS;
    const player = race.cars.find((c) => c.driver.player);
    const totalMs = Math.round((player.finishTime ?? race.time) * 1000);
    if ((!bestMs || totalMs < bestMs) && player.finishTime) {
      bestMs = totalMs;
      saveBest(bestMs);
    }
    const place = race.results?.find((r) => r.name === 'COMET')?.place ?? 4;
    announce(`Finished ${place} of 4. Total time ${player.finishTime?.toFixed(1) ?? '—'} seconds.`);
  }

  function handleEvents(events) {
    for (const e of events) {
      if (e.type === 'go') {
        audio.go();
        renderer.showBanner('GO!', 'First to the flag after 3 laps wins', 1.6, '#7CFC00', race.time);
      } else if (e.type === 'lap' && e.car === 'COMET') {
        audio.checkpoint();
        if (e.lap === TOTAL_LAPS - 1) {
          renderer.showBanner('FINAL LAP!', 'One more lap — hold the flag', 2.2, '#FFD23F', race.time);
        } else {
          renderer.showBanner(`LAP ${e.lap + 1}`, `Lap time ${e.time.toFixed(2)} s`, 1.4, '#FFFFFF', race.time);
        }
      } else if (e.type === 'overtake') {
        audio.overtake();
        renderer.showBanner(`OVERTAKE! P${e.to}`, 'You passed a rival', 1.4, '#7CFC00', race.time);
      } else if (e.type === 'boost' && e.car === 'COMET') {
        audio.boost();
      } else if (e.type === 'wall' && e.car === 'COMET') {
        const p = race.cars.find((c) => c.driver.player);
        renderer.spawnParticles(p.state.x, p.state.y, 10, '#FFD23F', 120);
      } else if (e.type === 'finish' && e.car === 'COMET') {
        audio.finish(race.results?.[0]?.name === 'COMET');
      } else if (e.type === 'results') {
        finishRace();
      }
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      audio.setMuted(!audio.isMuted());
    }
    if (actions & ACTION_CONFIRM) {
      audio.unlock();
      if (screen === SCREEN_TITLE || screen === SCREEN_RESULTS) startRace();
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Racing.');
      }
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_RESULTS)) {
      startRace();
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      // The title shows the cars on the starting grid; the race starts on input.
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    const player = race.cars.find((c) => c.driver.player);
    const events = stepRace(race, input.direction());
    handleEvents(events);
    // Countdown beeps.
    if (race.phase === PHASE_COUNTDOWN) {
      const n = Math.ceil(race.countdown);
      if (n < lastCountBeep && n > 0) {
        lastCountBeep = n;
        audio.countBeep(false);
      }
    }
    // Engine hum follows the player's speed.
    audio.engine(Math.min(1, (player.state.speed ?? 0) / 400), race.phase === PHASE_RACING);
    renderer.stepParticles(STEP);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
      step();
      accumulator -= STEP;
    }
    if (screen === SCREEN_PAUSED || screen === SCREEN_RESULTS) accumulator = 0;
    renderer.draw(race, screen, bestMs, race.time);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Sunset Hook. Press Space or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
