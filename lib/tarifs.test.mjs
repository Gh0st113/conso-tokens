// Tests de lib/tarifs.mjs (#96) : repli propre sur INTEGRES / PALIERS_INTEGRES si tarifs.json est nul ou malformé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { chargerTarifs, INTEGRES, PALIERS_INTEGRES } from './tarifs.mjs';

function avecJournalConsole(fn) {
  const origine = console.log;
  const messages = [];
  console.log = (...args) => messages.push(args.join(' '));
  try {
    return { resultat: fn(), messages };
  } finally {
    console.log = origine;
  }
}

test('chargerTarifs (#96) : tarifs.json null ou non-objet replie sans TypeError vers INTEGRES', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'conso-tarifs-'));
  try {
    for (const brut of ['null', '[]', '"texte"', '123', '{"tarifs":null,"paliers":null}',
      '{"tarifs":123,"paliers":"bad"}']) {
      const f = join(dossier, 'tarifs.json');
      writeFileSync(f, brut);
      const { resultat, messages } = avecJournalConsole(() => chargerTarifs([f]));
      assert.deepEqual(resultat.tarifs, INTEGRES, `brut=${brut}`);
      assert.deepEqual(resultat.paliers, PALIERS_INTEGRES, `brut=${brut}`);
      assert.ok(messages.some(m => /ATTENTION/.test(m)), `avertissement attendu pour ${brut}`);
    }

    // Premier fichier nul ignoré : le second fichier valide reste utilisé
    const fNul = join(dossier, 'nul.json');
    const fOk = join(dossier, 'ok.json');
    writeFileSync(fNul, 'null');
    writeFileSync(fOk, JSON.stringify({ tarifs: { 'Opus 5.5': [9, 45, 0.9] }, paliers: {} }));
    const { resultat, messages } = avecJournalConsole(() => chargerTarifs([fNul, fOk]));
    assert.deepEqual(resultat.tarifs['Opus 5.5'], [9, 45, 0.9]);
    assert.ok(messages.some(m => /ATTENTION/.test(m)));
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
});
