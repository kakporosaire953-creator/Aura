/**
 * API v1 — compte, préférences, capacités, conversations (avec streaming).
 *
 * Toutes les routes privées exigent une session et vérifient la propriété
 * des ressources via les entrepôts (périmètre utilisateur).
 */
import express, { type Request, type Response } from 'express';
import {
  authRequise,
  emailVerifieRequis,
  asyncRoute,
  attacherCompteV1,
  bool,
  chaine,
  enumere,
  erreur404,
  invalide,
  limiteParCompte,
  versPublicV1,
  type ReqV1,
} from './middlewares.js';
import {
  profilParDefaut,
  preferencesParDefaut,
  nouvelId,
} from '../db/entrepots.js';
import type {
  Message,
  PieceJointe,
  PreferencesUtilisateur,
  ProfilContextuel,
  StatutMessage,
} from '../db/types.js';
import { construireContexte, versMessagesModele } from '../services/contexte.js';
import { preparerSavoir } from '../savoir/rag.js';
import * as serviceIa from '../ai/service.js';
import { ErreurAi, quotaAtteint } from '../ai/errors.js';
import { detecterIntention } from '../intelligence/intent.js';
import { proposerAction } from '../intelligence/actions.js';
import { languesPour, languesSelectionnables, registrePublic } from '../language/registry.js';
import { detecterLangue } from '../language/detect.js';
import { resoudreStyle } from '../intelligence/styles.js';
import { rechercheAutomatique } from '../ai/config.js';
import { enregistrerUsage, consommationParFournisseur } from '../ai/usage.js';
import type { ImageAi, MessageAi } from '../ai/types.js';
import { genererImage, imageDisponible, listerModelesImage } from '../ai/images.js';
import { createRoutesTravail } from './routesTravail.js';
import { createRoutesCompte } from './routesCompte.js';
import { createRoutesAdmin } from './routesAdmin.js';
import { createRoutesSavoir } from './routesSavoir.js';
import { createRoutesCreation } from './routesCreation.js';
import { createRoutesActions } from './routesActions.js';
import {
  empreinteJeton,
  lireJetonSession,
  nomCookieSession,
  serialiserCookie,
  verifierMotDePasse,
} from '../accounts.js';

const LIMITE_CONTENU = 8000;

function messagePublic(m: Message) {
  return {
    id: m.id,
    conversationId: m.conversationId,
    role: m.role,
    contenu: m.contenu,
    statut: m.statut,
    cree: m.cree,
    meta: m.meta,
  };
}

/**
 * Images jointes : validées ici, transmises au moteur uniquement si celui-ci
 * accepte les entrées visuelles. Aucune URL distante n'est suivie.
 */
const TYPES_IMAGE = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const MAX_PIECES = 3;
const MAX_PIECE_OCTETS = 1_800_000; // ≈ 1,8 Mo de data URL par image
const MAX_TOTAL_OCTETS = 4_000_000;

/** Modes de travail proposés à l'utilisateur — jamais un nom de fournisseur. */
const MODES: Record<string, 'conversation' | 'raisonnement' | 'code' | 'recherche'> = {
  conversation: 'conversation',
  raisonnement: 'raisonnement',
  code: 'code',
  recherche: 'recherche',
};

