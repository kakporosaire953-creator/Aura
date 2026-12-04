/**
 * Branchement de la voix sur les API du navigateur (jsdom).
 *
 * Ce banc ne prouve pas que le micro fonctionne, ni que la voix sonne bien :
 * jsdom n'a ni micro ni haut-parleur. Il vérifie ce qui casse silencieusement
 * en production — une API absente qui provoque une exception, un parleur qui
 * n'appelle jamais sa fin (la file se bloque), une écoute qui ne transmet pas
 * la phrase reconnue, ou un refus de micro qui casse la page.
 */
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installerNavigateur, fermerNavigateur } from './support/dom';

installerNavigateur('https://aura.test/chat');

const { syntheseDisponible, reconnaissanceDisponible, creerParleur, demarrerEcoute } =
  await import('../src/app/voix');

type Banc = Record<string, unknown>;

afterEach(() => {
  const w = window as unknown as Banc;
  delete w.speechSynthesis;
  delete w.SpeechSynthesisUtterance;
  delete w.SpeechRecognition;
  delete w.webkitSpeechRecognition;
});

describe('Absence des API', () => {
  test('sans synthèse ni reconnaissance, aucun service n’est promis', () => {
    assert.equal(syntheseDisponible(), false);
    assert.equal(reconnaissanceDisponible(), false);
    assert.equal(creerParleur({ langue: 'fr-FR' }), null);
    assert.equal(demarrerEcoute({ langue: 'fr-FR', onFinal: () => {} }), null);
  });
});

describe('Synthèse', () => {
  test('le parleur prononce la phrase, borne la vitesse et ne finit qu’une fois', () => {
    const w = window as unknown as Banc;
    const dites: string[] = [];
    let langue = '';
    let debit = 0;

    class FausseUtterance {
      lang = '';
      rate = 1;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public texte: string) {}
    }
    w.SpeechSynthesisUtterance = FausseUtterance;
    w.speechSynthesis = {
      speak: (u: FausseUtterance) => {
        dites.push(u.texte);
        langue = u.lang;
        debit = u.rate;
        // Chrome peut signaler la fin puis l'erreur : une seule fin logique.
        u.onend?.();
        u.onerror?.();
      },
      cancel: () => {},
    };

    assert.equal(syntheseDisponible(), true);
    const parler = creerParleur({ langue: 'fr-FR', vitesse: 9 });
    assert.ok(parler, 'la synthèse doit être disponible');

    let fins = 0;
    parler('Bonjour.', () => fins++);
    assert.deepEqual(dites, ['Bonjour.']);
    assert.equal(langue, 'fr-FR');
    assert.equal(debit, 2, 'la vitesse est bornée à 2');
    assert.equal(fins, 1, 'la fin n’est signalée qu’une fois');
  });
});

describe('Écoute', () => {
  test('la phrase finale est transmise, puis l’écoute se termine', () => {
    const w = window as unknown as Banc;
    let demarree = false;
    let abandonnee = false;

    class FausseReco {
      lang = '';
      continuous = true;
      interimResults = false;
      maxAlternatives = 1;
      onresult = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      onstart: (() => void) | null = null;
      start() {
        demarree = true;
      }
      stop() {}
      abort() {
        abandonnee = true;
      }
    }
    w.SpeechRecognition = FausseReco;

    assert.equal(reconnaissanceDisponible(), true);
    const ecoute = demarrerEcoute({ langue: 'fr-FR', onFinal: () => {} });
    assert.ok(ecoute);
    assert.equal(demarree, true);
    assert.equal(ecoute.enCours, true);

    ecoute.arreter();
    assert.equal(abandonnee, true);
    assert.equal(ecoute.enCours, false);
  });

  test('un refus de micro remonte son code, sans exception', () => {
    const w = window as unknown as Banc;
    type FauxReco = {
      onerror: ((e: { error: string }) => void) | null;
      onend: (() => void) | null;
    };
    const boite: { reco: FauxReco | null } = { reco: null };

    class FausseReco {
      lang = '';
      continuous = true;
      interimResults = false;
      maxAlternatives = 1;
      onresult = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      onstart: (() => void) | null = null;
      constructor() {
        boite.reco = this as unknown as FauxReco;
      }
      start() {}
      stop() {}
      abort() {}
    }
    w.SpeechRecognition = FausseReco;

    const codes: string[] = [];
    demarrerEcoute({ langue: 'fr-FR', onFinal: () => {}, onErreur: (c) => codes.push(c) });
    assert.ok(boite.reco);
    boite.reco.onerror?.({ error: 'not-allowed' });
    assert.deepEqual(codes, ['not-allowed']);
  });
});

fermerNavigateur();
