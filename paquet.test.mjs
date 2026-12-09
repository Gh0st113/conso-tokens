// Contenu du paquet npm : `files` de package.json est une liste blanche tenue à la main. Un module oublié donne un
// paquet cassé alors que le clone marche (le clone a tous les fichiers) : ces tests le voient avant la publication.
// Lancer : node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSETS_STATIQUES } from './lib/serveur.mjs';

const ici = dirname(fileURLToPath(import.meta.url));
const paquet = JSON.parse(readFileSync(join(ici, 'package.json'), 'utf8'));
const fichiers = new Set(paquet.files);
const versPosix = chemin => chemin.split('\\').join('/');

// Imports relatifs statiques (`from './x.mjs'`), à effet de bord (`import './x.mjs'`), dynamiques
// (`import('./x.mjs')`) et scripts lancés par nom (`'agreger.mjs'` dans cli.mjs, qui lance chaque sous-commande dans
// un processus à part).
function dependances(fichier) {
  const texte = readFileSync(join(ici, fichier), 'utf8');
  const motif = /(?:from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g;
  const cibles = [...texte.matchAll(motif)].map(m => m[1]);
  if (fichier === 'cli.mjs') cibles.push(...[...texte.matchAll(/'([\w-]+\.mjs)'/g)].map(m => `./${m[1]}`));
  return cibles.map(cible => versPosix(normalize(join(dirname(fichier), cible))));
}

test('paquet : chaque fichier atteint depuis la commande conso-tokens est dans files', () => {
  const vus = new Set();
  const aVoir = [paquet.bin['conso-tokens']];
  while (aVoir.length) {
    const fichier = aVoir.pop();
    if (vus.has(fichier)) continue;
    vus.add(fichier);
    // Tout fichier atteint est vérifié (un JSON importé aussi) ; seuls les .mjs sont lus pour aller plus loin.
    if (fichier.endsWith('.mjs')) aVoir.push(...dependances(fichier));
  }
  const manquants = [...vus].filter(f => !fichiers.has(f));
  assert.deepEqual(manquants, [], `à ajouter à files dans package.json : ${manquants.join(', ')}`);
});

test('paquet : chaque module de lib/ (hors tests) est dans files', () => {
  const modules = readdirSync(join(ici, 'lib')).filter(f => f.endsWith('.mjs') && !f.endsWith('.test.mjs'));
  const manquants = modules.map(f => `lib/${f}`).filter(f => !fichiers.has(f));
  assert.deepEqual(manquants, [], `à ajouter à files dans package.json : ${manquants.join(', ')}`);
});

test('paquet : la page et chaque fichier servi par le serveur sont dans files', () => {
  const page = ['page/index.html', ...[...ASSETS_STATIQUES.values()].map(a => `page/${versPosix(a.fichier)}`)];
  const manquants = page.filter(f => !fichiers.has(f));
  assert.deepEqual(manquants, [], `à ajouter à files dans package.json : ${manquants.join(', ')}`);
});

test('paquet : chaque entrée de files existe (pas de nom périmé)', () => {
  const absents = paquet.files.filter(f => !existsSync(join(ici, f)));
  assert.deepEqual(absents, [], `entrées de files sans fichier : ${absents.join(', ')}`);
});
