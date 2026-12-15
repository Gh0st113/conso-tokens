// Tests d'exporter.mjs : validation des options, détection d'un changement de cycle après agrégation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cycleIncompatible, lireOptionsExporter } from './exporter.mjs';

const AGREGER = fileURLToPath(new URL('./agreger.mjs', import.meta.url));
const EXPORTER = fileURLToPath(new URL('./exporter.mjs', import.meta.url));

test('lireOptionsExporter : --help / -h et refus des options inconnues', () => {
  assert.deepEqual(lireOptionsExporter([]), { aide: false });
  assert.deepEqual(lireOptionsExporter(['--help']), { aide: true });
  assert.deepEqual(lireOptionsExporter(['-h']), { aide: true });
  assert.throws(() => lireOptionsExporter(['--inconnu']), /option inconnue/);
});

test('cycleIncompatible : compare donnees.reset à la config (noms FR/EN normalisés)', () => {
  const dimanche10 = { jour: 'dimanche', jourNum: 0, heureUTC: '10:00' };
  assert.equal(cycleIncompatible({ reset: { jour: 'dimanche', heureUTC: '10:00', fuseau: 'UTC' } }, dimanche10), null);
  assert.equal(cycleIncompatible({ reset: { jour: 'Sunday', heureUTC: '10:00', fuseau: 'UTC' } }, dimanche10), null);
  assert.equal(cycleIncompatible({}, dimanche10), null);
  const lundi08 = { jour: 'lundi', jourNum: 1, heureUTC: '08:00' };
  assert.equal(
    cycleIncompatible({ reset: { jour: 'dimanche', heureUTC: '10:00' } }, lundi08),
    'dimanche 10:00 UTC',
  );
  assert.equal(
    cycleIncompatible({ reset: { jour: 'dimanche', heureUTC: '12:00' } }, dimanche10),
    'dimanche 12:00 UTC',
  );
});

test('exporter.mjs : refuse si weeklyReset a changé depuis agreger.mjs, réussit après ré-agrégation', () => {
  const base = mkdtempSync(join(tmpdir(), 'conso-exp-reset-'));
  try {
    const maison = join(base, 'home');
    const dataDir = join(base, 'conso');
    const proj = join(maison, '.claude', 'projects', 'C--projet');
    mkdirSync(proj, { recursive: true });
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(join(proj, 's1.jsonl'), JSON.stringify({
      type: 'assistant',
      timestamp: '2026-11-15T10:00:00.000Z',
      message: {
        id: 'msg_reset',
        model: 'claude-opus-5-5',
        usage: { input_tokens: 10, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
      },
    }) + '\n');
    const env = { ...process.env, HOME: maison, USERPROFILE: maison, CONSO_TOKENS_DIR: dataDir };

    // 1. Agrégation avec le cycle par défaut (dimanche 10:00 UTC)
    const agr1 = spawnSync(process.execPath, [AGREGER], { env, encoding: 'utf8' });
    assert.equal(agr1.status, 0, agr1.stderr);

    // 2. L'utilisateur change weeklyReset dans config.local.json sans ré-agréger
    writeFileSync(join(dataDir, 'config.local.json'), JSON.stringify({
      weeklyReset: { day: 'monday', hourUTC: '08:00' },
    }));
    const expKo = spawnSync(process.execPath, [EXPORTER], { env, encoding: 'utf8' });
    assert.notEqual(expKo.status, 0);
    assert.match(expKo.stderr, /cycle de reset/);
    assert.match(expKo.stderr, /conso-tokens aggregate|conso-tokens update/);
    assert.equal(existsSync(join(dataDir, 'data', 'export', '_tables.json')), false);

    // 3. Après ré-agrégation, l'export réussit et écrit _tables.json
    const agr2 = spawnSync(process.execPath, [AGREGER], { env, encoding: 'utf8' });
    assert.equal(agr2.status, 0, agr2.stderr);
    const expOk = spawnSync(process.execPath, [EXPORTER], { env, encoding: 'utf8' });
    assert.equal(expOk.status, 0, expOk.stderr);
    assert.equal(existsSync(join(dataDir, 'data', 'export', '_tables.json')), true);
    const donnees = JSON.parse(readFileSync(join(dataDir, 'data', 'donnees.json'), 'utf8'));
    assert.deepEqual(donnees.reset, { jour: 'lundi', heureUTC: '08:00', fuseau: 'UTC' });
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
