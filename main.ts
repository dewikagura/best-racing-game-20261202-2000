// Sunset Hook — the hand-in program (Node 22, standard library only).
// It copies game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json, the summary the judge reads, with the vendored make.fun
// library. Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for
// /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The program runs twice in the grader and both runs must write the same bytes,
// so it does nothing time- or randomness-dependent: a plain copy plus the dossier.
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps, as the kit's gate.json states them: the dossier text cap is
// the only one that shapes bytes; the rest refuse an entry the scorer would
// refuse anyway (more than 4 screenshots, one over 256 KiB, more than 993 files
// in game/ or 48 MiB of game files, a path under game/ over 1000 bytes).
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('dossier written to', join(out, 'dossier.json'));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; list every one so the maker can
  // fix them all in one pass, then fail the run.
  for (const line of listRefusals(out)) console.error(line);
  process.exitCode = 1;
}

// Every refusal buildDossier would make of the copied tree, one line each:
// a cap with the path over it and what was measured, or another rule a file breaks.
function listRefusals(dir) {
  const found = [];
  const fmt = (v) => v.toLocaleString('en-US');

  const walk = (path, rel) => {
    let entries;
    try {
      entries = readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${rel || '.'} cannot be listed`);
      return { files: 0, bytes: 0 };
    }
    let files = 0;
    let bytes = 0;
    for (const entry of entries) {
      const child = join(path, entry.name);
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        const sub = walk(child, childRel);
        files += sub.files;
        bytes += sub.bytes;
      } else if (entry.isFile()) {
        files += 1;
        const size = lstatSync(child).size;
        bytes += size;
        if (new TextEncoder().encode(childRel).length > caps.game_path_max_bytes) {
          found.push(`dossier cap: ${childRel} path is over ${fmt(caps.game_path_max_bytes)} bytes`);
        }
      }
    }
    return { files, bytes };
  };

  const game = walk(join(dir, 'game'), 'game');
  if (game.files > caps.game_max_files) {
    found.push(`dossier cap: game/ has ${fmt(game.files)} files, over ${fmt(caps.game_max_files)}`);
  }
  if (game.bytes > caps.game_max_bytes) {
    found.push(`dossier cap: game/ is ${fmt(game.bytes)} bytes, over ${fmt(caps.game_max_bytes)}`);
  }
  const indexHtml = join(dir, 'game', 'index.html');
  if (existsSync(indexHtml) && lstatSync(indexHtml).size > 1048576) {
    found.push('dossier cap: game/index.html is over 1 MiB');
  }

  let shots = [];
  try {
    shots = readdirSync(join(dir, 'screenshots'), { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name);
  } catch {
    found.push('dossier: screenshots/ cannot be listed');
  }
  if (shots.length > caps.screenshots.max) {
    found.push(`dossier cap: ${shots.length} screenshots, over ${caps.screenshots.max}`);
  }
  for (const name of shots) {
    const file = join(dir, 'screenshots', name);
    const size = lstatSync(file).size;
    if (size > caps.screenshots.max_bytes) {
      found.push(`dossier cap: screenshots/${name} is ${fmt(size)} bytes, over ${fmt(caps.screenshots.max_bytes)}`);
    }
    const head = readFileSync(file).subarray(0, 8);
    const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) found.push(`dossier: screenshots/${name} is neither PNG nor JPEG`);
  }
  if (found.length === 0) found.push('dossier: buildDossier refused the entry, but no cap breach was found above');
  return found;
}
