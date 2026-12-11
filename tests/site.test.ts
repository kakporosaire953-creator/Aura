/**
 * Aperçu de site : le contenu généré doit être du HTML pur.
 *
 * Le modèle encadre souvent sa réponse de ```html. Servi tel quel dans un
 * cadre, ce texte s'afficherait comme du texte brut — l'utilisateur croirait
 * le générateur cassé. On vérifie donc le nettoyage, sans réseau.
 *   node --import tsx --test tests/site.test.ts
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { nettoyerSite } from '../server/v1/routesCreation';

const PAGE = '<!doctype html>\n<html lang="fr"><head><title>Aura</title></head><body><h1>Salut</h1></body></html>';

describe('nettoyerSite', () => {
  test('retire les balises de bloc de code', () => {
    assert.equal(nettoyerSite('```html\n' + PAGE + '\n```'), PAGE);
  });

  test('retire un préambule parlé', () => {
    assert.equal(nettoyerSite('Voici la page demandée :\n' + PAGE), PAGE);
  });

  test('laisse un HTML propre intact', () => {
    assert.equal(nettoyerSite(PAGE), PAGE);
  });

  test('tolère un HTML sans doctype', () => {
    assert.equal(nettoyerSite('<html><body>ok</body></html>'), '<html><body>ok</body></html>');
  });

  test('ne touche pas à un contenu vide', () => {
    assert.equal(nettoyerSite(''), '');
  });
});
