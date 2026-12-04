/**
 * Voix — enveloppe typée de la reconnaissance et de la synthèse vocales du
 * navigateur.
 *
 * Principes :
 *  - rien n'est simulé : si le navigateur ne fournit pas l'API, on le dit ;
 *  - aucune donnée audio ne passe par AURA : la reconnaissance est faite par
 *    le navigateur, seul le texte rejoint le serveur ;
 *  - la lecture se fait phrase par phrase, pour pouvoir être interrompue ;
 *  - aucune clé, aucun appel réseau, aucun coût.
 *
 * Ce module ne touche ni `window` ni le DOM à l'import : il est testable en
 * Node (voir `tests/voix.test.ts`).
 */

/* ───────────────────────── Détection ───────────────────────── */

type FenetreVocale = {
  speechSynthesis?: SpeechSynthesis;
  SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance;
  SpeechRecognition?: new () => RecoNavigateur;
  webkitSpeechRecognition?: new () => RecoNavigateur;
};

/** Sous-ensemble de `SpeechRecognition` réellement utilisé ici. */
export type RecoNavigateur = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: RecoEvenement) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

export type RecoEvenement = {
  resultIndex: number;
  results: ArrayLike<
    ArrayLike<{ transcript: string }> & { isFinal?: boolean }
  >;
};

function fenetre(): FenetreVocale | null {
  return typeof window === 'undefined' ? null : (window as unknown as FenetreVocale);
}

export function syntheseDisponible(): boolean {
  const w = fenetre();
  return Boolean(w?.speechSynthesis && w?.SpeechSynthesisUtterance);
}

export function reconnaissanceDisponible(): boolean {
  const w = fenetre();
  return Boolean(w?.SpeechRecognition ?? w?.webkitSpeechRecognition);
}

/* ─────────────────────── Texte pour l'oreille ─────────────────────── */

/**
 * Nettoie un fragment Markdown avant lecture : le Markdown est fait pour les
 * yeux. Sans ce nettoyage, l'assistant lirait « astérisque astérisque », les
 * URL et les blocs de code.
 */
