import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync }
  from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { lireArchive, ecrireArchive, lireJournaux, lister } from './lib/lecture.mjs';
import { avecVerrouAgregation, ecrireAtomique } from './lib/ecriture.mjs';

const script = nom => fileURLToPath(new URL(`./${nom}`, import.meta.url));
const reponse = id => JSON.stringify({
  type: 'assistant', timestamp: '2026-12-10T10:00:00.000Z',
  message: { id, model: 'claude-opus-5-5', usage: { input_tokens: 10, output_tokens: 20 } },
}) + '\n';
const bac = t => {
  const ici = mkdtempSync(join(tmpdir(), 'conso-agreger-'));
  t.after(() => rmSync(ici, { recursive: true, force: true }));
  const racine = join(ici, '.claude', 'projects');
  mkdirSync(racine, { recursive: true });
  writeFileSync(join(racine, 'ok.jsonl'), reponse('msg_ok'));
  const base = join(ici, 'donnees-test');
  const donnees = join(base, 'data');
  return { ici, racine, base, donnees, fichierArchive: join(donnees, 'archive-appels.json') };
};
const lancer = ({ ici, base }, nom, args) => spawnSync(process.execPath, [script(nom), ...args], {
  cwd: ici, encoding: 'utf8',
  env: { ...process.env, HOME: ici, USERPROFILE: ici, CONSO_TOKENS_DIR: base },
});

test('agrégation : un argument sans valeur ne crée pas le dossier des données', t => {
  for (const args of [['--output'], ['--output', '--logs', '.'], ['--inconnue'], ['--logs', '.', '--journaux', '.']]) {
    const x = bac(t);
    const r = lancer(x, 'agreger.mjs', args);
    assert.equal(r.status, 2, r.stderr);
    assert.equal(existsSync(x.base), false);
  }
});

test('update --help est en lecture seule, même quand des journaux existent', t => {
  const x = bac(t);
  const r = lancer(x, 'cli.mjs', ['update', '--help']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /conso-tokens update/);
  assert.equal(existsSync(x.base), false);
});

test('agrégation : refuse un autre passage sans toucher à son archive ni à son verrou', t => {
  const x = bac(t);
  mkdirSync(x.donnees, { recursive: true });
  const verrou = join(x.donnees, 'aggregate.lock');
  const contenu = JSON.stringify({ pid: process.pid });
  writeFileSync(verrou, contenu);
  const archive = '{"appels":{},"limites":{},"releves":{}}';
  writeFileSync(x.fichierArchive, archive);
  const r = lancer(x, 'agreger.mjs', []);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /verrou|en cours/);
  assert.equal(readFileSync(x.fichierArchive, 'utf8'), archive);
  assert.equal(readFileSync(verrou, 'utf8'), contenu);
  assert.equal(existsSync(join(x.donnees, 'donnees.json')), false);
});

test('un journal disparu ne bloque pas la lecture ni la conservation des autres', async t => {
  const x = bac(t);
  const archive = lireArchive(x.fichierArchive);
  const fichiers = ['disparu.jsonl', 'ok.jsonl'].map(nom =>
    ({ f: join(x.racine, nom), racine: x.racine, cowork: false }));
  const erreurs = [];
  await lireJournaux(fichiers, archive, x => x, (fichier, erreur) => erreurs.push([fichier, erreur.code]));
  assert.deepEqual(erreurs, [[fichiers[0].f, 'ENOENT']]);
  mkdirSync(x.donnees, { recursive: true });
  ecrireArchive(x.fichierArchive, archive);
  assert.equal(lireArchive(x.fichierArchive).appels.get('msg_ok').sortie, 20);
});

test('l’énumération des journaux ignore un lien symbolique cassé', t => {
  const x = bac(t);
  try { symlinkSync(join(x.racine, 'absent'), join(x.racine, 'lien.jsonl'), 'file'); }
  catch (erreur) {
    if (!['EPERM', 'EACCES', 'ENOSYS'].includes(erreur.code)) throw erreur;
    t.skip('les liens symboliques ne sont pas disponibles');
    return;
  }
  assert.deepEqual(lister(x.racine), [join(x.racine, 'ok.jsonl')]);
});

test('un verrou détenu refuse un deuxième passage et est libéré en cas d’erreur', async t => {
  const x = bac(t);
  let libere;
  const termine = new Promise(resolve => { libere = resolve; });
  const premier = avecVerrouAgregation(x.ici, async () => {
    await termine;
    throw new Error('arrêt simulé');
  });
  try {
    await assert.rejects(avecVerrouAgregation(x.ici, () => assert.fail('double passage')), /verrou/);
  } finally {
    libere();
    await assert.rejects(premier, /arrêt simulé/);
  }
  assert.equal(existsSync(join(x.ici, 'aggregate.lock')), false);
  assert.equal(await avecVerrouAgregation(x.ici, () => 42), 42);
});

test('une écriture atomique refusée ne laisse pas de fichier temporaire', t => {
  const x = bac(t);
  const cible = join(x.ici, 'sortie');
  mkdirSync(cible);
  assert.throws(() => ecrireAtomique(cible, '{"compteurs":[]}'));
  assert.deepEqual(readdirSync(x.ici).sort(), ['.claude', 'sortie']);
});

test('aggregate --output ne peut pas remplacer l’archive des compteurs', t => {
  const x = bac(t);
  const r = lancer(x, 'agreger.mjs', ['--output', x.fichierArchive]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /archive/);
  assert.equal(existsSync(x.fichierArchive), false);
});
