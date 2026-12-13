/**
 * Normalisation linguistique — **sans jamais détruire l'écriture**.
 *
 * Le référentiel documentaire retire les accents pour comparer des mots
 * français (`mots()` dans `server/savoir/texte.ts`). Ce n'est **pas** la même
 * chose ici : réduire « ɖɛ̀ » à « dɛ » ou à « de » détruirait du sens en Fon.
 *
 * Règle : l'original est conservé intact ; toute forme dérivée est explicite,
 * versionnée et réversible. Aucun diacritique, aucun ton, aucun caractère
 * spécial n'est supprimé.
 */
import type { LangueId } from './types.js';

export type Normalisation = {
  /** Texte d'origine, octet pour octet (hors rien). */
  original: string;
  /** Forme de travail : espaces et guillemets normalisés, casse et accents intacts. */
  derive: string;
  /** Forme de comparaison : minuscules, accents et tons **conservés**. */
  cle: string;
  /** Règles réellement appliquées, pour la traçabilité. */
  regles: string[];
};

const REGLES_VERSION = 'norm-1';

/** Caractères invisibles qui cassent une recherche sans rien apporter. */
const INVISIBLES = /[\u200B-\u200D\uFEFF\u00AD]/gu;

export function normaliserLangue(texte: string, _langue: LangueId = 'fr'): Normalisation {
  const original = typeof texte === 'string' ? texte : '';
  const regles: string[] = [`version:${REGLES_VERSION}`];

  let derive = original.replace(INVISIBLES, '');
  if (derive !== original) regles.push('retrait:caracteres-invisibles');

  const avantGuillemets = derive;
  derive = derive
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\u00A0/g, ' ');
  if (derive !== avantGuillemets) regles.push('unification:guillemets-et-tirets');

  const avantEspaces = derive;
  derive = derive.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
  if (derive !== avantEspaces) regles.push('espaces:normalises');

  // NFC : recompose les accents décomposés sans en perdre un seul. On ne
  // décompose ni ne filtre — c'est la seule opération Unicode autorisée ici.
  const avantNfc = derive;
  derive = derive.normalize('NFC');
  if (derive !== avantNfc) regles.push('unicode:nfc');

  return {
    original,
    derive,
    // Minuscules uniquement : aucun retrait de diacritique, aucun ton perdu.
    cle: derive.toLowerCase(),
    regles,
  };
}

/**
 * Le texte contient-il des caractères que la normalisation ne doit jamais
 * toucher ? Sert de garde-fou dans les tests et l'indexation linguistique.
 */
export function contientCaracteresSensibles(texte: string): boolean {
  return /[ɖƉɛƐɔƆ\u0300-\u036F]/u.test(texte);
}
