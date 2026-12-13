/**
 * Phase 1 — intention et personnalité.
 *
 * Ce que ces tests protègent :
 *  - une demande de code ne bascule pas en création de document ;
 *  - une demande d'actualité est classée `recherche_actuelle` (donc sourcée) ;
 *  - une demande vague ne déclenche rien : elle est déclarée ambiguë ;
 *  - le choix explicite de la personne prime toujours sur la détection ;
 *  - les préférences historiques (concis / détaillé / pédagogique) survivent.
 *
 *   node --import tsx --test tests/intelligence.test.ts
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { detecterIntention } from '../server/intelligence/intent.js';
import { resoudreStyle, normaliserStyle, instructionStyle } from '../server/intelligence/styles.js';
import { construireContexte } from '../server/services/contexte.js';
import type { Compte } from '../server/db/types.js';

const compte = (tonReponse: 'concis' | 'detaille' | 'pedagogique' = 'concis'): Compte =>
  ({
    id: 'compte-test',
    email: 'test@aura.dev',
    nom: 'Test',
    cree: '2026-01-01T00:00:00.000Z',
    profil: {
      pays: 'Bénin',
      region: 'Cotonou',
      languePrincipale: 'fr',
      languesSecondaires: [],
      devise: 'XOF',
      fuseau: 'Africa/Porto-Novo',
      unites: 'metriques',
      domaine: '',
    },
    preferences: { tonReponse, utiliserMemoire: false, langueReponse: 'fr' },
  }) as unknown as Compte;

describe('Détection d’intention', () => {
  test('une demande de code reste du code', () => {
    const d = detecterIntention({ question: 'Corrige ce bug dans mon composant React, il plante au montage' });
    assert.equal(d.intention, 'code');
    assert.ok(d.confiance >= 0.5);
  });

  test('une demande de document part en création, pas en code', () => {
    const d = detecterIntention({ question: 'Rédige un rapport de deux pages sur la filière coton au Bénin' });
    assert.equal(d.intention, 'creation');
    assert.ok(!d.capacites.includes('vision'));
  });

  test('une demande d’actualité est classée sourcée', () => {
    const d = detecterIntention({ question: 'Quel est le prix du carburant aujourd’hui à Cotonou ?' });
    assert.equal(d.intention, 'recherche_actuelle');
    assert.ok(d.capacites.includes('sources'), 'la recherche doit être demandée');
  });

  test('le mode code force le classement code, même sur un texte neutre', () => {
    const d = detecterIntention({ question: 'ce morceau ne marche pas', mode: 'code' });
    assert.equal(d.intention, 'code');
  });

  test('une image jointe est une analyse visuelle', () => {
    const d = detecterIntention({ question: '', images: 1 });
    assert.equal(d.intention, 'analyse_visuelle');
    assert.ok(d.capacites.includes('vision'));
  });

  test('une traduction est reconnue', () => {
    assert.equal(detecterIntention({ question: 'Traduis « bonjour » en fon' }).intention, 'traduction');
  });

  test('une planification est reconnue', () => {
    assert.equal(
      detecterIntention({ question: 'Organise le lancement de ma boutique en étapes' }).intention,
      'planification',
    );
  });

  test('une explication est reconnue et suggère le style pédagogique', () => {
    const d = detecterIntention({ question: 'Explique-moi comment fonctionne un condensateur' });
    assert.equal(d.intention, 'explication');
    assert.equal(d.styleSuggere, 'pedagogique');
  });

  test('une demande vague ne déclenche rien et demande une clarification', () => {
    for (const q of ['ok', '?', 'et alors', '']) {
      const d = detecterIntention({ question: q });
      assert.equal(d.intention, 'ambigu', `« ${q} » ne doit rien déclencher`);
      assert.equal(d.clarification, true);
      assert.deepEqual(d.capacites, ['texte']);
    }
  });

  test('les raisons ne contiennent jamais le texte de la personne', () => {
    const secret = 'Mon numéro est 01970000 et je veux un rapport';
    const d = detecterIntention({ question: secret });
    const dump = JSON.stringify(d);
    assert.ok(!dump.includes('01970000'), 'aucun extrait du message ne doit fuiter');
    assert.ok(d.raisons.every((r) => r.startsWith('motif:') || r.includes(':') || r === 'aucun-signal'));
  });

  test('la confiance reste bornée et exploitable', () => {
    const d = detecterIntention({ question: 'Bonjour' });
    assert.ok(d.confiance > 0 && d.confiance <= 0.95);
    assert.equal(d.intention, 'conversation');
  });
});

describe('Styles Aura', () => {
  test('les quatre styles sont acceptés, y compris en anglais et avec accents', () => {
    assert.equal(normaliserStyle('professionnel'), 'professionnel');
    assert.equal(normaliserStyle('pédagogique'), 'pedagogique');
    assert.equal(normaliserStyle('creative'), 'creatif');
    assert.equal(normaliserStyle('auto'), 'auto');
    assert.equal(normaliserStyle('n’importe quoi'), null);
  });

  test('le choix explicite prime sur la détection', () => {
    const d = detecterIntention({ question: 'Explique-moi la photosynthèse' });
    const r = resoudreStyle({ explicite: 'creatif', preference: 'concis', detection: d });
    assert.equal(r.style, 'creatif');
    assert.equal(r.source, 'utilisateur');
  });

  test('une préférence pédagogique enregistrée prime sur la détection', () => {
    const d = detecterIntention({ question: 'Corrige mon script Python' });
    const r = resoudreStyle({ preference: 'pedagogique', detection: d });
    assert.equal(r.style, 'pedagogique');
    assert.equal(r.source, 'preference');
  });

  test('sans choix ni préférence pédagogique, la détection décide', () => {
    const d = detecterIntention({ question: 'Rédige une page de présentation' });
    const r = resoudreStyle({ preference: 'detaille', detection: d });
    assert.equal(r.style, 'creatif');
    assert.equal(r.source, 'auto');
  });

  test('chaque style a une consigne, en français et en anglais', () => {
    for (const style of ['professionnel', 'pedagogique', 'naturel', 'creatif'] as const) {
      const fr = instructionStyle(style, 'fr');
      const en = instructionStyle(style, 'en');
      assert.ok(fr.length > 40 && en.length > 40);
      assert.notEqual(fr, en);
    }
  });
});

describe('Contexte — le style s’ajoute, il ne remplace rien', () => {
  test('sans style, le contexte reste exactement celui d’avant', () => {
    const base = construireContexte({ compte: compte(), langue: 'fr' });
    assert.ok(base.system.includes('Ton de réponse préféré'));
    assert.ok(!base.system.includes('Style professionnel'));
  });

  test('avec style, la consigne est ajoutée après le ton et la date', () => {
    const ctx = construireContexte({ compte: compte(), langue: 'fr', style: 'professionnel' });
    const iTon = ctx.system.indexOf('Ton de réponse préféré');
    const iStyle = ctx.system.indexOf('Style professionnel');
    assert.ok(iTon >= 0 && iStyle > iTon);
    assert.ok(ctx.system.includes('Date et heure actuelles'));
  });

  test('le style pédagogique n’écrase pas la consigne de recherche', () => {
    const ctx = construireContexte({ compte: compte(), langue: 'fr', style: 'pedagogique', recherche: true });
    assert.ok(ctx.system.includes('recherche web'));
    assert.ok(ctx.system.includes('Style pédagogique'));
  });
});
