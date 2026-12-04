/**
 * Mode vocal — ce que ces tests protègent vraiment.
 *
 * La reconnaissance et la synthèse du navigateur ne se testent pas en Node
 * (aucun micro, aucune voix). Ce qui se teste, c'est la logique qui décide
 * *quand* parler : découpage en phrases, nettoyage du Markdown, ordre de la
 * file, interruption, et fin de flux. Une erreur ici ferait parler l'assistant
 * par-dessus lui-même ou couperait la réponse au milieu.
 *
 * Aucun test ne prétend prouver le rendu audio réel.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

const {
  decouperEnPhrases,
  extrairePhrases,
  nettoyerPourLecture,
  FileParole,
  demarrerEcoute,
  delaiMaxParole,
} = await import('../src/app/voix');

/* ───────────────────────── Texte pour l'oreille ───────────────────────── */

describe('Nettoyage avant lecture', () => {
  test('le Markdown disparaît, le texte reste', () => {
    const brut = '## Titre\n\n**Important** : voici un `code` et un [lien](https://exemple.bj).';
    const propre = nettoyerPourLecture(brut);
    assert.equal(propre, 'Titre Important : voici un code et un lien.');
    assert.doesNotMatch(propre, /[#*_`]/);
  });

  test('les blocs de code et les URL ne sont jamais lus', () => {
    const propre = nettoyerPourLecture('Avant.\n```js\nconst x = 1;\n```\nAprès https://aura.bzh très long.');
    assert.doesNotMatch(propre, /const|https?:/);
    assert.match(propre, /^Avant\. Après très long\.$/);
  });

  test('les citations de sources ne sont pas épelées', () => {
    assert.equal(nettoyerPourLecture('Cotonou compte 679 000 habitants [S1].'), 'Cotonou compte 679 000 habitants.');
  });

  test('une image ne laisse que son texte alternatif', () => {
    assert.equal(nettoyerPourLecture('![Plan de Cotonou](/p.png)'), 'Plan de Cotonou');
  });
});

describe('Découpage en phrases', () => {
  test('une phrase complète est détachée, la suivante reste en réserve', () => {
    const { phrases, reste } = extrairePhrases('Bonjour. Comment allez');
    assert.deepEqual(phrases, ['Bonjour.']);
    assert.equal(reste.trim(), 'Comment allez');
  });

  test('les nombres décimaux ne sont pas coupés', () => {
    assert.deepEqual(decouperEnPhrases('Le taux est de 4.95 pour cent.'),
      ['Le taux est de 4.95 pour cent.']);
  });

  test('les abréviations courantes ne coupent pas la phrase', () => {
    assert.deepEqual(decouperEnPhrases('M. Dupont arrive demain.'), ['M. Dupont arrive demain.']);
  });

  test('la ponctuation multiple reste groupée', () => {
    assert.deepEqual(decouperEnPhrases('Vraiment ?! Oui…'), ['Vraiment ?!', 'Oui…']);
  });
});

/* ───────────────────────── File de lecture ───────────────────────── */

/** Parleur factice : enregistre chaque phrase et garde de quoi la terminer. */
function parleurFactice() {
  const dites: string[] = [];
  const fins: Array<() => void> = [];
  const parler = (texte: string, fin: () => void) => {
    dites.push(texte);
    fins.push(fin);
  };
  const terminerCourante = () => fins.shift()?.();
  return { dites, terminerCourante, parler };
}

describe('File de lecture', () => {
  test('seules les phrases complètes sont lues pendant le flux', () => {
    const p = parleurFactice();
    const file = new FileParole(p.parler, () => {});
    file.ajouter('Bonjour. Comment allez');
    assert.deepEqual(p.dites, ['Bonjour.']);
    assert.equal(file.enLecture, true);
  });

  test('la fin du flux lit le reste, puis signale la fin une seule fois', () => {
    const p = parleurFactice();
    let fins = 0;
    const file = new FileParole(p.parler, () => {});
    file.surFin = () => fins++;
    file.ajouter('Bonjour. Comment');
    p.terminerCourante();
    assert.equal(fins, 0, 'pas de fin tant que le flux continue');
    file.terminer();
    assert.deepEqual(p.dites, ['Bonjour.', 'Comment']);
    p.terminerCourante();
    assert.equal(fins, 1);
    p.terminerCourante();
    assert.equal(fins, 1, 'la fin n’est pas signalée deux fois');
  });

  test('les phrases sont lues dans l’ordre, une à la fois', () => {
    const p = parleurFactice();
    const file = new FileParole(p.parler, () => {});
    file.ajouter('Un. Deux. Trois');
    assert.deepEqual(p.dites, ['Un.']);
    p.terminerCourante();
    assert.deepEqual(p.dites, ['Un.', 'Deux.']);
    p.terminerCourante();
    file.terminer();
    assert.deepEqual(p.dites, ['Un.', 'Deux.', 'Trois']);
  });

  test('interrompre vide la file et n’appelle pas la fin', () => {
    const p = parleurFactice();
    let arrets = 0;
    let fins = 0;
    const file = new FileParole(p.parler, () => arrets++);
    file.surFin = () => fins++;
    file.ajouter('Un. Deux');
    file.interrompre();
    assert.equal(arrets, 1);
    // Le parleur factice n'appelle pas la fin : rien ne doit repartir.
    p.terminerCourante();
    assert.deepEqual(p.dites, ['Un.']);
    assert.equal(fins, 0);
  });

  test('après reprise, une nouvelle réponse peut être lue', () => {
    const p = parleurFactice();
    let fins = 0;
    const file = new FileParole(p.parler, () => {});
    file.surFin = () => fins++;
    file.interrompre();
    file.reprendre();
    file.ajouter('Nouvelle réponse.');
    assert.deepEqual(p.dites, ['Nouvelle réponse.']);
    p.terminerCourante();
    file.terminer();
    assert.equal(fins, 1);
  });

  test('sans phrase à lire, la fin est tout de même signalée', () => {
    const p = parleurFactice();
    let fins = 0;
    const file = new FileParole(p.parler, () => {});
    file.surFin = () => fins++;
    file.terminer();
    assert.equal(fins, 1);
    assert.deepEqual(p.dites, []);
  });
});

/* ───────────────────────── Chien de garde ───────────────────────── */

describe('Délai maximal d’une phrase', () => {
  test('jamais moins de six secondes, même pour un mot', () => {
    assert.equal(delaiMaxParole('Oui.'), 6000);
    assert.equal(delaiMaxParole(''), 6000);
  });

  test('proportionnel au texte, mais borné à deux minutes', () => {
    assert.equal(delaiMaxParole('a'.repeat(200)), 24_000);
    assert.equal(delaiMaxParole('a'.repeat(5000)), 120_000);
  });
});

/* ───────────────────────── Absence d'API ───────────────────────── */

describe('Hors navigateur', () => {
  test('sans API vocale, on le dit au lieu de planter', () => {
    assert.equal(demarrerEcoute({ langue: 'fr-FR', onFinal: () => {} }), null);
  });
});