function validerPieces(brut: unknown): { pieces: PieceJointe[]; erreur?: string } {
  if (brut === undefined || brut === null) return { pieces: [] };
  if (!Array.isArray(brut)) return { pieces: [], erreur: 'Format des images invalide.' };
  if (brut.length > MAX_PIECES) {
    return { pieces: [], erreur: `Trois images au maximum par message.` };
  }
  const pieces: PieceJointe[] = [];
  let total = 0;
  for (const item of brut) {
    const p = item as Partial<PieceJointe>;
    if (typeof p?.data !== 'string' || !p.data.startsWith('data:')) {
      return { pieces: [], erreur: 'Image illisible.' };
    }
    const m = /^data:([a-z/+.-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(p.data);
    if (!m || !TYPES_IMAGE.has(m[1].toLowerCase())) {
      return { pieces: [], erreur: 'Format d’image non pris en charge (PNG, JPEG, WEBP, GIF).' };
    }
    if (m[2].length > MAX_PIECE_OCTETS) {
      return { pieces: [], erreur: 'Image trop lourde (1,8 Mo maximum après compression).' };
    }
    total += m[2].length;
    if (total > MAX_TOTAL_OCTETS) {
      return { pieces: [], erreur: 'Images trop lourdes au total (4 Mo maximum).' };
    }
    pieces.push({
      nom: typeof p.nom === 'string' ? p.nom.slice(0, 120) : 'image',
      type: m[1].toLowerCase(),
      taille: Math.round((m[2].length * 3) / 4),
      data: p.data,
    });
  }
  return { pieces };
}

/** `data:image/png;base64,xxxx` → `{ mime: 'image/png', data: 'xxxx' }`. */
function imagePourModele(p: PieceJointe): ImageAi {
  const i = p.data.indexOf('base64,');
  return { mime: p.type, data: i >= 0 ? p.data.slice(i + 7) : p.data };
}

/** Erreur lisible pour l'utilisateur : on ne nomme jamais un fournisseur. */
export function messageErreur(e: unknown, tache: string): { error: string; code: string } {
  if (e instanceof ErreurAi) {
    if (e.code === 'aucun-fournisseur') {
      if (tache === 'image') {
        return {
          error: 'Aucun moteur disponible ne peut lire les images sur cet environnement.',
          code: 'modele-indisponible',
        };
      }
      if (tache === 'recherche') {
        return {
          error: 'La recherche sourcée n’est pas disponible sur cet environnement.',
          code: 'modele-indisponible',
        };
      }
      return {
        error: 'Ce mode de travail n’est pas disponible sur cet environnement.',
        code: 'modele-indisponible',
      };
    }
    if (e.code === 'limite-modele') {
      if (tache === 'image') {
        return {
          error:
            'Le moteur qui lit les images a atteint son quota pour le moment. Votre image est restée dans le champ d’envoi : réessayez dans une minute.',
          code: e.code,
        };
      }
      if (tache === 'recherche') {
        return {
          error:
            'La recherche sourcée a atteint son quota pour le moment. Réessayez dans une minute, ou envoyez le message en mode Conversation (réponse sans sources vérifiées).',
          code: e.code,
        };
      }
      return {
        error:
          'Le quota gratuit du moteur est atteint. Réessayez dans une minute (limite par minute) ou demain (limite par jour).',
        code: e.code,
      };
    }
    return { error: e.message, code: e.code };
  }
  return { error: 'Le modèle ne répond pas.', code: 'modele-indisponible' };
}


/**
 * Chemin de la requête, relatif au routeur v1.
 *
 * `req.path` n'existe que si la requête a traversé une application Express.
 * La fonction serverless (`api/index.ts`) appelle le routeur « nu » : seuls
 * `url` et `originalUrl` sont alors garantis. S'y fier levait un TypeError
 * dans la garde de confirmation, et **toute l'API v1 répondait 500 en
 * production** alors qu'elle fonctionnait en développement.
 */
export function cheminSousRouteur(req: Request): string {
  const source =
    typeof req.url === 'string' && req.url
      ? req.url
      : (req as unknown as { originalUrl?: string }).originalUrl;
  const sansRequete = String(source ?? '/').split('?')[0].replace(/\/+$/, '');
  if (!sansRequete) return '/';
  return sansRequete.startsWith('/') ? sansRequete : `/${sansRequete}`;
}

export function createApiV1(): express.Router {
  const v1 = express.Router();
  // Les messages peuvent porter des images : corps plus large sur cette seule route.
  v1.use('/conversations/:id/messages', express.json({ limit: '6mb' }));
  v1.use(express.json({ limit: '64kb' }));
  v1.use(attacherCompteV1);

  /**
   * Confirmation d'adresse : garde unique, placée avant toutes les routes du
   * workspace. Seuls le profil (pour afficher l'écran d'attente) et le renvoi
   * du lien restent accessibles à un compte non confirmé — sinon
   * l'utilisateur serait enfermé sans pouvoir se débloquer.
   */
  const ACCESSIBLE_SANS_CONFIRMATION = [
    /^\/me$/,
    /^\/me\/email(\/|$)/,
    /^\/preferences$/,
    /^\/capabilities$/,
    /^\/ai\/usage$/,
    /^\/me\/sessions(\/|$)/,
    /^\/me\/password$/,
    // L'administration n'est pas du contenu du workspace : un compte suspendu
    // ou non confirmé qui administre ne doit pas se retrouver bloqué.
    /^\/admin(\/|$)/,
  ];
  v1.use((req, res, next) => {
    const chemin = cheminSousRouteur(req);
    if (ACCESSIBLE_SANS_CONFIRMATION.some((motif) => motif.test(chemin))) {
      next();
      return;
    }
    emailVerifieRequis(req, res, next);
  });

  // Sécurité du compte : mot de passe, sessions actives, renvoi de vérification.
  v1.use(createRoutesCompte());

  // Administration : rôle porté par AURA_ADMIN_EMAILS, jamais par la base.
  v1.use('/admin', createRoutesAdmin());
  // Référentiel documentaire : mêmes gardes administrateur, préfixe distinct.
  v1.use('/admin/savoir', createRoutesSavoir());

  /* ── Compte & profil ── */

  v1.get('/me', authRequise, (req, res) => {
    res.json({ compte: versPublicV1((req as ReqV1).compte!) });
  });

  v1.patch('/me', authRequise, asyncRoute(async (req, res) => {
    const r = req as ReqV1;
    const corps = (req.body ?? {}) as Record<string, unknown>;
    const champs: Record<string, string> = {};
    const compte = r.compte!;

    const nom = chaine(corps.nom, { max: 80 });
    if (corps.nom !== undefined && nom === undefined) champs.nom = 'invalide';
    if (nom !== undefined && nom !== null) compte.nom = nom;

    if (corps.profil !== undefined) {
      const p = (corps.profil ?? {}) as Record<string, unknown>;
      const profil: ProfilContextuel = { ...profilParDefaut(), ...compte.profil };
      const pays = chaine(p.pays, { max: 60, nullable: true });
      if (p.pays !== undefined && pays === undefined) champs.pays = 'invalide';
      if (pays !== undefined) profil.pays = pays;
      const region = chaine(p.region, { max: 80, nullable: true });
      if (p.region !== undefined && region === undefined) champs.region = 'invalide';
      if (region !== undefined) profil.region = region;
      const langue = enumere(p.languePrincipale, ['fr', 'en'] as const);
      if (p.languePrincipale !== undefined && !langue) champs.languePrincipale = 'invalide';
      if (langue) profil.languePrincipale = langue;
      if (Array.isArray(p.languesSecondaires)) {
        profil.languesSecondaires = p.languesSecondaires
          .filter((l): l is string => typeof l === 'string')
          .map((l) => l.trim().slice(0, 30))
          .slice(0, 6);
      }
      const devise = chaine(p.devise, { max: 10, nullable: true });
      if (p.devise !== undefined && devise === undefined) champs.devise = 'invalide';
      if (devise !== undefined) profil.devise = devise;
      const fuseau = chaine(p.fuseau, { max: 60, nullable: true });
      if (p.fuseau !== undefined && fuseau === undefined) champs.fuseau = 'invalide';
      if (fuseau !== undefined) profil.fuseau = fuseau;
      const unites = enumere(p.unites, ['metriques', 'imperiales'] as const);
      if (p.unites !== undefined && !unites) champs.unites = 'invalide';
      if (unites) profil.unites = unites;
      const domaine = chaine(p.domaine, { max: 120, nullable: true });
      if (p.domaine !== undefined && domaine === undefined) champs.domaine = 'invalide';
      if (domaine !== undefined) profil.domaine = domaine;
      compte.profil = profil;
    }

    if (Object.keys(champs).length) {
      invalide(res, champs);
      return;
    }
    await r.comptes!.enregistrer(compte);
    res.json({ compte: versPublicV1(compte) });
  }));

  v1.get('/preferences', authRequise, (req, res) => {
    res.json({ preferences: (req as ReqV1).compte!.preferences });
  });

  v1.patch('/preferences', authRequise, asyncRoute(async (req, res) => {
    const r = req as ReqV1;
    const corps = (req.body ?? {}) as Record<string, unknown>;
    const champs: Record<string, string> = {};
    const prefs: PreferencesUtilisateur = { ...preferencesParDefaut(), ...r.compte!.preferences };

    const ton = enumere(corps.tonReponse, ['concis', 'detaille', 'pedagogique'] as const);
    if (corps.tonReponse !== undefined && !ton) champs.tonReponse = 'invalide';
    if (ton) prefs.tonReponse = ton;
    const memoire = bool(corps.utiliserMemoire);
    if (corps.utiliserMemoire !== undefined && memoire === undefined) champs.utiliserMemoire = 'invalide';
    if (memoire !== undefined) prefs.utiliserMemoire = memoire;
    const langue = enumere(corps.langueReponse, ['auto', 'fr', 'en'] as const);
    if (corps.langueReponse !== undefined && !langue) champs.langueReponse = 'invalide';
    if (langue) prefs.langueReponse = langue;

    if (Object.keys(champs).length) {
      invalide(res, champs);
      return;
    }
    r.compte!.preferences = prefs;
    await r.comptes!.enregistrer(r.compte!);
    res.json({ preferences: prefs });
  }));

  /* ── Capacités réelles (§21) : l'interface n'affiche que ce qui marche,
        sans nom de fournisseur ni de modèle ── */

  /* ── Génération d'images : opt-in explicite, jamais de dépense muette ── */

  v1.post(
    '/images',
    authRequise,
    limiteParCompte(12, 5 * 60 * 1000),
    asyncRoute(async (req, res) => {
      const corps = (req.body ?? {}) as { prompt?: unknown };
      const prompt = typeof corps.prompt === 'string' ? corps.prompt.trim() : '';
      if (prompt.length < 3) {
        res.status(400).json({ error: 'Décrivez l’image souhaitée.', code: 'prompt-vide' });
        return;
      }
      if (prompt.length > 1000) {
        res
          .status(400)
          .json({ error: 'Description trop longue (1000 caractères maximum).', code: 'prompt-long' });
        return;
      }
      if (!imageDisponible()) {
        res.status(503).json({
          error: 'La création d’images est désactivée sur cet environnement.',
          code: 'modele-indisponible',
        });
        return;
      }
      try {
        const r = await genererImage(prompt);
        // Ni nom de fournisseur ni nom de modèle dans la réponse.
        res.json({ image: r.image, description: r.texte });
      } catch (e) {
        const err = messageErreur(e, 'image');
        const statut = e instanceof ErreurAi ? e.statut : 502;
        res.status(statut).json(err);
      }
    }),
  );

  /**
   * « Quel nom de modèle d'image mettre dans GEMINI_IMAGE_MODEL ? »
   * La clé reste côté serveur ; seuls des noms de modèles sortent.
   */
  v1.get(
    '/images/models',
    authRequise,
    asyncRoute(async (_req, res) => {
      try {
        res.json({ modeles: await listerModelesImage() });
      } catch (e) {
        const err = messageErreur(e, 'image');
        const statut = e instanceof ErreurAi ? e.statut : 502;
        res.status(statut).json(err);
      }
    }),
  );

  /**
   * Registre des langues — lecture seule, sans secret.
   *
   * Une langue n'y figure comme utilisable que si ses tâches ont été testées :
   * le Fon est présent, en `preparation`, sans capacité promise.
   */
  v1.get('/languages', asyncRoute(async (_req, res) => {
    res.json({
      langues: registrePublic(),
      selectionnables: languesSelectionnables(),
      traduction: languesPour('traduction', 'production'),
      generation: languesPour('generation', 'production'),
    });
  }));

  v1.get('/capabilities', asyncRoute(async (req, res) => {
    const r = req as ReqV1;
    const comptesActifs = r.comptes!.mode !== 'indisponible';
    const etatIa = await serviceIa.etatIa();
    res.json({
      comptes: comptesActifs,
      persistance: {
        ok: comptesActifs,
        mode: r.comptes!.mode,
        ...(comptesActifs ? {} : { raison: r.comptes!.raison }),
      },
      assistant: {
        ok: etatIa.ok,
        streaming: etatIa.streaming,
        sortieStructuree: etatIa.sortieStructuree,
        ...(etatIa.raison ? { raison: etatIa.raison } : {}),
      },
      // Lecture des images : distinct de la génération d'images. Sans ce
      // drapeau, l'interface laissait croire qu'une photo était analysée.
      lectureImages: {
        ok: etatIa.image,
        ...(etatIa.image ? {} : { raison: 'Aucun moteur configuré ne peut lire les images.' }),
      },
      recherche: {
        ok: etatIa.sources,
        ...(etatIa.sources ? {} : { raison: 'Aucun moteur de recherche configuré.' }),
      },
      studio: { ok: etatIa.ok },
      images: {
        ok: imageDisponible(),
        ...(imageDisponible()
          ? {}
          : {
              raison:
                'Génération d’images désactivée : aucun modèle d’image n’est choisi par l’administrateur.',
            }),
      },
      // Les images jointes voyagent avec le message (data URL) : aucun
      // stockage objet n'intervient. Ce qui décide, c'est la lecture d'images.
      fichiers: {
        ok: etatIa.image,
        ...(etatIa.image
          ? {}
          : {
              raison:
                'Aucun moteur configuré ne peut lire une image jointe : les pièces jointes restent indisponibles.',
            }),
      },
    });
  }));

  /* ── Tableau de bord technique interne : consommation IA du compte
        (par fournisseur, sans secret ni contenu utilisateur) ── */

  v1.get('/ai/usage', authRequise, asyncRoute(async (req, res) => {
    const r = req as ReqV1;
    const consommation = await consommationParFournisseur(r.donnees!);
    res.json({ consommation });
  }));

  /* ── Suppression de compte (§16) — confirmation par mot de passe ── */

  v1.delete(
    '/me',
    authRequise,
    limiteParCompte(5, 15 * 60 * 1000),
    asyncRoute(async (req, res) => {
      const r = req as ReqV1;
      const corps = (req.body ?? {}) as Record<string, unknown>;
      const password = typeof corps.password === 'string' ? corps.password : '';
      if (!password) {
        invalide(res, { password: 'invalide' });
        return;
      }
      const valide = await verifierMotDePasse(password, r.compte!.hash, r.compte!.sel);
      if (!valide) {
        res.status(401).json({ error: 'Mot de passe incorrect.', code: 'identifiants' });
        return;
      }
      // Suppression : données, sessions, compte, index email.
      await r.donnees!.supprimerTout();
      await r.comptes!.supprimerCompte(r.compte!.id);
      const jeton = lireJetonSession(req);
      if (jeton) await r.comptes!.supprimerSession(empreinteJeton(jeton));
      res.setHeader('Set-Cookie', serialiserCookie(nomCookieSession(), '', { maxAge: 0 }));
      res.status(204).end();
    }),
  );

  /* ── Conversations ── */

  v1.get('/conversations', authRequise, asyncRoute(async (req, res) => {
    const r = req as ReqV1;
    const q = (req.query.q as string | undefined)?.trim().toLowerCase();
    const projectId = req.query.projectId as string | undefined;
    let liste = await r.donnees!.conversations({ inclureArchivees: req.query.archivees === '1' });
    if (projectId) liste = liste.filter((c) => c.projectId === projectId);
    if (q) liste = liste.filter((c) => c.titre.toLowerCase().includes(q));
    res.json({ conversations: liste });
  }));

  v1.post('/conversations', authRequise, asyncRoute(async (req, res) => {
    const r = req as ReqV1;
    const corps = (req.body ?? {}) as Record<string, unknown>;
    const titre = chaine(corps.titre, { max: 120, defaut: 'Nouvelle conversation' });
    if (titre === undefined) {
      invalide(res, { titre: 'invalide' });
      return;
    }
    let projectId: string | null = null;
    if (corps.projectId !== undefined && corps.projectId !== null) {
      if (typeof corps.projectId !== 'string') {
        invalide(res, { projectId: 'invalide' });
        return;
      }
      const projet = await r.donnees!.projet(corps.projectId);
      if (!projet) {
        erreur404(res);
        return;
      }
      projectId = projet.id;
    }
    const conv = await r.donnees!.creerConversation({
      id: nouvelId('conv'),
      titre: titre || 'Nouvelle conversation',
      projectId,
      archive: false,
      cree: new Date().toISOString(),
      maj: new Date().toISOString(),
    });
    res.status(201).json({ conversation: conv });
  }));

  v1.get('/conversations/:id', authRequise, asyncRoute(async (req, res) => {
    const r = req as ReqV1;
    const conv = await r.donnees!.conversation(req.params.id);
    if (!conv) {
      erreur404(res);
      return;
    }
    const messages = await r.donnees!.messages(conv.id);
    res.json({ conversation: conv, messages: messages.map(messagePublic) });
  }));

  v1.patch('/conversations/:id', authRequise, asyncRoute(async (req, res) => {
    const r = req as ReqV1;
    const corps = (req.body ?? {}) as Record<string, unknown>;
    const patch: Record<string, unknown> = {};
    const titre = chaine(corps.titre, { max: 120 });
    if (corps.titre !== undefined && (titre === undefined || titre === '')) {
      invalide(res, { titre: 'invalide' });
      return;
    }
    if (titre) patch.titre = titre;
    const archive = bool(corps.archive);
    if (corps.archive !== undefined && archive === undefined) {
      invalide(res, { archive: 'invalide' });
      return;
    }
    if (archive !== undefined) patch.archive = archive;
    if (corps.projectId !== undefined) {
      if (corps.projectId === null) {
        patch.projectId = null;
      } else if (typeof corps.projectId === 'string' && (await r.donnees!.projet(corps.projectId))) {
        patch.projectId = corps.projectId;
      } else {
        erreur404(res);
        return;
      }
    }
    const maj = await r.donnees!.majConversation(req.params.id, patch);
    if (!maj) {
      erreur404(res);
      return;
    }
    res.json({ conversation: maj });
  }));

  v1.delete('/conversations/:id', authRequise, asyncRoute(async (req, res) => {
    const r = req as ReqV1;
    const ok = await r.donnees!.supprimerConversation(req.params.id);
    if (!ok) {
      erreur404(res);
      return;
    }
    res.status(204).end();
  }));

  /* ── Message + réponse (streaming SSE optionnel) ── */

  v1.post(
    '/conversations/:id/messages',
    authRequise,
    limiteParCompte(40, 5 * 60 * 1000),
    asyncRoute(async (req, res) => {
      const r = req as ReqV1;
      const conv = await r.donnees!.conversation(req.params.id);
      if (!conv) {
        erreur404(res);
        return;
      }
      const corps = (req.body ?? {}) as Record<string, unknown>;
      const estRegeneration = corps.regenerer === true;

      const { pieces, erreur: erreurPieces } = validerPieces(corps.piecesJointes);
      // Conservation des images : par défaut oui (comportement historique),
      // sauf demande explicite « ne pas conserver ».
      const conserverImages = corps.conserverImages !== false;
      if (erreurPieces) {
        res.status(400).json({ error: erreurPieces, code: 'pieces-jointes' });
        return;
      }
      const demandeMode = typeof corps.mode === 'string' ? corps.mode : 'conversation';
      const mode = MODES[demandeMode] ?? 'conversation';
      // La recherche suit la conversation, pas un onglet : le mode
      // « Recherche » la force, les autres la laissent disponible.
      const avecRecherche = (m: string) =>
        m !== 'code' && (m === 'recherche' || rechercheAutomatique());

      const texteSaisi = typeof corps.contenu === 'string' ? corps.contenu.trim() : '';
      let contenu: string | undefined;
      if (estRegeneration) {
        contenu = '';
      } else if (texteSaisi) {
        contenu = chaine(corps.contenu, { min: 1, max: LIMITE_CONTENU }) ?? undefined;
      } else if (pieces.length) {
        // Une image seule suffit : le texte devient facultatif.
        contenu = '';
      }
      if (!estRegeneration && contenu === undefined) {
        invalide(res, { contenu: 'invalide' });
        return;
      }

      // Intention du tour : détection déterministe, sans appel IA. Elle ne
      // remplace pas le mode choisi — elle l'éclaire et décide du style.
      const classer = (question: string, images: number) => {
        const d = detecterIntention({ question, mode, images });
        return { d, s: resoudreStyle({
          explicite: corps.style,
          preference: r.compte!.preferences.tonReponse,
          detection: d,
        }) };
      };
      let { d: detection, s: style } = classer(contenu ?? '', pieces.length);
      /**
       * Proposition d'action : calculée, jamais exécutée. Elle n'apparaît que
       * si une intention claire la justifie (voir proposerAction).
       */
      const proposition = proposerAction({
        question: contenu ?? '',
        detection,
        mode,
      });
      const veutStream =
        corps.stream === true ||
        (req.headers.accept ?? '').includes('text/event-stream');

      const etatIa = await serviceIa.etatIa();
      if (!etatIa.ok) {
        res.status(503).json({
          error:
            etatIa.raison ??
            'Assistant indisponible : aucun moteur IA n’est configuré sur cet environnement.',
          code: 'chat-indisponible',
        });
        return;
      }

      const journal = {
        noter: (t: Parameters<typeof enregistrerUsage>[1]) => enregistrerUsage(r.donnees, t),
      };

      // Langue de l'interface ≠ langue de la conversation. En préférence
      // « auto », on écoute ce que la personne **écrit** ; l'interface ne sert
      // que de repli. Seules les langues réellement en production (fr, en)
      // peuvent recevoir une réponse — le Fon n'est pas annoncé.
      const langueInterface: 'fr' | 'en' =
        (req.body as { langue?: string })?.langue === 'en' ? 'en' : 'fr';
      const langueDetectee = detecterLangue(contenu ?? '', { defaut: langueInterface });
      const langueAuto: 'fr' | 'en' =
        !langueDetectee.incertain && (langueDetectee.langue === 'fr' || langueDetectee.langue === 'en')
          ? langueDetectee.langue
          : langueInterface;
      const langue =
        r.compte!.preferences.langueReponse === 'auto'
          ? langueAuto
          : r.compte!.preferences.langueReponse;

      const maintenant = new Date().toISOString();
      let messageUser!: Message;

      if (estRegeneration) {
        // Régénération : reprendre le dernier message utilisateur et
        // remplacer la réponse — aucun nouveau message utilisateur.
        const historiqueExistant = await r.donnees!.messages(conv.id, { limite: 40 });
        const dernierUser = [...historiqueExistant].reverse().find((m) => m.role === 'user');
        if (!dernierUser) {
          invalide(res, { conversation: 'vide' });
          return;
        }
        messageUser = dernierUser;
        // Une régénération reprend la demande d'origine : c'est elle qu'on
        // classe, pas la chaîne vide envoyée par l'interface.
        ({ d: detection, s: style } = classer(dernierUser.contenu, 0));
        for (const m of historiqueExistant) {
          if (m.role === 'assistant') await r.donnees!.supprimerMessage(conv.id, m.id);
        }
      } else {
        messageUser = await r.donnees!.ajouterMessage({
          id: nouvelId('msg'),
          conversationId: conv.id,
          role: 'user',
          contenu: contenu!,
          statut: 'envoye',
          cree: maintenant,
          meta: {
            ...(pieces.length
              ? conserverImages
                ? { piecesJointes: pieces }
                : {
                    piecesEphemeres: pieces.map((p) => ({
                      nom: p.nom,
                      type: p.type,
                      taille: p.taille,
                    })),
                  }
              : {}),
            ...(mode !== 'conversation' ? { mode } : {}),
            // Langue retenue et son incertitude : utile pour comprendre une
            // réponse « dans la mauvaise langue » sans exposer le message.
            ...(estRegeneration
              ? {}
              : {
                  langue: {
                    retenue: langue,
                    detectee: langueDetectee.langue,
                    confiance: langueDetectee.confiance,
                    incertain: langueDetectee.incertain,
                  },
                }),
            // Trace de la décision : lisible, sans le texte du message.
            ...(estRegeneration
              ? {}
              : {
                  detection: {
                    intention: detection.intention,
                    confiance: detection.confiance,
                    style: style.style,
                    source: style.source,
                  },
                }),
          },
        });

        // Titre auto à partir du premier message (ou de la première image).
        if (conv.titre === 'Nouvelle conversation') {
          const titre = contenu!.trim() || pieces[0]?.nom || 'Image partagée';
          await r.donnees!.majConversation(conv.id, { titre: titre.slice(0, 80) });
        }
      }

      // Contexte : conversation + projet + mémoires autorisées (sélection).
      const projet = conv.projectId ? await r.donnees!.projet(conv.projectId) : null;
      const memoires = r.compte!.preferences.utiliserMemoire
        ? await r.donnees!.memoires({ actives: true })
        : [];
      // Référentiel documentaire : jamais systématique — le détecteur décide,
      // et seuls les passages réellement transmis seront cités.
      const savoir = contenu?.trim()
        ? await preparerSavoir({ question: contenu })
        : null;
      const ctx = construireContexte({
        compte: r.compte!,
        langue,
        projet,
        recherche: avecRecherche(mode),
        style: style.style,
        memoires: [...memoires].sort((a, b) => (a.cree < b.cree ? 1 : -1)),
        savoir:
          savoir?.bloc && savoir.references.length > 0
            ? {
                bloc: savoir.bloc,
                references: savoir.references,
                avertissements: savoir.avertissements,
              }
            : null,
      });

      const historique = await r.donnees!.messages(conv.id, { limite: 40 });
      const messagesModele: MessageAi[] = versMessagesModele(historique);

      const piecesAEnvoyer = pieces.length ? pieces : (messageUser.meta?.piecesJointes ?? []);

      const modeEffectif = (pieces.length ? 'image' : mode) as
        | 'conversation'
        | 'raisonnement'
        | 'code'
        | 'recherche'
        | 'image';
      if (piecesAEnvoyer.length) {
        const dernierUser = [...messagesModele].reverse().find((m) => m.role === 'user');
        const envoyables = piecesAEnvoyer.filter((p) => Boolean(p.data));
        if (dernierUser && envoyables.length) {
          dernierUser.images = envoyables.map(imagePourModele);
        }
      }

      /** Vrai quand la recherche a été demandée mais n'a pas pu être faite. */
      let sansRecherche = false;

      const enregistrerReponse = async (
        texte: string,
        statut: StatutMessage,
        erreur?: string,
        sourcesWeb?: Array<{ titre: string; url: string; extrait: string }>,
        horsRecherche?: boolean,
      ): Promise<Message> =>
        r.donnees!.ajouterMessage({
          id: nouvelId('msg'),
          conversationId: conv.id,
          role: 'assistant',
          contenu: texte,
          statut,
          cree: new Date().toISOString(),
          meta: {
            ...(erreur ? { erreur } : {}),
            ...(sourcesWeb && sourcesWeb.length ? { sourcesWeb } : {}),
            ...(horsRecherche ? { sansRecherche: true } : {}),
            // Une proposition ne s'affiche que si la réponse a bien été
            // produite : sur une erreur, proposer une action serait trompeur.
            ...(proposition && statut === 'genere' ? { proposition } : {}),
            memoiresUtilisees: ctx.memoiresUtilisees,
            ...(ctx.references.length ? { references: ctx.references } : {}),
            ...(savoir?.avertissements.length ? { avertissementsSavoir: savoir.avertissements } : {}),
          },
        });

      // ── Streaming SSE ──
      if (veutStream) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        const envoyer = (evenement: string, donnees: unknown) => {
          res.write(`event: ${evenement}\ndata: ${JSON.stringify(donnees)}\n\n`);
        };

        const controle = new AbortController();
        req.on('close', () => controle.abort());

        // Les sources sont annoncées avant la génération : l'interface peut
        // afficher les citations pendant que le texte arrive.
        if (ctx.references.length > 0) {
          envoyer('sources', {
            references: ctx.references,
            avertissements: savoir?.avertissements ?? [],
          });
        }

        // Rien n'a encore été écrit vers le client tant qu'aucun fragment
        // n'est parti : on peut donc changer d'approche sans mentir.
        let emis = false;
        const envoyerChunk = (morceau: string) => {
          emis = true;
          envoyer('chunk', { texte: morceau });
        };

        try {
          let rep;
          try {
            rep = await serviceIa.genererEnStream(
              modeEffectif,
              { messages: messagesModele, system: ctx.system, langue, recherche: avecRecherche(modeEffectif) },
              envoyerChunk,
              controle.signal,
              journal,
            );
          } catch (e) {
            // Quota atteint en recherche : plutôt qu'un mur, on répond sans
            // sources — et on le dit, au lieu de faire passer une réponse de
            // mémoire pour une réponse vérifiée.
            if (!emis && modeEffectif === 'recherche' && quotaAtteint(e)) {
              sansRecherche = true;
              envoyer('sansRecherche', { raison: 'quota' });
              rep = await serviceIa.genererEnStream(
                'conversation',
                { messages: messagesModele, system: ctx.system, langue },
                envoyerChunk,
                controle.signal,
                journal,
              );
            } else {
              throw e;
            }
          }
          const message = await enregistrerReponse(
            rep.texte,
            'genere',
            undefined,
            rep.sources,
            sansRecherche,
          );
          envoyer('done', {
            message: messagePublic(messageUser),
            reponse: messagePublic(message),
            references: ctx.references,
            sourcesWeb: rep.sources ?? [],
            ...(sansRecherche ? { sansRecherche: true } : {}),
          });
          await r.donnees!.enregistrerEvenement({
            id: nouvelId('evt'),
            genre: 'chat',
            cree: new Date().toISOString(),
            meta: { stream: true, caracteres: rep.texte.length },
          });
        } catch (e) {
          const estAnnulation = e instanceof Error && e.name === 'AbortError';
          if (estAnnulation) {
            const message = await enregistrerReponse('', 'interrompu');
            envoyer('done', {
              message: messagePublic(messageUser),
              reponse: messagePublic(message),
              interrompu: true,
            });
          } else {
            const err = messageErreur(e, modeEffectif);
            await enregistrerReponse('', 'erreur', err.error);
            envoyer('error', err);
          }
        }
        res.end();
        return;
      }

      // ── Réponse en une passe ──
      try {
        let rep;
        try {
          rep = await serviceIa.generer(
            modeEffectif,
            { messages: messagesModele, system: ctx.system, langue, recherche: avecRecherche(modeEffectif) },
            journal,
          );
        } catch (e) {
          if (modeEffectif === 'recherche' && quotaAtteint(e)) {
            sansRecherche = true;
            rep = await serviceIa.generer(
              'conversation',
              { messages: messagesModele, system: ctx.system, langue },
              journal,
            );
          } else {
            throw e;
          }
        }
        const message = await enregistrerReponse(rep.texte, 'genere', undefined, rep.sources, sansRecherche);
        await r.donnees!.enregistrerEvenement({
          id: nouvelId('evt'),
          genre: 'chat',
          cree: new Date().toISOString(),
          meta: { stream: false, caracteres: rep.texte.length },
        });
        res.json({
          message: messagePublic(messageUser),
          reponse: messagePublic(message),
          references: ctx.references,
          sourcesWeb: rep.sources ?? [],
          ...(sansRecherche ? { sansRecherche: true } : {}),
        });
      } catch (e) {
        const err = messageErreur(e, modeEffectif);
        await enregistrerReponse('', 'erreur', err.error);
        const statut = e instanceof ErreurAi ? e.statut : 502;
        res.status(statut).json(err);
      }
    }),
  );

  // Modules de travail et de création (projets, missions, mémoire, recherche, studio).
  v1.use(createRoutesTravail());
  v1.use(createRoutesCreation());
  v1.use('/actions', createRoutesActions());

  return v1;
}