export function nettoyerPourLecture(markdown: string): string {
  let t = markdown;
  // Blocs de code : jamais lus à voix haute (ils n'ont pas de sens oral).
  t = t.replace(/```[\s\S]*?```/g, ' ');
  // Citations de sources : [S1], [S2]…
  t = t.replace(/\[S\d+\]/gi, ' ');
  // Images puis liens : on garde le texte, pas l'adresse.
  t = t.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  t = t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  // Titres, listes, citations en bloc.
  t = t.replace(/^\s{0,3}#{1,6}\s*/gm, '');
  t = t.replace(/^\s{0,3}>\s?/gm, '');
  t = t.replace(/^\s{0,3}[-*+]\s+/gm, '');
  // Emphase et code en ligne.
  t = t.replace(/`([^`]*)`/g, '$1');
  t = t.replace(/(\*\*|__)(.*?)\1/g, '$2');
  t = t.replace(/(\*|_)(.*?)\1/g, '$2');
  t = t.replace(/~~(.*?)~~/g, '$1');
  // Balises HTML résiduelles.
  t = t.replace(/<[^>]+>/g, ' ');
  // Adresses : illisibles à l'oral.
  t = t.replace(/https?:\/\/\S+/gi, ' ');
  // Tableaux : les barres deviennent des pauses.
  t = t.replace(/\|/g, ' ');
  // Une suppression ne doit pas laisser « habitants . » dans la bouche.
  // On ne touche ni au « : » ni au « ! » français, qui gardent leur espace.
  t = t.replace(/\s+([.,])/g, '$1');
  return t.replace(/\s+/g, ' ').trim();
}

/**
 * Découpe un texte en phrases complètes, sans jamais couper un nombre
 * décimal (« 4.95 ») ni une abréviation courante (« M. »).
 *
 * Renvoie les phrases terminées et le reste (phrase en cours).
 */
export function extrairePhrases(texte: string): { phrases: string[]; reste: string } {
  const phrases: string[] = [];
  let debut = 0;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    const finDePhrase = c === '.' || c === '!' || c === '?' || c === '…';
    if (!finDePhrase) continue;
    // Un point suivi d'un chiffre n'est pas une fin (décimal, version).
    const suivant = texte[i + 1] ?? '';
    if (c === '.' && /[0-9]/.test(suivant)) continue;
    // Abréviations : « M. », « Mme. », « etc. », « env. »
    if (c === '.' && /(?:^|\s)(?:M|MM|Mme|Mlle|Dr|St|env|etc|cf|p|ex)$/i.test(texte.slice(debut, i))) {
      continue;
    }
    // On absorbe la ponctuation finale multiple et les guillemets fermants.
    let j = i;
    while (j + 1 < texte.length && /[.!?…"'»)]/.test(texte[j + 1])) j++;
    const brute = texte.slice(debut, j + 1).trim();
    // Une phrase doit contenir autre chose que de la ponctuation.
    if (/[\p{L}\p{N}]/u.test(brute)) phrases.push(brute);
    debut = j + 1;
    while (debut < texte.length && /\s/.test(texte[debut])) debut++;
    i = debut - 1;
  }
  return { phrases, reste: texte.slice(debut) };
}

export function decouperEnPhrases(texte: string): string[] {
  const { phrases, reste } = extrairePhrases(texte);
  const dernier = reste.trim();
  return dernier ? [...phrases, dernier] : phrases;
}

/* ───────────────────────── File de lecture ───────────────────────── */

export type Parleur = (texte: string, fin: () => void) => void;

/**
 * File de phrases à lire. Elle reçoit le texte au fil du streaming, ne lit
 * que des phrases complètes, et peut être interrompue à tout moment.
 *
 * Le « parleur » est injecté : en production il utilise `speechSynthesis`,
 * en test une fonction qui enregistre les phrases.
 */
export class FileParole {
  private tampon = '';
  private file: string[] = [];
  private occupe = false;
  private coupe = false;
  private fluxTermine = false;
  private finSignalee = false;

  /** Appelé quand le flux est terminé et que plus rien ne reste à lire. */
  surFin: (() => void) | null = null;

  constructor(
    private readonly parler: Parleur,
    private readonly arreter: () => void,
  ) {}

  /** Vrai tant qu'une phrase est en cours de lecture ou en attente. */
  get enLecture(): boolean {
    return this.occupe || this.file.length > 0 || this.tampon.trim().length > 0;
  }

  /** Ajoute un morceau reçu du flux ; seules les phrases complètes partent. */
  ajouter(morceau: string): void {
    if (this.coupe || !morceau) return;
    if (this.fluxTermine) {
      // Nouvelle réponse : la file repart pour un tour.
      this.fluxTermine = false;
      this.finSignalee = false;
    }
    this.tampon += morceau;
    const { phrases, reste } = extrairePhrases(this.tampon);
    this.tampon = reste;
    if (!phrases.length) return;
    const propres = phrases.map(nettoyerPourLecture).filter(Boolean);
    if (!propres.length) return;
    this.file.push(...propres);
    this.pomper();
  }

  /** Fin du flux : ce qui reste du tampon est lu aussi. */
  terminer(): void {
    if (this.coupe) return;
    const reste = nettoyerPourLecture(this.tampon);
    this.tampon = '';
    if (reste) this.file.push(reste);
    this.fluxTermine = true;
    this.pomper();
  }

  /** Coupe net : plus rien ne sera lu, y compris les phrases en attente. */
  interrompre(): void {
    this.coupe = true;
    this.file = [];
    this.tampon = '';
    this.occupe = false;
    this.arreter();
  }

  /** Réautorise la lecture après une interruption. */
  reprendre(): void {
    this.coupe = false;
    this.finSignalee = false;
  }

  private pomper(): void {
    if (this.occupe || this.coupe) return;
    const phrase = this.file.shift();
    if (!phrase) {
      this.finir();
      return;
    }
    this.occupe = true;
    this.parler(phrase, () => {
      this.occupe = false;
      this.pomper();
    });
  }

  /**
   * Fin de lecture : signalée une seule fois, et seulement quand le flux
   * entier est arrivé — sinon l'écoute reprendrait au milieu de la réponse.
   */
  private finir(): void {
    if (!this.fluxTermine || this.finSignalee) return;
    this.finSignalee = true;
    this.surFin?.();
  }
}

/* ───────────────────────── Synthèse ───────────────────────── */

/**
 * Crée un parleur adossé à `speechSynthesis`, avec la langue et le débit
 * demandés. Renvoie `null` si la synthèse n'existe pas.
 */
/**
 * Durée au-delà de laquelle on cesse d'attendre `onend`.
 *
 * Chrome oublie parfois de signaler la fin d'une phrase (onglet en
 * arrière-plan, voix interrompue par le système). Sans ce garde-fou, la file
 * se bloquerait et le mode vocal paraîtrait mort après la première réponse.
 */
export function delaiMaxParole(texte: string): number {
  return Math.max(6000, Math.min(120_000, texte.length * 120));
}

export function creerParleur(options: { langue: string; vitesse?: number }): Parleur | null {
  const w = fenetre();
  if (!w?.speechSynthesis || !w.SpeechSynthesisUtterance) return null;
  return (texte, fin) => {
    const synthese = w.speechSynthesis!;
    const u = new w.SpeechSynthesisUtterance!(texte);
    u.lang = options.langue;
    u.rate = Math.min(2, Math.max(0.5, options.vitesse ?? 1));
    let clos = false;
    let minuterie: ReturnType<typeof setTimeout> | null = null;
    const uneFois = () => {
      if (clos) return;
      clos = true;
      if (minuterie !== null) clearTimeout(minuterie);
      fin();
    };
    u.onend = uneFois;
    u.onerror = uneFois;
    // Un `cancel()` antérieur peut laisser la synthèse en pause : sans ce
    // réveil, la phrase suivante ne serait jamais prononcée.
    try {
      synthese.resume?.();
    } catch {
      /* certains navigateurs n'ont pas resume() */
    }
    try {
      synthese.speak(u);
    } catch {
      uneFois();
      return;
    }
    minuterie = setTimeout(uneFois, delaiMaxParole(texte));
  };
}

export function arreterSynthese(): void {
  fenetre()?.speechSynthesis?.cancel();
}

/* ───────────────────────── Écoute ───────────────────────── */

export type OptionsEcoute = {
  langue: string;
  /** Texte encore instable — sert à afficher ce que le navigateur entend. */
  onPartiel?: (texte: string) => void;
  /** Phrase reconnue définitivement. */
  onFinal: (texte: string) => void;
  /** Code d'erreur du navigateur : `not-allowed`, `no-speech`, `network`… */
  onErreur?: (code: string) => void;
  /** L'écoute s'est arrêtée (fin naturelle ou erreur). */
  onFin?: () => void;
};

export type Ecoute = { arreter: () => void; enCours: boolean };

/**
 * Démarre une écoute. `continuous` reste faux : on capte une phrase, on
 * l'envoie, puis on relance — ce qui évite d'envoyer trois fois la même
 * demande et rend l'interruption simple.
 */
export function demarrerEcoute(options: OptionsEcoute): Ecoute | null {
  const w = fenetre();
  const Constructeur = w?.SpeechRecognition ?? w?.webkitSpeechRecognition;
  if (!w || !Constructeur) return null;

  let reco: RecoNavigateur;
  try {
    reco = new Constructeur();
  } catch {
    return null;
  }

  const ecoute: Ecoute = { arreter: () => {}, enCours: false };
  let phraseFinale = '';
  let dernierPartiel = '';

  reco.lang = options.langue;
  reco.continuous = false;
  reco.interimResults = true;
  reco.maxAlternatives = 1;

  reco.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const resultat = e.results[i];
      const texte = resultat[0]?.transcript ?? '';
      if (!texte) continue;
      if (resultat.isFinal) phraseFinale += texte;
      else {
        // On garde le dernier partiel : certains navigateurs terminent
        // l'écoute sans jamais marquer de résultat « final ». Sans ce
        // repli, la phrase entendue était jetée et le mode semblait mort.
        dernierPartiel = texte;
        options.onPartiel?.(texte);
      }
    }
  };

  reco.onerror = (e) => {
    ecoute.enCours = false;
    options.onErreur?.(e.error);
  };

  reco.onend = () => {
    ecoute.enCours = false;
    const brut = phraseFinale || dernierPartiel;
    const propre = brut.replace(/\s+/g, ' ').trim();
    phraseFinale = '';
    dernierPartiel = '';
    if (propre.length >= 2) options.onFinal(propre);
    options.onFin?.();
  };

  let premierDemarrage = true;
  try {
    reco.start();
  } catch {
    // Chrome refuse un `start()` immédiatement après un `abort()`.
    // Un seul réessai, court, puis on le dit.
    premierDemarrage = false;
    setTimeout(() => {
      try {
        reco.start();
      } catch {
        ecoute.enCours = false;
        options.onErreur?.('start');
      }
    }, 300);
  }

  ecoute.enCours = premierDemarrage;
  ecoute.arreter = () => {
    ecoute.enCours = false;
    try {
      reco.abort();
    } catch {
      /* déjà arrêté */
    }
  };
  return ecoute;
}
