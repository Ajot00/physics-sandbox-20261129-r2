// Copies the static game and screenshots into a deterministic make.fun dossier.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repository = dirname(fileURLToPath(import.meta.url));
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// Writes game assets and the kit-generated dossier to the requested directory.
function buildOutput() {
  mkdirSync(output, { recursive: true });
  cpSync(join(repository, 'game'), join(output, 'game'), { recursive: true });
  const sourceShots = join(repository, 'screenshots');
  const outputShots = join(output, 'screenshots');
  mkdirSync(outputShots, { recursive: true });
  if (existsSync(sourceShots)) cpSync(sourceShots, outputShots, { recursive: true });
  try {
    writeFileSync(join(output, 'dossier.json'), buildDossier(output, caps));
  } catch (error) {
    if (error instanceof DossierError) {
      console.error(`Refused to write dossier.json: ${error.message}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
}

buildOutput();
