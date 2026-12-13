/**
 * Styles de réponse d'AURA — centralisés, versions, traçables.
 *
 * Le style décrit la **personnalité** ; la longueur reste gouvernée par les
 * préférences existantes (`concis` / `detaille`), qui ne sont ni supprimées ni
 * réinterprétées. Un compte créé avant cette couche garde exactement le même
 * comportement, sauf s'il choisit un style.
 */
import type { ChoixStyle, Detection, StyleAura, StyleResolu } from './types.js';

type Preference = 'concis' | 'detaille' | 'pedagogique';

export const STYLES: StyleAura[] = ['professionnel', 'pedagogique', 'naturel', 'creatif'];

export const LIBELLES_STYLE: Record<StyleAura, { fr: string; en: string }> = {
  professionnel: { fr: 'Professionnel', en: 'Professional' },
  pedagogique: { fr: 'Pédagogique', en: 'Teaching' },
  naturel: { fr: 'Naturel', en: 'Natural' },
  creatif: { fr: 'Créatif', en: 'Creative' },
};

/**
 * Instructions envoyées au modèle. Chacune est courte et **contraignante** :
 * une consigne vague produit exactement ce qu'on voulait éviter.
 */
const INSTRUCTIONS: Record<StyleAura, { fr: string; en: string }> = {
  professionnel: {
    fr: "Style professionnel : va droit au but, structure en parties courtes quand c'est utile, vocabulaire précis, aucun remplissage. Le résultat doit être réutilisable tel quel (document, message, plan). N'invente jamais de chiffre ni de référence : signale ce qui manque.",
    en: 'Professional style: direct, short sections when useful, precise vocabulary, no filler. The output should be reusable as-is. Never invent figures or references: state what is missing.',
  },
  pedagogique: {
    fr: "Style pédagogique : progresse du connu vers l'inconnu, une idée par étape, une analogie quand elle éclaire vraiment, un exemple concret, puis une vérification de compréhension. N'infantilise pas : ne réexplique pas ce que la personne maîtrise déjà, et ne simplifie pas au point de devenir faux.",
    en: 'Teaching style: move from known to unknown, one idea per step, an analogy only when it clarifies, a concrete example, then a comprehension check. Never condescend or oversimplify into inaccuracy.',
  },
  naturel: {
    fr: "Style naturel : conversation fluide, chaleur mesurée, phrases lisibles. Adapte-toi au registre de la personne sans l'imiter ni forcer l'argot, sans emphase commerciale. Reste honnête : l'aisance ne remplace pas une source.",
    en: "Natural style: fluid conversation, measured warmth, readable sentences. Adapt to the person's register without imitating it or forcing slang. Warmth never replaces a source.",
  },
  creatif: {
    fr: "Style créatif : propose des angles, des variantes et des formulations originales, en explorant plusieurs directions quand c'est utile. Une idée inventée reste une proposition — jamais un fait, un chiffre ou une citation. Signale clairement ce qui est une hypothèse.",
    en: 'Creative style: offer angles, variants and original phrasing, exploring several directions when useful. An invented idea stays a proposal, never a fact, figure or citation. Mark hypotheses clearly.',
  },
};

/** Accepte `professionnel`, `pedagogique`, `naturel`, `creatif`, `auto` (+ anglais). */
export function normaliserStyle(brut: unknown): ChoixStyle | null {
  if (typeof brut !== 'string') return null;
  const v = brut.trim().toLowerCase();
  const table: Record<string, ChoixStyle> = {
    auto: 'auto',
    professionnel: 'professionnel',
    professional: 'professionnel',
    pedagogique: 'pedagogique',
    pédagogique: 'pedagogique',
    teaching: 'pedagogique',
    naturel: 'naturel',
    natural: 'naturel',
    creatif: 'creatif',
    créatif: 'creatif',
    creative: 'creatif',
  };
  return table[v] ?? null;
}

export function instructionStyle(style: StyleAura, langue: 'fr' | 'en'): string {
  const t = INSTRUCTIONS[style];
  return langue === 'en' ? t.en : t.fr;
}

/**
 * Priorité des décisions — dans cet ordre, jamais autrement :
 *
 *  1. le choix explicite de la personne (`style` dans le message) ;
 *  2. une préférence **pédagogique** déjà enregistrée (elle exprime une
 *     intention durable, elle prime sur une détection de tour) ;
 *  3. la détection automatique de ce tour.
 *
 * `concis` et `detaille` ne sont pas des styles : ils règlent la longueur et
 * continuent de le faire, sans être traduits en personnalité.
 */
export function resoudreStyle(opts: {
  explicite?: unknown;
  preference?: Preference;
  detection: Detection;
}): StyleResolu {
  const choix = normaliserStyle(opts.explicite);
  if (choix && choix !== 'auto') return { style: choix, source: 'utilisateur' };
  if (opts.preference === 'pedagogique') return { style: 'pedagogique', source: 'preference' };
  return { style: opts.detection.styleSuggere, source: 'auto' };
}
