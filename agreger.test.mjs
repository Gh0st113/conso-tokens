// Tests d'agreger.mjs : validation stricte des options, refus sur verrou actif, récupération de verrou mort, --help.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lireOptionsAgreger } from './agreger.mjs';
import { NOM_VERROU } from './lib/fichiers.mjs';

const AGREGER = fileURLToPath(new URL('./agreger.mjs', import.meta.url));

function envIsole(maison, dataDir) {
  return {
    ...process.env,
    HOME: maison,
    USERPROFILE: maison,
    CONSO_TOKENS_DIR: dataDir,
  };
}

function creerJournalMinimal(maison, id = 'msg_ok') {
  const proj = join(maison, '.claude', 'projects', 'C--projet');
  mkdirSync(proj, { recursive: true });
  writeFileSync(join(proj, 's1.jsonl'), JSON.stringify({
    type: 'assistant',
    timestamp: '2026-11-15T10:00:00.000Z',
    message: {
      id,
      model: 'claude-opus-5-5',
      usage: { input_tokens: 10, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    },
  }) + '\n');
}

test('lireOptionsAgreger : options valides, répétabilité de --logs et rejets stricts', () => {
  assert.deepEqual(lireOptionsAgreger([]), {
    sortie: null, journalQuota: null, dossiersLogs: [], aide: false,
  });
  assert.deepEqual(
    lireOptionsAgreger(['--output', 'out.json', '--logs', 'a', '--logs', 'b', '--quota-log', 'q.jsonl']),
    { sortie: 'out.json', journalQuota: 'q.jsonl', dossiersLogs: ['a', 'b'], aide: false },
  );
  assert.deepEqual(
    lireOptionsAgreger(['--sortie', 'out.json', '--journaux', 'a', '--journal-quota', 'q.jsonl', '-h']),
    { sortie: 'out.json', journalQuota: 'q.jsonl', dossiersLogs: ['a'], aide: true },
  );

  assert.throws(() => lireOptionsAgreger(['--output']), /valeur|manquant/);
  assert.throws(() => lireOptionsAgreger(['--output', '--logs', 'x']), /manquant/);
  assert.throws(() => lireOptionsAgreger(['--logs']), /manquant/);
  assert.throws(() => lireOptionsAgreger(['--quota-log']), /manquant/);
  assert.throws(() => lireOptionsAgreger(['--inconnu']), /option inconnue/);
  assert.throws(() => lireOptionsAgreger(['positionnel']), /option inconnue/);
  assert.throws(() => lireOptionsAgreger(['--output', 'a', '--output', 'b']), /qu’une fois/);
  assert.throws(() => lireOptionsAgreger(['--quota-log', 'a', '--quota-log', 'b']), /qu’une fois/);
  assert.throws(() => lireOptionsAgreger(['--output', 'a', '--sortie', 'b']), /deux noms/);
  assert.throws(() => lireOptionsAgreger(['--logs', 'a', '--journaux', 'b']), /deux noms/);
  assert.throws(() => lireOptionsAgreger(['--quota-log', 'a', '--journal-quota', 'b']), /deux noms/);
});

test('agreger.mjs : option invalide échoue AVANT toute création de dossier, verrou ou archive', () => {
  const base = mkdtempSync(join(tmpdir(), 'conso-agr-opt-'));
  try {
    const maison = join(base, 'home');
    const dataDir = join(base, 'conso');
    creerJournalMinimal(maison);

    const dossierSortie = join(base, 'sortie-dir');
    mkdirSync(dossierSortie);
    const invalides = [
      ['--output'], ['--output', '--logs', maison], ['--inconnu'], ['--output', 'a', '--sortie', 'b'],
      ['--output', join(base, 'absent', 'donnees.json')],
      ['--output', dossierSortie],
    ];
    for (const args of invalides) {
      const r = spawnSync(process.execPath, [AGREGER, ...args], {
        env: envIsole(maison, dataDir),
        encoding: 'utf8',
      });
      assert.equal(r.status, 2, `args=${args.join(' ')}`);
      assert.equal(existsSync(dataDir), false, `aucun dossier créé pour ${args.join(' ')}`);
    }
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('agreger.mjs : refuse un 2e run si verrou actif sans toucher l’archive, et récupère un verrou mort', async () => {
  const base = mkdtempSync(join(tmpdir(), 'conso-agr-lock-'));
  try {
    const maison = join(base, 'home');
    const dataDir = join(base, 'conso');
    const donneesDir = join(dataDir, 'data');
    creerJournalMinimal(maison, 'msg_initial');

    // Premier run : crée une archive propre
    const r0 = spawnSync(process.execPath, [AGREGER], { env: envIsole(maison, dataDir), encoding: 'utf8' });
    assert.equal(r0.status, 0, r0.stderr);
    const fichierArchive = join(donneesDir, 'archive-appels.json');
    const archiveAvant = readFileSync(fichierArchive, 'utf8');

    // Verrou détenu par un autre processus vivant
    const bloqueur = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    try {
      writeFileSync(join(donneesDir, NOM_VERROU), JSON.stringify({
        pid: bloqueur.pid, creeLe: new Date().toISOString(), jeton: 'bloqueur',
      }));
      const rBloque = spawnSync(process.execPath, [AGREGER], { env: envIsole(maison, dataDir), encoding: 'utf8' });
      assert.equal(rBloque.status, 3);
      assert.match(rBloque.stderr, /déjà en cours/);
      assert.equal(readFileSync(fichierArchive, 'utf8'), archiveAvant);
    } finally {
      bloqueur.kill();
    }

    // Verrou laissé par un PID mort : doit être récupéré automatiquement
    const mort = spawnSync(process.execPath, ['-e', ''], { stdio: 'ignore' });
    writeFileSync(join(donneesDir, NOM_VERROU), JSON.stringify({
      pid: mort.pid, creeLe: new Date().toISOString(), jeton: 'mort',
    }));
    creerJournalMinimal(maison, 'msg_apres');
    const rReprise = spawnSync(process.execPath, [AGREGER], { env: envIsole(maison, dataDir), encoding: 'utf8' });
    assert.equal(rReprise.status, 0, rReprise.stderr);
    assert.equal(existsSync(join(donneesDir, NOM_VERROU)), false);
    const archiveApres = JSON.parse(readFileSync(fichierArchive, 'utf8'));
    assert.ok(archiveApres.appels.msg_initial);
    assert.ok(archiveApres.appels.msg_apres);
    assert.deepEqual(
      readdirSync(donneesDir).filter(n => n.endsWith('.tmp') || n.endsWith('.perime')),
      [],
    );
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('agreger.mjs : refuse une archive corrompue sans écrire ni laisser de verrou', () => {
  const base = mkdtempSync(join(tmpdir(), 'conso-agr-arch-'));
  try {
    const maison = join(base, 'home');
    const dataDir = join(base, 'conso');
    const donneesDir = join(dataDir, 'data');
    creerJournalMinimal(maison, 'msg_arch');
    mkdirSync(donneesDir, { recursive: true });
    const fichierArchive = join(donneesDir, 'archive-appels.json');
    writeFileSync(fichierArchive, '{archive-cassee');

    const r = spawnSync(process.execPath, [AGREGER], { env: envIsole(maison, dataDir), encoding: 'utf8' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /archive illisible/);
    assert.equal(readFileSync(fichierArchive, 'utf8'), '{archive-cassee');
    assert.equal(existsSync(join(donneesDir, 'donnees.json')), false);
    assert.equal(existsSync(join(donneesDir, NOM_VERROU)), false);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('agreger.mjs (#96) : gaps invalide refuse avant toute écriture ; erreur sonar avertit sans perdre l’archive',
  () => {
    const base = mkdtempSync(join(tmpdir(), 'conso-agr-val-'));
    try {
      const maison = join(base, 'home');
      const dataDir = join(base, 'conso');
      creerJournalMinimal(maison, 'msg_sonar');

      // config.local.json avec un trou à date impossible : doit échouer proprement
      mkdirSync(dataDir, { recursive: true });
      const cfg = join(dataDir, 'config.local.json');
      writeFileSync(cfg, JSON.stringify({ gaps: [['2026-02-30', '2026-03-01', 'impossible']] }));
      const rBadGap = spawnSync(process.execPath, [AGREGER], { env: envIsole(maison, dataDir), encoding: 'utf8' });
      assert.notEqual(rBadGap.status, 0);
      assert.match(rBadGap.stderr, /trous/);
      assert.equal(existsSync(join(dataDir, 'data', 'archive-appels.json')), false);

      // config valide + --quota-log sur un dossier (EISDIR) : archive écrite et avertissement émis
      writeFileSync(cfg, JSON.stringify({ gaps: [['2026-01-10', '2026-01-12', 'perdus']] }));
      const dirQuota = join(base, 'quota-dir');
      mkdirSync(dirQuota);
      const rSonar = spawnSync(process.execPath, [AGREGER, '--quota-log', dirQuota], {
        env: envIsole(maison, dataDir),
        encoding: 'utf8',
      });
      assert.equal(rSonar.status, 0, rSonar.stderr);
      assert.match(rSonar.stderr, /ATTENTION.*sonar/);
      assert.equal(existsSync(join(dataDir, 'data', 'archive-appels.json')), true);
      assert.equal(existsSync(join(dataDir, 'data', 'donnees.json')), true);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
