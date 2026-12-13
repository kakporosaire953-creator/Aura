/**
 * Registre des langues d'AURA.
 *
 * Règle : **aucune capacité n'est déclarée parce qu'un code de langue existe**.
 * Une langue n'entre en production qu'avec des tests, et en expérimental
 * qu'avec un jeu d'évaluation publié et une revue humaine.
 *
 * Le Fon est la première langue locale visée. Il est ici en `preparation` :
 * aucune donnée autorisée n'a été évaluée, aucun locuteur n'a validé de
 * résultat. L'annoncer comme maîtrisé serait un mensonge.
 */
import type { EtatTache, Langue, LangueId, StatutLangue, TachesLangue } from './types.js';

const NON_EVALUE: TachesLangue = {
  comprehension: 'non-evalue',
  generation: 'non-evalue',
  traduction: 'non-evalue',
  asr: 'non-evalue',
  tts: 'non-evalue',
};

export const LANGUES: Record<LangueId, Langue> = {
  fr: {
    id: 'fr',
    nom: { fr: 'Français', en: 'French' },
    statut: 'production',
    variantes: ['fr-FR', 'fr-BJ'],
    script: 'latin',
    taches: {
      comprehension: 'production',
      generation: 'production',
      traduction: 'production',
      asr: 'teste',
      tts: 'teste',
    },
    evaluations: [],
    limitations: [
      {
        fr: 'La dictée et la lecture dépendent du navigateur, pas d’un modèle AURA.',
        en: 'Dictation and speech depend on the browser, not on an AURA model.',
      },
    ],
  },
  en: {
    id: 'en',
    nom: { fr: 'Anglais', en: 'English' },
    statut: 'production',
    variantes: ['en-GB', 'en-US'],
    script: 'latin',
    taches: {
      comprehension: 'production',
      generation: 'production',
      traduction: 'production',
      asr: 'teste',
      tts: 'teste',
    },
    evaluations: [],
    limitations: [
      {
        fr: 'Interface traduite, mais certaines aides contextuelles restent rédigées en français.',
        en: 'The interface is translated, but some contextual help remains written in French.',
      },
    ],
  },
  fon: {
    id: 'fon',
    nom: { fr: 'Fon', en: 'Fon' },
    endonyme: 'Fɔngbè',
    statut: 'preparation',
    variantes: ['fongbe', 'fon-gbe'],
    script: 'latin avec diacritiques (ɖ, ɛ, ɔ) et tons',
    taches: { ...NON_EVALUE },
    evaluations: [],
    limitations: [
      {
        fr: 'Aucun corpus autorisé n’a été évalué et aucun locuteur n’a validé de résultat : AURA ne répond pas encore en Fon.',
        en: 'No authorised corpus has been evaluated and no native speaker has validated any output: AURA does not answer in Fon yet.',
      },
      {
        fr: 'Les tons et les caractères ɖ, ɛ, ɔ ne doivent jamais être supprimés lors d’un traitement.',
        en: 'Tones and the characters ɖ, ɛ, ɔ must never be stripped during processing.',
      },
    ],
  },
  yoruba: {
    id: 'yoruba',
    nom: { fr: 'Yoruba', en: 'Yoruba' },
    endonyme: 'Yorùbá',
    statut: 'preparation',
    variantes: ['yoruba-BJ', 'yoruba-NG'],
    script: 'latin avec diacritiques et tons',
    taches: { ...NON_EVALUE },
    evaluations: [],
    limitations: [
      {
        fr: 'Aucune ressource vérifiée ni autorisée à ce jour : simple entrée de registre.',
        en: 'No verified or authorised resource to date: registry entry only.',
      },
    ],
  },
  dendi: {
    id: 'dendi',
    nom: { fr: 'Dendi', en: 'Dendi' },
    statut: 'preparation',
    variantes: [],
    script: 'latin',
    taches: { ...NON_EVALUE },
    evaluations: [],
    limitations: [
      {
        fr: 'Orthographe et variantes non établies : rien ne doit être affirmé.',
        en: 'Spelling and variants are not established: nothing should be asserted.',
      },
    ],
  },
  bariba: {
    id: 'bariba',
    nom: { fr: 'Bariba', en: 'Bariba' },
    endonyme: 'Baatɔnum',
    statut: 'preparation',
    variantes: [],
    script: 'latin',
    taches: { ...NON_EVALUE },
    evaluations: [],
    limitations: [
      {
        fr: 'Orthographe et variantes non établies : rien ne doit être affirmé.',
        en: 'Spelling and variants are not established: nothing should be asserted.',
      },
    ],
  },
};

export const ORDRE_LANGUES: LangueId[] = ['fr', 'en', 'fon', 'yoruba', 'dendi', 'bariba'];

export function estLangueId(valeur: unknown): valeur is LangueId {
  return typeof valeur === 'string' && (ORDRE_LANGUES as string[]).includes(valeur);
}

export function langue(id: LangueId): Langue {
  return LANGUES[id];
}

/**
 * Langues réellement utilisables pour une tâche donnée.
 *
 * C'est la seule fonction à interroger avant d'annoncer une compétence :
 * elle ne consulte que des états mesurés, jamais un code de langue.
 */
export function languesPour(tache: keyof TachesLangue, minimum: EtatTache = 'teste'): LangueId[] {
  const rang: Record<EtatTache, number> = { 'non-evalue': 0, teste: 1, production: 2 };
  return ORDRE_LANGUES.filter((id) => rang[LANGUES[id].taches[tache]] >= rang[minimum]);
}

/** Langues sélectionnables dans l'interface (production ou expérimental autorisé). */
export function languesSelectionnables(): LangueId[] {
  return ORDRE_LANGUES.filter((id) => {
    const s: StatutLangue = LANGUES[id].statut;
    return s === 'production' || s === 'experimental';
  });
}

/**
 * Vue publique du registre : ce que l'interface peut afficher sans mentir.
 * Aucune donnée interne, aucun secret — uniquement des états déclarés.
 */
export function registrePublic() {
  return ORDRE_LANGUES.map((id) => {
    const l = LANGUES[id];
    return {
      id: l.id,
      nom: l.nom,
      ...(l.endonyme ? { endonyme: l.endonyme } : {}),
      statut: l.statut,
      variantes: l.variantes,
      script: l.script,
      taches: l.taches,
      evaluations: l.evaluations.length,
      limitations: l.limitations,
    };
  });
}
