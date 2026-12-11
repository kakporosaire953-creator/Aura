/**
 * Repère temporel envoyé au modèle.
 *
 * Défaut constaté : AURA ne donnait aucune date, donc le modèle répondait
 * avec l'année de sa date d'entraînement (« nous sommes en 2023 »).
 *
 * Ces tests prouvent que la date est calculée à chaque appel, dans le fuseau
 * du profil, et qu'un fuseau invalide ne casse rien. Ils ne prouvent pas
 * qu'un modèle donnera la bonne réponse — seulement qu'il reçoit la bonne
 * information.
 *   node --import tsx --test tests/contexte.test.ts
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { construireContexte, repereTemporel } from '../server/services/contexte';
import type { Compte } from '../server/db/types';

const INSTANT = new Date('2026-12-04T17:55:00Z');

function compte(fuseau: string | null): Compte {
  return {
    id: 'u1',
    email: 'test@aura.test',
    nom: 'Test',
    cree: INSTANT.toISOString(),
    preferences: { tonReponse: 'concis', utiliserMemoire: true, langueReponse: 'auto' },
    profil: {
      pays: null,
      region: null,
      devise: null,
      fuseau,
      unites: null,
      domaine: null,
      languesSecondaires: [],
    },
  } as unknown as Compte;
}

describe('repereTemporel', () => {
  test('donne la bonne année et l’heure locale de Cotonou', () => {
    const t = repereTemporel('fr', 'Africa/Porto-Novo', INSTANT);
    assert.match(t, /2026/);
    // UTC+1, sans heure d'été.
    assert.match(t, /18:55/);
    assert.match(t, /Africa\/Porto-Novo/);
    assert.doesNotMatch(t, /2023/);
  });

  test('respecte le fuseau de l’utilisateur (changement de jour compris)', () => {
    const t = repereTemporel('fr', 'Asia/Tokyo', INSTANT);
    assert.match(t, /samedi 5 décembre 2026/);
    assert.match(t, /02:55/);
  });

  test('fuseau absent → Cotonou par défaut', () => {
    assert.match(repereTemporel('fr', null, INSTANT), /Africa\/Porto-Novo/);
    assert.match(repereTemporel('fr', '   ', INSTANT), /Africa\/Porto-Novo/);
  });

  test('fuseau inconnu → repli sur UTC, sans exception', () => {
    const t = repereTemporel('fr', 'Mars/Olympus_Mons', INSTANT);
    assert.match(t, /UTC/);
    assert.match(t, /17:55/);
  });

  test('version anglaise', () => {
    const t = repereTemporel('en', 'Africa/Porto-Novo', INSTANT);
    assert.match(t, /Current date and time/);
    assert.match(t, /2026/);
    assert.match(t, /training cutoff/);
  });

  test('interdit de présenter le présent comme un futur', () => {
    const t = repereTemporel('fr', 'Africa/Porto-Novo', INSTANT);
    assert.match(t, /ne la présente jamais comme un futur/);
    // La coupure de connaissances doit être nommée, pas contournée.
    assert.match(t, /s'arrêtent à ta date d'entraînement/);
  });

  test('version anglaise : même interdiction', () => {
    assert.match(repereTemporel('en', 'UTC', INSTANT), /never treat it as the future/);
  });
});

describe('construireContexte', () => {
  test('la date figure dans le prompt, à chaque appel', () => {
    const a = construireContexte({ compte: compte('Africa/Porto-Novo'), langue: 'fr', maintenant: INSTANT });
    assert.match(a.system, /Date et heure actuelles/);
    assert.match(a.system, /2026/);

    const b = construireContexte({
      compte: compte('Africa/Porto-Novo'),
      langue: 'fr',
      maintenant: new Date('2027-01-15T09:00:00Z'),
    });
    assert.match(b.system, /2027/);
    assert.doesNotMatch(b.system, /2026/);
  });

  test('les règles existantes ne sont pas perdues', () => {
    const ctx = construireContexte({ compte: compte('Africa/Porto-Novo'), langue: 'fr', maintenant: INSTANT });
    assert.match(ctx.system, /N’invente jamais de faits|N'invente jamais de faits/);
    assert.match(ctx.system, /Ton de réponse préféré : concis/);
  });
});

describe('consigne de fraîcheur', () => {
  test('présente quand la recherche est disponible', () => {
    const ctx = construireContexte({
      compte: compte('Africa/Porto-Novo'),
      langue: 'fr',
      recherche: true,
      maintenant: INSTANT,
    });
    assert.match(ctx.system, /La recherche web est disponible/);
    assert.match(ctx.system, /actualité, prix, météo/);
  });

  test('absente quand la recherche ne l’est pas', () => {
    const ctx = construireContexte({ compte: compte(null), langue: 'fr', maintenant: INSTANT });
    assert.doesNotMatch(ctx.system, /recherche web est disponible/);
  });

  test('version anglaise', () => {
    const ctx = construireContexte({
      compte: compte('UTC'),
      langue: 'en',
      recherche: true,
      maintenant: INSTANT,
    });
    assert.match(ctx.system, /Web search is available/);
  });
});
