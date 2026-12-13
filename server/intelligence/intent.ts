/**
 * Détection d'intention — règles déterministes, aucun appel IA.
 *
 * Pourquoi des règles d'abord : elles sont testables, instantanées, gratuites
 * et explicables. Un classificateur par modèle ne se justifie que si les
 * règles échouent de façon mesurée ; ce n'est pas démontré aujourd'hui.
 *
 * Le détecteur ne voit **jamais** les mémoires, le projet ni l'historique :
 * il classe la demande du tour, rien d'autre. Les raisons qu'il renvoie sont
 * des étiquettes techniques, sans un mot du message.
 */
import type {
  CapaciteRequise,
  Detection,
  IntentionAura,
  StyleAura,
} from './types.js';

type Motif = {
  intention: IntentionAura;
  /** Poids du signal : 0,5 = indice, 0,9 = signal presque certain. */
  poids: number;
  /** Étiquette technique, sans contenu utilisateur. */
  code: string;
  re: RegExp;
};

/** Signaux français et anglais, volontairement prudents. */
const MOTIFS: Motif[] = [
  // ── Traduction ────────────────────────────────────────────────────────
  { intention: 'traduction', poids: 0.9, code: 'motif:traduction', re: /\b(tradui(s|re|rez|sez)|traduction|translate|translation)\b/i },
  { intention: 'traduction', poids: 0.5, code: 'motif:langue-cible', re: /\b(en|vers|to|into)\s+(fon|yoruba|anglais|fran[cç]ais|english|french)\b/i },

  // ── Actualité / fait vérifiable maintenant ────────────────────────────
  { intention: 'recherche_actuelle', poids: 0.8, code: 'motif:actualite', re: /\b(aujourd'?hui|hier|actualit[ée]s?|derni[eè]res? (nouvelles|infos)|r[ée]cemment|en ce moment|actuellement|news|latest|current)\b/i },
  { intention: 'recherche_actuelle', poids: 0.7, code: 'motif:frais', re: /\b(prix|tarif|co[ûu]t|m[ée]t[ée]o|score|r[ée]sultat|cours (du|de l)|taux de change)\b/i },
  { intention: 'recherche_actuelle', poids: 0.6, code: 'motif:date-recente', re: /\b(20(2[4-9]|3[0-9]))\b/ },
  { intention: 'recherche_actuelle', poids: 0.6, code: 'motif:verification', re: /\b(v[ée]rifie|v[ée]rifier|check)\b.*\b(en ligne|internet|web|source)\b/i },

  // ── Code ──────────────────────────────────────────────────────────────
  { intention: 'code', poids: 0.9, code: 'motif:code', re: /```|\b(function|const |let |import |class |def |SELECT |INSERT )/ },
  { intention: 'code', poids: 0.7, code: 'motif:technique', re: /\b(bug|stack ?trace|exception|compile|d[ée]bogue[rz]?|refactor|regex|api rest|endpoint|typescript|javascript|python|react|node|sql|css|html|git)\b/i },
  { intention: 'code', poids: 0.5, code: 'motif:erreur', re: /\b(erreur|error|crash|ne fonctionne pas|does not work|broken)\b/i },

  // ── Création de livrable ──────────────────────────────────────────────
  { intention: 'creation', poids: 0.8, code: 'motif:redaction', re: /\b(r[ée]dige|r[ée]diger|écris|ecris|write|draft)\b/i },
  { intention: 'creation', poids: 0.6, code: 'motif:livrable', re: /\b(rapport|pr[ée]sentation|article|lettre|communiqu[ée]|page (web|d'?accueil)|site (web|vitrine)|post|pitch|m[ée]mo|business plan)\b/i },
  { intention: 'creation', poids: 0.5, code: 'motif:document', re: /\b(document|dossier|brochure|flyer|affiche)\b/i },

  // ── Planification ─────────────────────────────────────────────────────
  { intention: 'planification', poids: 0.8, code: 'motif:plan', re: /\b(planifie[rz]?|planification|roadmap|jalons?|[ée]tapes?|organise[rz]?|d[ée]compose[rz]?|sous-t[âa]ches?|plan d'action)\b/i },
  { intention: 'planification', poids: 0.5, code: 'motif:objectif', re: /\b(lancer|lancement|objectif|projet)\b.*\b([ée]tapes?|plan|calendrier|semaines?)\b/i },

  // ── Explication / apprentissage ───────────────────────────────────────
  { intention: 'explication', poids: 0.8, code: 'motif:explication', re: /\b(explique[rz]?[- ]?moi|explique[rz]?|pourquoi|how does|why does|explain)\b/i },
  { intention: 'explication', poids: 0.7, code: 'motif:definition', re: /\b(c'?est quoi|qu'?est[- ]ce que|que signifie|d[ée]finition de|difference entre|diff[ée]rence entre|what is)\b/i },
  { intention: 'explication', poids: 0.5, code: 'motif:apprentissage', re: /\b(comment (ça )?(marche|fonctionne)|how (does|do) .* work|apprends?[- ]moi|m'?apprendre)\b/i },

  // ── Conversation simple ───────────────────────────────────────────────
  { intention: 'conversation', poids: 0.6, code: 'motif:salutation', re: /^\s*(bonjour|salut|hello|hi|bonsoir|merci|ça va|coucou)\b/i },
];

/** Une demande d'action sur le workspace : proposée, jamais exécutée seule. */
const MOTIF_ACTION = /\b(cr[ée]e[rz]? (un|une) (projet|mission|t[âa]che)|ajoute (une|un) (mission|projet|t[âa]che))\b/i;

const STYLE_PAR_INTENTION: Record<IntentionAura, StyleAura> = {
  conversation: 'naturel',
  explication: 'pedagogique',
  code: 'professionnel',
  recherche_actuelle: 'professionnel',
  analyse_visuelle: 'naturel',
  traduction: 'naturel',
  creation: 'creatif',
  planification: 'professionnel',
  ambigu: 'naturel',
};

const CAPACITES_PAR_INTENTION: Record<IntentionAura, CapaciteRequise[]> = {
  conversation: ['texte'],
  explication: ['texte'],
  code: ['texte'],
  recherche_actuelle: ['texte', 'sources'],
  analyse_visuelle: ['texte', 'vision'],
  traduction: ['texte'],
  creation: ['texte', 'structure'],
  planification: ['texte', 'structure'],
  ambigu: ['texte'],
};

/** Mots d'une demande : sert uniquement à mesurer la consistance, pas le sens. */
function compterMots(question: string): number {
  return question
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .split(/\s+/u)
    .filter(Boolean).length;
}

/**
 * La demande est-elle trop vague pour agir ?
 *
 * Un « ok », un « et alors ? », un « ? » seul : rien ne permet de choisir une
 * action ni une recherche. On le dit, on ne devine pas.
 */
function estVague(question: string, mots: number): boolean {
  const t = question.trim();
  if (!t) return true;
  if (t.length <= 2) return true;
  if (mots <= 3 && /^(ok|oui|non|d'?accord|et alors|ensuite|continue|vas[- ]y|pourquoi|comment|\?+)$/i.test(t)) {
    return true;
  }
  return false;
}

export type OptionsDetection = {
  /** Texte du tour (peut être vide : image seule, ou régénération). */
  question: string;
  /** Mode technique demandé par l'interface. */
  mode?: 'conversation' | 'raisonnement' | 'code' | 'recherche' | 'image';
  /** Nombre d'images réellement jointes à ce tour. */
  images?: number;
};

export function detecterIntention(opts: OptionsDetection): Detection {
  const question = (opts.question ?? '').trim();
  const images = Math.max(0, opts.images ?? 0);
  const mots = compterMots(question);
  const scores = new Map<IntentionAura, { total: number; codes: string[] }>();

  const ajouter = (intention: IntentionAura, poids: number, code: string) => {
    const courant = scores.get(intention) ?? { total: 0, codes: [] };
    courant.total += poids;
    courant.codes.push(code);
    scores.set(intention, courant);
  };

  // Le mode explicite est le signal le plus fort : l'utilisateur a tranché.
  if (opts.mode === 'code') ajouter('code', 1, 'mode:code');
  if (opts.mode === 'recherche') ajouter('recherche_actuelle', 1, 'mode:recherche');
  // Une image jointe est un fait, pas une supposition.
  if (images > 0) ajouter('analyse_visuelle', 1, 'image:jointe');

  for (const motif of MOTIFS) {
    if (motif.re.test(question)) ajouter(motif.intention, motif.poids, motif.code);
  }
  if (MOTIF_ACTION.test(question)) ajouter('planification', 0.6, 'motif:action-workspace');

  const vague = estVague(question, mots) && images === 0 && opts.mode !== 'code';

  // Classement : score, puis priorité fixe (jamais l'ordre d'insertion, qui
  // dépendrait de la formulation).
  const PRIORITE: IntentionAura[] = [
    'analyse_visuelle',
    'recherche_actuelle',
    'traduction',
    'code',
    'creation',
    'planification',
    'explication',
    'conversation',
  ];
  const classe = [...scores.entries()]
    .sort((a, b) => {
      if (b[1].total !== a[1].total) return b[1].total - a[1].total;
      return PRIORITE.indexOf(a[0]) - PRIORITE.indexOf(b[0]);
    })
    .map(([intention, v]) => ({ intention, ...v }));

  const premier = classe[0];
  const second = classe[1];

  if (vague || !premier) {
    return {
      intention: 'ambigu',
      confiance: vague ? 0.7 : 0.5,
      sousIntentions: [],
      capacites: ['texte'],
      clarification: vague,
      styleSuggere: STYLE_PAR_INTENTION.ambigu,
      raisons: vague ? ['motif:demande-vague'] : ['aucun-signal'],
    };
  }

  // Deux lectures concurrentes et aucun signal fort : on ne tranche pas.
  const exAequo = second !== undefined && Math.abs(second.total - premier.total) < 0.15 && premier.total < 0.9;
  if (exAequo) {
    return {
      intention: 'ambigu',
      confiance: 0.5,
      sousIntentions: [premier.intention, second.intention],
      capacites: ['texte'],
      clarification: true,
      styleSuggere: STYLE_PAR_INTENTION.ambigu,
      raisons: [...premier.codes, ...second.codes, 'motif:concurrence'],
    };
  }

  // Confiance bornée : 0,5 au minimum pour un signal unique, jamais 1 (une
  // règle n'est pas une certitude).
  const force = Math.min(1, premier.total / 1.8);
  const confiance = Math.min(0.95, 0.5 + 0.45 * force);

  return {
    intention: premier.intention,
    confiance: Number(confiance.toFixed(2)),
    sousIntentions: classe.slice(1).map((c) => c.intention).filter((i) => i !== 'conversation'),
    capacites: CAPACITES_PAR_INTENTION[premier.intention],
    clarification: false,
    styleSuggere: STYLE_PAR_INTENTION[premier.intention],
    raisons: premier.codes,
  };
}
