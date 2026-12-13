/**
 * Détection de langue — heuristique, honnête sur son incertitude.
 *
 * Aucun appel modèle : la détection est locale, instantanée et gratuite. Elle
 * ne prétend pas être un classifieur : elle rend une langue **probable**, une
 * confiance et un drapeau `incertain`. L'appelant doit traiter l'incertitude,
 * pas la masquer.
 *
 * Rappel de conception : un code de langue ne prouve aucune compétence. Ici on
 * détecte seulement ce que la personne **écrit**, pour ne pas lui répondre
 * dans une langue qu'elle n'a pas choisie.
 */
import type { DetectionLangue, LangueId } from './types.js';

/** Caractères propres aux écritures fon/yoruba : leur présence est un signal fort. */
const CARACTERES_LOCAUX = /[ɖƉɛƐɔƆ]/u;
const TONS = /[\u0300\u0301\u030C]/u; // accents combinants : grave, aigu, caron

const MOTS: Record<Exclude<LangueId, 'yoruba' | 'dendi' | 'bariba'>, { poids: number; liste: Set<string> }> = {
  fr: {
    poids: 1,
    liste: new Set([
      'le', 'la', 'les', 'des', 'une', 'un', 'du', 'est', 'sont', 'que', 'qui', 'quoi',
      'comment', 'pourquoi', 'je', 'tu', 'vous', 'nous', 'mon', 'ma', 'mes', 'avec',
      'pour', 'dans', 'sur', 'pas', 'plus', 'mais', 'donc', 'cette', 'ces', 'au', 'aux',
      'bonjour', 'merci', 'peux', 'veux', 'faut', 'être', 'avoir',
    ]),
  },
  en: {
    poids: 1,
    liste: new Set([
      'the', 'and', 'is', 'are', 'was', 'were', 'what', 'how', 'why', 'when', 'where',
      'you', 'your', 'i', 'my', 'me', 'we', 'they', 'this', 'that', 'these', 'those',
      'can', 'could', 'should', 'would', 'please', 'with', 'without', 'from', 'about',
      'hello', 'thanks', 'need', 'want', 'make', 'give',
    ]),
  },
  fon: {
    poids: 2,
    liste: new Set([
      'un', 'mi', 'nu', 'na', 'bɛ', 'wɛ', 'nɔ', 'kpɔ', 'gbɛ', 'awɔn', 'xwe', 'hwe',
      'ɖo', 'tɔn', 'tɛ', 'mɛ', 'sin', 'yi', 'wa', 'do', 'kplɔn', 'fɔngbe', 'fɔngbè',
    ]),
  },
};

/** Un mot isolé très court ne suffit pas : « un » est aussi français. */
const MOTS_AMBIGUS = new Set(['un', 'do', 'wa', 'yi', 'na', 'tɛ', 'sin']);

function motsDe(texte: string): string[] {
  return texte
    .toLowerCase()
    .split(/[^\p{L}\p{M}]+/u)
    .filter((m) => m.length >= 2);
}

export type OptionsDetectionLangue = {
  /** Langue explicitement choisie : elle prime et n'est jamais contredite. */
  forcee?: LangueId | null;
  /** Langue de l'interface, utilisée seulement comme repli prudent. */
  defaut?: LangueId;
};

export function detecterLangue(texte: string, opts: OptionsDetectionLangue = {}): DetectionLangue {
  const defaut = opts.defaut ?? 'fr';
  if (opts.forcee) {
    return { langue: opts.forcee, confiance: 1, incertain: false, alternatives: [], raisons: ['langue:forcee'] };
  }

  const t = (texte ?? '').trim();
  if (!t) {
    return { langue: defaut, confiance: 0.3, incertain: true, alternatives: [], raisons: ['texte:vide'] };
  }

  const mots = motsDe(t);
  const scores: Record<'fr' | 'en' | 'fon', number> = { fr: 0, en: 0, fon: 0 };
  const raisons: string[] = [];
  // Un mot ambigu (« un », « na »…) ne vaut pas un indice : sans aucun mot
  // discriminant ni caractère local, la confiance est plafonnée.
  let indicesForts = 0;

  if (CARACTERES_LOCAUX.test(t)) {
    scores.fon += 3;
    indicesForts += 2;
    raisons.push('signal:caracteres-fon');
  }
  if (TONS.test(t.normalize('NFD'))) {
    // Les tons existent aussi en français (è, é) : indice faible seulement.
    scores.fon += 0.5;
    raisons.push('signal:tons');
  }

  for (const mot of mots) {
    for (const langue of ['fr', 'en', 'fon'] as const) {
      const table = MOTS[langue];
      if (!table.liste.has(mot)) continue;
      const ambigu = MOTS_AMBIGUS.has(mot);
      scores[langue] += table.poids * (ambigu ? 0.35 : 1);
      if (!ambigu) indicesForts++;
    }
  }

  // Normalisation par la longueur : une phrase longue ne gagne pas par volume.
  const diviseur = Math.max(3, Math.min(mots.length, 12));
  const classe = (Object.entries(scores) as Array<['fr' | 'en' | 'fon', number]>)
    .map(([langue, brut]) => ({ langue, score: brut / diviseur }))
    .sort((a, b) => b.score - a.score);

  const premier = classe[0];
  const second = classe[1];

  if (premier.score < 0.12) {
    // Rien de reconnaissable : on ne devine pas au-delà du repli déclaré.
    return {
      langue: defaut,
      confiance: 0.35,
      incertain: true,
      alternatives: [],
      raisons: [...raisons, 'signal:aucun'],
    };
  }

  const marge = premier.score - (second?.score ?? 0);
  let confiance = Math.max(0.2, Math.min(0.95, 0.45 + premier.score * 0.6 + marge * 0.8));
  // Aucun mot discriminant : la langue reste une hypothèse faible.
  if (indicesForts === 0) {
    confiance = Math.min(confiance, 0.4);
    raisons.push('signal:indices-faibles');
  }
  const incertain = marge < 0.15 || confiance < 0.55;

  return {
    langue: premier.langue,
    confiance: Number(confiance.toFixed(2)),
    incertain,
    alternatives: incertain && second && second.score > 0 ? [second.langue] : [],
    raisons: [...raisons, `signal:${premier.langue}`],
  };
}
