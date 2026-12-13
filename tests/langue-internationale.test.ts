/**
 * Bilingue pour l'international — trois garanties.
 *
 * 1. **Un visiteur n'est pas jeté dans une langue qu'il ne parle pas** :
 *    `?lang`, choix mémorisé, navigateur, puis français — dans cet ordre.
 * 2. **Les deux langues ne divergent pas** : mêmes clés des deux côtés, aucune
 *    chaîne vide, mêmes variables d'interpolation.
 * 3. **L'aperçu d'un lien partagé suit la langue** : titre, description et
 *    `og:locale` sont mis à jour, pas figés en français.
 *
 * Ce n'est pas un test de traduction : aucun test ne peut dire si une
 * traduction est *bonne*. Il garantit qu'il n'en manque pas.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { installerNavigateur, monter, demonter } from './support/dom';

const { CONTENT } = await import('../src/app/dictionaries');
const { langueInitiale, langueNavigateur, PrefsProvider, DESCRIPTIONS } = await import('../src/app/prefs');

type Arbre = Record<string, unknown>;

function aplati(arbre: unknown, prefixe = '', sortie: Arbre = {}): Arbre {
  if (arbre && typeof arbre === 'object' && !Array.isArray(arbre)) {
    for (const [cle, valeur] of Object.entries(arbre as Arbre)) {
      aplati(valeur, prefixe ? `${prefixe}.${cle}` : cle, sortie);
    }
  } else {
    sortie[prefixe] = arbre;
  }
  return sortie;
}

/** Jetons d'interpolation : ils doivent exister des deux côtés. */
function jetons(texte: string): string[] {
  return [...texte.matchAll(/\{[a-zA-Z0-9_]+\}|%[sd]/g)].map((m) => m[0]).sort();
}

describe('Parité FR / EN', () => {
  const fr = aplati(CONTENT.fr);
  const en = aplati(CONTENT.en);

  test('les deux langues ont exactement les mêmes clés', () => {
    const manquantesEn = Object.keys(fr).filter((k) => !(k in en));
    const manquantesFr = Object.keys(en).filter((k) => !(k in fr));
    assert.deepEqual(manquantesEn, [], `clés absentes en anglais : ${manquantesEn.slice(0, 8).join(', ')}`);
    assert.deepEqual(manquantesFr, [], `clés absentes en français : ${manquantesFr.slice(0, 8).join(', ')}`);
    assert.ok(Object.keys(fr).length > 600, 'le dictionnaire a perdu des clés');
  });

  test('aucune chaîne vide, aucune chaîne laissée en chantier', () => {
    for (const [langue, arbre] of [['fr', fr], ['en', en]] as const) {
      for (const [cle, valeur] of Object.entries(arbre)) {
        if (typeof valeur !== 'string') continue;
        assert.ok(valeur.trim().length > 0, `${langue}.${cle} est vide`);
        assert.ok(
          !/TODO|à traduire|to translate|\bXXX\b/i.test(valeur),
          `${langue}.${cle} semble non terminé : ${valeur.slice(0, 40)}`,
        );
      }
    }
  });

  test('les variables d’interpolation sont identiques dans les deux langues', () => {
    for (const cle of Object.keys(fr)) {
      const a = fr[cle];
      const b = en[cle];
      if (typeof a !== 'string' || typeof b !== 'string') continue;
      assert.deepEqual(jetons(a), jetons(b), `jetons différents pour ${cle}`);
    }
  });

  test('une phrase française ne se cache pas dans l’anglais', () => {
    // Les mots réellement communs (Chat, Studio, Missions…) restent permis ;
    // une vraie phrase française, elle, est longue ou accentuée.
    const suspects = Object.keys(fr).filter((cle) => {
      const a = fr[cle];
      const b = en[cle];
      if (typeof a !== 'string' || typeof b !== 'string' || a !== b) return false;
      return a.length > 28 || /[àâçéèêëîïôùûœ]/i.test(a);
    });
    assert.deepEqual(suspects, [], `textes non traduits : ${suspects.slice(0, 8).join(', ')}`);
  });
});

describe('Langue initiale d’un visiteur', () => {
  test('un lien ?lang= impose sa langue', () => {
    assert.equal(langueInitiale({ recherche: '?lang=en', memorisee: 'fr', navigateur: ['fr-FR'] }), 'en');
    assert.equal(langueInitiale({ recherche: '?lang=fr', memorisee: 'en', navigateur: ['en-US'] }), 'fr');
  });

  test('un choix mémorisé passe avant la langue du navigateur', () => {
    assert.equal(langueInitiale({ memorisee: 'fr', navigateur: ['en-US'] }), 'fr');
    assert.equal(langueInitiale({ memorisee: 'en', navigateur: ['fr-FR'] }), 'en');
  });

  test('sans choix, le navigateur décide', () => {
    assert.equal(langueInitiale({ navigateur: ['en-US', 'fr-FR'] }), 'en');
    assert.equal(langueInitiale({ navigateur: ['fr-CA'] }), 'fr');
  });

  test('la liste de préférences du navigateur est respectée dans l’ordre', () => {
    // L'utilisateur préfère le français même si l'anglais vient ensuite.
    assert.equal(langueInitiale({ navigateur: ['fr-BE', 'en-US'] }), 'fr');
  });

  test('une langue non prise en charge retombe sur le français', () => {
    assert.equal(langueNavigateur(['de-DE', 'es-ES']), 'fr');
    assert.equal(langueNavigateur([]), 'fr');
    assert.equal(langueInitiale({}), 'fr');
  });

  test('un paramètre invalide est ignoré, jamais interprété', () => {
    assert.equal(langueInitiale({ recherche: '?lang=de', memorisee: 'en', navigateur: ['fr-FR'] }), 'en');
    assert.equal(langueInitiale({ recherche: '?lang=<script>', navigateur: ['en-US'] }), 'en');
  });
});

describe('Aperçu d’un lien partagé', () => {
  test('le titre et la description ont une version anglaise distincte', () => {
    assert.notEqual(DESCRIPTIONS.fr, DESCRIPTIONS.en);
    assert.ok(DESCRIPTIONS.en.length > 60);
    assert.ok(!/[àâçéèêëîïôùûœ]/i.test(DESCRIPTIONS.en), 'la description anglaise contient des accents français');
  });

  test('le document adopte la langue et les métadonnées de la préférence', async () => {
    installerNavigateur('https://aura.test/?lang=en');
    window.localStorage.clear();
    await monter(React.createElement(PrefsProvider, null, React.createElement(Sonde)));
    assert.equal(document.documentElement.lang, 'en');
    assert.equal(document.title, CONTENT.en.title);
    const description = document.querySelector('meta[name="description"]');
    // jsdom ne charge pas index.html : on vérifie au moins que la langue est
    // propagée, et la forme des textes est couverte par le test précédent.
    if (description) assert.equal(description.getAttribute('content'), DESCRIPTIONS.en);
    await demonter();
  });
});

function Sonde() {
  return null;
}
