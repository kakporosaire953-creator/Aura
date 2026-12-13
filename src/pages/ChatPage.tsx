import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useSession } from '../app/session';
import { useT, usePrefs } from '../app/prefs';
import { simulationActivee } from '../app/simulation';
import { Markdown } from '../components/ui/Markdown';
import { EtatChargement, EtatErreur, EtatVide, Dialogue } from '../components/ui/Primitives';
import * as api from '../services/api';
import type {
  ChoixStyleChat,
  Conversation,
  MessageChat,
  ModeChat,
  PieceJointeChat,
} from '../services/types';
import { BoutonVoix, type EtatVoix } from '../components/voix/BoutonVoix';
import {
  FileParole,
  arreterSynthese,
  creerParleur,
  demarrerEcoute,
  reconnaissanceDisponible,
  type Ecoute,
} from '../app/voix';
import {
  BoutonJoindre,
  SelecteurMode,
  SelecteurStyle,
  VignettesPieces,
  usePiecesJointes,
} from '../components/ui/composeur';
import { Icone } from '../components/ui/Icone';
import { Sources } from '../components/ui/Sources';
import { Capture } from '../components/ui/Capture';
import { CreerImage } from '../components/ui/CreerImage';
import { PropositionAction } from '../components/ui/PropositionAction';
import { captureDisponible, capturePossible, ecranDisponible } from '../app/capture';
import { causeRefusMedia, messageRefus, microAccessible } from '../app/acces';

/**
 * Assistant — conversations persistées côté serveur (API v1), réponses
 * en streaming avec arrêt et régénération, rendu Markdown sûr, contexte
 * visible (mémoires utilisées), saisie vocale et lecture à voix haute
 * lorsque le navigateur les fournit réellement.
 */

type EtatEnvoi = 'idle' | 'envoi';

const MessageBulle: React.FC<{
  message: MessageChat;
  langue: 'fr' | 'en';
  onRegenerer?: () => void;
  enCours?: boolean;
}> = ({ message, langue, onRegenerer, enCours }) => {
  const t = useT();
  const [copie, setCopie] = useState(false);
  const [lecture, setLecture] = useState(false);
  const texte = message.content ?? message.contenu ?? '';
  const estUser = message.role === 'user';

  const lire = () => {
    if (!('speechSynthesis' in window)) return;
    if (lecture) {
      window.speechSynthesis.cancel();
      setLecture(false);
      return;
    }
    const u = new SpeechSynthesisUtterance(texte);
    u.lang = langue === 'en' ? 'en-US' : 'fr-FR';
    u.onend = () => setLecture(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
    setLecture(true);
  };

  return (
    <article className={`msg ${estUser ? 'msg-user' : 'msg-ia'}`}>
      <div className="msg-bulle">
        {message.meta?.piecesJointes?.length ? (
          <div className="msg-images">
            {message.meta.piecesJointes.map((p, i) => (
              <img key={`${p.nom}-${i}`} src={p.data} alt={p.nom} loading="lazy" />
            ))}
          </div>
        ) : null}
        {/* Image envoyée au modèle mais non conservée : on le dit, sans la
            garder. Un rechargement ne laisse donc aucun aperçu. */}
        {message.meta?.piecesEphemeres?.length ? (
          <div className="msg-images msg-images-ephemere">
            {message.meta.piecesEphemeres.map((p, i) => (
              <span className="msg-image-non-conservee" key={`${p.nom}-${i}`}>
                <Icone nom="images" />
                <span>{t.ws.imageNonConservee}</span>
                <em>{p.nom}</em>
              </span>
            ))}
          </div>
        ) : null}
        {estUser ? (
          texte ? <p className="msg-texte">{texte}</p> : null
        ) : (
          <>
            <Markdown texte={texte} />
            {message.statut === 'interrompu' && (
              <p className="msg-note">{t.ws.interrompuNote}</p>
            )}
            {message.meta?.memoiresUtilisees && message.meta.memoiresUtilisees.length > 0 && (
              <p className="msg-contexte">
                <Icone nom="brain" /> {t.ws.contexteUtilise} :{' '}
                {message.meta.memoiresUtilisees.length} {t.ws.memoiresUtilisees}
              </p>
            )}
            {message.meta?.references && message.meta.references.length > 0 && (
              <Sources
                references={message.meta.references}
                langue={langue}
                avertissements={message.meta.avertissementsSavoir}
              />
            )}
            {message.meta?.sansRecherche && (
              <p className="msg-note msg-sans-recherche">
                <Icone nom="circle-info" /> {t.ws.sansRechercheNote}
              </p>
            )}
            {/* Action proposée : rien n'est écrit avant le clic, et le
                serveur refuse un doublon par identifiant de proposition. */}
            {message.meta?.proposition && (
              <PropositionAction proposition={message.meta.proposition} />
            )}
            {message.meta?.sourcesWeb && message.meta.sourcesWeb.length > 0 && (
              <div className="msg-sources-web">
                <span className="msg-sources-titre">{t.ws.sourcesWebTitre}</span>
                <ul>
                  {message.meta.sourcesWeb.map((s) => (
                    <li key={s.url}>
                      <a href={s.url} target="_blank" rel="noreferrer noopener">
                        {s.titre}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        {enCours && <span className="msg-curseur" aria-label={t.ws.streamEnCours} />}
      </div>
      {!estUser && !enCours && (
        <div className="msg-actions">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(texte);
              setCopie(true);
              setTimeout(() => setCopie(false), 1500);
            }}
            aria-label={t.ws.copier}
          >
            <Icone nom={copie ? 'check' : 'copy'} />{' '}
            {copie ? t.ws.copie : ''}
          </button>
          {'speechSynthesis' in window && (
            <button type="button" onClick={lire} aria-label={t.ws.lireVoix}>
              <Icone nom={lecture ? 'stop' : 'volume-high'} />
            </button>
          )}
          {onRegenerer && (
            <button type="button" onClick={onRegenerer} aria-label={t.ws.regenerer}>
              <Icone nom="rotate" />
            </button>
          )}
        </div>
      )}
    </article>
  );
};

export const ChatPage: React.FC = () => {
  const t = useT();
  const { lang } = usePrefs();
  const { statut } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const params = useParams<{ id?: string }>();
  const sim = simulationActivee();
  const etatNav = location.state as
    | {
        promptInitial?: string;
        pieces?: PieceJointeChat[];
        mode?: ModeChat;
        fil?: { id: string; titre: string; messages: MessageChat[] };
        nouveau?: boolean;
        projectId?: string | null;
      }
    | undefined;

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [convActive, setConvActive] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<MessageChat[]>([]);
  const [saisie, setSaisie] = useState('');
  const [etat, setEtat] = useState<EtatEnvoi>('idle');
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(true);
  const [recherche, setRecherche] = useState('');
  const [renommage, setRenommage] = useState<{ id: string; titre: string } | null>(null);
  const [streamActif, setStreamActif] = useState('');
  const [dictatee, setDictatee] = useState(false);
  const [listeOuverte, setListeOuverte] = useState(false);
  // Mode vocal : écoute continue + lecture automatique, coupable d'un geste.
  const [modeVocal, setModeVocal] = useState(false);
  const [etatVoix, setEtatVoix] = useState<EtatVoix>('repos');
  const [voixMessage, setVoixMessage] = useState<string | null>(null);
  // Ce que le navigateur entend, en direct : la preuve visible que le micro
  // fonctionne, avant même que la phrase soit envoyée.
  const [voixPartiel, setVoixPartiel] = useState('');
  const [imageOuverte, setImageOuverte] = useState(false);
  // Aucun bouton fantôme : il n'apparaît que si le serveur sait créer une
  // image (modèle d'image choisi par l'administrateur).
  const [imagePossible, setImagePossible] = useState(false);
  // Un seul nouvel essai après un refus, pour ne pas harceler le navigateur.
  const reessaiRefusRef = useRef(false);
  const { pieces, erreur: erreurPieces, ajouter, ajouterData, retirer, vider, restaurer } =
    usePiecesJointes();
  // Capture caméra / écran : panneau fermé par défaut, image conservée par
  // défaut — l'option « ne pas conserver » est un choix explicite.
  const [captureOuverte, setCaptureOuverte] = useState(false);
  const [conserverImages, setConserverImages] = useState(true);
  const captureDispo = useMemo(() => capturePossible(), []);
  const [mode, setMode] = useState<ModeChat>('conversation');
  // Style de réponse : `auto` par défaut. Le choix explicite prime sur la
  // détection, et vaut pour la session (réglage de travail, pas de compte).
  const [style, setStyle] = useState<ChoixStyleChat>('auto');
  const projectIdInitial = useRef<string | null>(null);
  // Garde-fou : l'effet peut être rejoué (StrictMode, navigation) — un seul
  // envoi automatique par clé de navigation.
  const envoiAutoFait = useRef<string | null>(null);

  const finRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const envoyerRef = useRef<
    (texte: string, options?: { pieces?: PieceJointeChat[]; mode?: ModeChat }) => void
  >(() => {});
  const saisieRef = useRef<HTMLTextAreaElement | null>(null);
  const lecteurRef = useRef<FileParole | null>(null);
  const ecouteRef = useRef<Ecoute | null>(null);
  const modeVocalRef = useRef(false);
  const relanceRef = useRef<number | null>(null);
  const silencesRef = useRef(0);
  const etatEnvoiRef = useRef<EtatEnvoi>('idle');
  const lancerEcouteRef = useRef<() => void>(() => {});
  etatEnvoiRef.current = etat;

  const recoVocale = useMemo(() => reconnaissanceDisponible(), []);

  /* ── Mode vocal : écoute → envoi → lecture → écoute ──
     Aucune donnée audio n'est envoyée à AURA : la reconnaissance est faite
     par le navigateur, seul le texte transcrit part au serveur. */
  const arreterEcoute = useCallback(() => {
    ecouteRef.current?.arreter();
    ecouteRef.current = null;
  }, []);

  const programmerRelance = useCallback((delai = 400) => {
    if (!modeVocalRef.current) return;
    if (relanceRef.current !== null) window.clearTimeout(relanceRef.current);
    relanceRef.current = window.setTimeout(() => {
      relanceRef.current = null;
      if (!modeVocalRef.current) return;
      if (etatEnvoiRef.current === 'envoi') return;
      lancerEcouteRef.current();
    }, delai);
  }, []);

  const lancerEcoute = useCallback(() => {
    if (!modeVocalRef.current || ecouteRef.current?.enCours) return;
    let phraseEnvoyee = false;
    const ecoute = demarrerEcoute({
      langue: lang === 'en' ? 'en-US' : 'fr-FR',
      onPartiel: (texte) => {
        setEtatVoix('ecoute');
        setVoixPartiel(texte);
      },
      onFinal: (texte) => {
        phraseEnvoyee = true;
        silencesRef.current = 0;
        setVoixPartiel('');
        arreterEcoute();
        if (!modeVocalRef.current) return;
        setSaisie(texte);
        setEtatVoix('parle');
        void envoyerRef.current(texte);
      },
      onErreur: (code) => {
        // Trois pannes méritent d'arrêter le mode plutôt que de le relancer
        // en boucle : permission refusée, aucun micro, service injoignable.
        const arret = (message: string) => {
          modeVocalRef.current = false;
          setModeVocal(false);
          setEtatVoix('repos');
          setVoixMessage(message);
        };
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          // Le message affiché ne doit pas accuser l'utilisateur : on
          // demande au navigateur *pourquoi* il refuse, puis on le dit.
          void (async () => {
            const cause = await causeRefusMedia('microphone');
            // Micro réellement disponible ? Alors seule la dictée a été
            // refusée : un second essai, une seule fois, a une chance.
            if (cause === 'inconnue' && !reessaiRefusRef.current) {
              if (await microAccessible()) {
                reessaiRefusRef.current = true;
                modeVocalRef.current = true;
                lancerEcouteRef.current();
                return;
              }
            }
            arret(messageRefus(cause, t.ws));
          })();
          return;
        } else if (code === 'audio-capture') {
          arret(t.ws.modeVocalMicro);
        } else if (code === 'network') {
          arret(t.ws.modeVocalReseau);
        } else if (code !== 'no-speech' && code !== 'aborted') {
          setVoixMessage(t.ws.modeVocalErreur);
        }
      },
      onFin: () => {
        ecouteRef.current = null;
        if (!modeVocalRef.current) return;
        if (phraseEnvoyee) return;
        // Trois écoutes muettes d'affilée : on arrête d'insister et on le dit,
        // au lieu de relancer le micro indéfiniment dans le vide.
        silencesRef.current += 1;
        if (silencesRef.current >= 3) {
          setEtatVoix('repos');
          setVoixMessage(t.ws.modeVocalSilence);
          return;
        }
        setEtatVoix('ecoute');
        programmerRelance(400);
      },
    });
    if (!ecoute) {
      modeVocalRef.current = false;
      setModeVocal(false);
      setVoixMessage(t.ws.modeVocalIndisponible);
      return;
    }
    ecouteRef.current = ecoute;
    setEtatVoix('ecoute');
  }, [lang, t, arreterEcoute, programmerRelance]);
  lancerEcouteRef.current = lancerEcoute;

  const desactiverModeVocal = useCallback(() => {
    modeVocalRef.current = false;
    setModeVocal(false);
    setEtatVoix('repos');
    setVoixPartiel('');
    if (relanceRef.current !== null) {
      window.clearTimeout(relanceRef.current);
      relanceRef.current = null;
    }
    arreterEcoute();
    lecteurRef.current?.interrompre();
    lecteurRef.current = null;
    arreterSynthese();
  }, [arreterEcoute]);

  const activerModeVocal = useCallback(() => {
    const parler = creerParleur({ langue: lang === 'en' ? 'en-GB' : 'fr-FR', vitesse: 1 });
    if (!parler) {
      setVoixMessage(t.ws.modeVocalIndisponible);
      return;
    }
    const lecteur = new FileParole(parler, arreterSynthese);
    lecteur.surFin = () => {
      if (!modeVocalRef.current) return;
      setEtatVoix('ecoute');
      programmerRelance(400);
    };
    lecteurRef.current = lecteur;
    modeVocalRef.current = true;
    silencesRef.current = 0;
    reessaiRefusRef.current = false;
    setModeVocal(true);
    setVoixMessage(null);
    setVoixPartiel('');
    // Une phrase d'accueil, prononcée dans le geste même du clic : elle
    // prouve que le son sort (ou le dit tout de suite s'il ne sort pas),
    // et elle libère la synthèse sur les navigateurs qui l'exigent.
    // L'écoute ne démarre qu'à la fin de cette phrase (surFin).
    setEtatVoix('parle');
    lecteur.ajouter(t.ws.modeVocalPret);
    lecteur.terminer();
  }, [lang, t]);

  const basculerModeVocal = useCallback(() => {
    if (!modeVocalRef.current) {
      activerModeVocal();
      return;
    }
    // Pendant la lecture : on la coupe et on réécoute tout de suite.
    if (lecteurRef.current?.enLecture) {
      lecteurRef.current.interrompre();
      lecteurRef.current.reprendre();
      setEtatVoix('ecoute');
      lancerEcoute();
      return;
    }
    // Micro à l'arrêt (silence, erreur, permission) : le geste relance
    // l'écoute. Pour quitter, le bandeau propose un bouton explicite.
    if (!ecouteRef.current?.enCours) {
      silencesRef.current = 0;
      setVoixMessage(null);
      lancerEcoute();
      return;
    }
    desactiverModeVocal();
  }, [activerModeVocal, desactiverModeVocal, lancerEcoute]);

  // Fermeture de la page : plus de micro, plus de voix.
  useEffect(
    () => () => {
      modeVocalRef.current = false;
      ecouteRef.current?.arreter();
      lecteurRef.current?.interrompre();
      arreterSynthese();
      if (relanceRef.current !== null) window.clearTimeout(relanceRef.current);
    },
    [],
  );

  /* ── Chargement de la liste des conversations ── */
  const rafraichirListe = useCallback(async (q?: string) => {
    const r = await api.listerConversations({ q });
    if (r.ok) setConversations(r.donnees.conversations);
  }, []);

  useEffect(() => {
    void rafraichirListe();
    setChargement(false);
  }, [rafraichirListe]);

  // La génération d'images dépend d'un modèle payant choisi par
  // l'administrateur : le bouton n'existe que si elle est réellement ouverte.
  useEffect(() => {
    void api.lireCapabilities().then((r) => {
      if (r.ok) setImagePossible(Boolean(r.donnees.images?.ok));
    });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void rafraichirListe(recherche || undefined), 250);
    return () => clearTimeout(timer);
  }, [recherche, rafraichirListe]);

  /* ── Nouvelle conversation ── */
  const nouvelleConversation = useCallback(() => {
    setListeOuverte(false);
    setConvActive(null);
    setMessages([]);
    setErreur(null);
    navigate('/chat', { replace: true });
    saisieRef.current?.focus();
  }, [navigate]);

  /* ── Échap ferme le panneau des conversations (mobile) ── */
  useEffect(() => {
    if (!listeOuverte) return;
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setListeOuverte(false);
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [listeOuverte]);

  /* ── Ouverture d'une conversation (route /chat/:id) ── */
  const ouvrir = useCallback(
    async (id: string) => {
      setListeOuverte(false);
      setErreur(null);
      setChargement(true);
      const r = await api.ouvrirConversation(id);
      setChargement(false);
      if (r.ok) {
        setConvActive(r.donnees.conversation);
        setMessages(r.donnees.messages);
        if (location.pathname !== `/chat/${id}`) navigate(`/chat/${id}`, { replace: true });
      } else {
        setErreur(r.erreur);
      }
    },
    [navigate, location.pathname],
  );

  /* ── Arrivée via l'URL ou l'état de navigation ── */
  useEffect(() => {
    if (params.id) {
      if (convActive?.id !== params.id) void ouvrir(params.id);
      return;
    }
    if (etatNav?.fil) {
      // Historique local (compat) → conversation dans la liste si elle existe.
      setMessages(etatNav.fil.messages);
      setConvActive({
        id: etatNav.fil.id,
        titre: etatNav.fil.titre,
        projectId: null,
        archive: false,
        cree: new Date().toISOString(),
        maj: new Date().toISOString(),
      });
      navigate(location.pathname, { replace: true, state: null });
      return;
    }
    if (etatNav?.nouveau || etatNav?.promptInitial) {
      if (envoiAutoFait.current === location.key) return;
      envoiAutoFait.current = location.key;
      setConvActive(null);
      setMessages([]);
      projectIdInitial.current = (etatNav as { projectId?: string | null })?.projectId ?? null;
      if (etatNav.promptInitial) {
        const prompt = etatNav.promptInitial;
        navigate(location.pathname, { replace: true, state: null });
        envoyerRef.current(prompt, { pieces: etatNav.pieces, mode: etatNav.mode });
      } else {
        navigate(location.pathname, { replace: true, state: null });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key, params.id]);

  useEffect(() => {
    finRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, streamActif]);

  // Arrêt propre du streaming à la fermeture.
  useEffect(() => () => abortRef.current?.abort(), []);

  /* ── Envoi ── */
  const envoyer = async (
    texte: string,
    options: { pieces?: PieceJointeChat[]; mode?: ModeChat } = {},
  ) => {
    const contenu = texte.trim();
    const jointes = options.pieces ?? pieces;
    const modeEnvoi = options.mode ?? mode;
    if ((!contenu && !jointes.length) || etat === 'envoi') return;
    setErreur(null);
    setSaisie('');
    setEtat('envoi');

    let convId = convActive?.id ?? null;
    if (!convId) {
      const r = await api.creerConversation({
        titre: (contenu || jointes[0]?.nom || 'Image partagée').slice(0, 80),
        projectId: projectIdInitial.current,
      });
      if (!r.ok) {
        setErreur(r.erreur);
        setEtat('idle');
        return;
      }
      convId = r.donnees.conversation.id;
      setConvActive(r.donnees.conversation);
      projectIdInitial.current = null;
      navigate(`/chat/${convId}`, { replace: true });
      void rafraichirListe();
    }

    const localUser: MessageChat = {
      role: 'user',
      content: contenu,
      meta: jointes.length ? { piecesJointes: jointes } : null,
    };
    vider();
    const localStream: MessageChat = { role: 'assistant', content: '' };
    setMessages((m) => [...m, localUser, localStream]);
    setStreamActif('');

    const controle = new AbortController();
    abortRef.current = controle;
    let accumule = '';

    const r = await api.envoyerMessage(convId, contenu, {
      langue: lang,
      signal: controle.signal,
      piecesJointes: jointes,
      conserverImages,
      mode: modeEnvoi,
      style,
      onChunk: (morceau) => {
        accumule += morceau;
        setStreamActif(accumule);
        // Mode vocal : la réponse est lue phrase par phrase, au fil du flux.
        if (modeVocalRef.current) lecteurRef.current?.ajouter(morceau);
        setMessages((m) => {
          const maj = [...m];
          const courant = maj[maj.length - 1];
          maj[maj.length - 1] = { ...courant, role: 'assistant', content: accumule };
          return maj;
        });
      },
      onSources: (references, avertissements) => {
        if (!references.length) return;
        setMessages((m) => {
          if (m.length === 0) return m;
          const maj = [...m];
          const courant = maj[maj.length - 1];
          maj[maj.length - 1] = {
            ...courant,
            meta: {
              ...(courant.meta ?? {}),
              references,
              ...(avertissements.length ? { avertissementsSavoir: avertissements } : {}),
            },
          };
          return maj;
        });
      },
    });

    setStreamActif('');
    setEtat('idle');
    if (r.ok) lecteurRef.current?.terminer();

    if (r.ok) {
      const { message, reponse } = r.donnees;
      setMessages((m) => {
        const maj = [...m];
        maj[maj.length - 2] = message;
        maj[maj.length - 1] = reponse;
        return maj;
      });
      void rafraichirListe();
    } else if (r.code === 'annule') {
      setMessages((m) => {
        const maj = [...m];
        maj[maj.length - 1] = {
          role: 'assistant',
          content: accumule,
          statut: 'interrompu',
        };
        return maj;
      });
    } else {
      setErreur(r.erreur);
      setMessages((m) => m.slice(0, -1)); // retire le fantôme de réponse
      // Envoi refusé (quota, réseau…) : les images reviennent dans le champ,
      // sinon il faudrait les choisir à nouveau pour un simple réessai.
      restaurer(jointes);
      // En mode vocal, une erreur ne doit pas laisser le micro éteint.
      if (modeVocalRef.current) programmerRelance(1200);
    }
  };
  envoyerRef.current = envoyer;

  /* ── Régénérer la dernière réponse ── */
  const regenerer = async () => {
    if (!convActive || etat === 'envoi') return;
    const historique = [...messages];
    while (historique.length && historique[historique.length - 1].role !== 'user') {
      historique.pop();
    }
    if (!historique.length) return;
    setMessages(historique);
    setEtat('envoi');
    const localStream: MessageChat = { role: 'assistant', content: '' };
    setMessages((m) => [...m, localStream]);
    let accumule = '';
    const controle = new AbortController();
    abortRef.current = controle;
    const r = await api.envoyerMessage(convActive.id, '', {
      langue: lang,
      stream: true,
      regenerer: true,
      signal: controle.signal,
      onChunk: (morceau) => {
        accumule += morceau;
        if (modeVocalRef.current) lecteurRef.current?.ajouter(morceau);
        setMessages((m) => {
          const maj = [...m];
          maj[maj.length - 1] = { role: 'assistant', content: accumule };
          return maj;
        });
      },
    });
    setEtat('idle');
    if (r.ok) lecteurRef.current?.terminer();
    if (r.ok) {
      setMessages((m) => {
        const maj = [...m];
        maj[maj.length - 1] = r.donnees.reponse;
        return maj;
      });
    } else if (r.code !== 'annule') {
      setErreur(r.erreur);
      setMessages((m) => m.slice(0, -1));
    }
  };

  /* ── Dictée (Web Speech API — réelle quand disponible) ── */
  const dicter = () => {
    const W = window as unknown as {
      SpeechRecognition?: new () => any;
      webkitSpeechRecognition?: new () => any;
    };
    const Reco = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Reco) return;
    const reco = new Reco();
    reco.lang = lang === 'en' ? 'en-US' : 'fr-FR';
    reco.interimResults = true;
    reco.continuous = false;
    reco.onresult = (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
      const texte = Array.from(e.results)
        .map((r) => r[0].transcript)
        .join('');
      setSaisie(texte);
    };
    reco.onend = () => setDictatee(false);
    reco.onerror = () => setDictatee(false);
    setDictatee(true);
    reco.start();
  };

  /* ── Rendu ── */
  if (statut === 'chargement') {
    return (
      <div className="chat-page">
        <EtatChargement texte={t.espace.chargement} />
      </div>
    );
  }

  return (
    <div className="chat-page">
      {/* — Colonne conversations — */}
      <aside
        id="chat-liste"
        className={`chat-liste${listeOuverte ? ' ouverte' : ''}`}
        aria-label={t.ws.conversationsTitre}
      >
        <div className="chat-liste-haut">
          <button
            type="button"
            className="btn-principal chat-nouveau"
            onClick={nouvelleConversation}
          >
            <Icone nom="plus" /> {t.ws.nouvelleConv}
          </button>
          <input
            type="search"
            className="chat-recherche"
            placeholder={t.historique.recherchePlaceholder}
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            aria-label={t.historique.recherchePlaceholder}
          />
        </div>
        <div className="chat-liste-items">
          {conversations.length === 0 && <p className="chat-liste-vide">{t.ws.convVide}</p>}
          {conversations.map((c) => (
            <div key={c.id} className={`chat-item${convActive?.id === c.id ? ' actif' : ''}`}>
              <button type="button" className="chat-item-ouvrir" onClick={() => void ouvrir(c.id)}>
                <span className="chat-item-titre">{c.titre}</span>
                <span className="chat-item-date">
                  {new Date(c.maj).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR')}
                </span>
              </button>
              <span className="chat-item-actions">
                <button
                  type="button"
                  aria-label={t.ws.renommer}
                  onClick={() => setRenommage({ id: c.id, titre: c.titre })}
                >
                  <Icone nom="pen" />
                </button>
                <button
                  type="button"
                  aria-label={t.historique.supprimer}
                  onClick={async () => {
                    if (!window.confirm(t.ws.supprimerConfirme)) return;
                    await api.supprimerConversation(c.id);
                    if (convActive?.id === c.id) {
                      setConvActive(null);
                      setMessages([]);
                      navigate('/chat', { replace: true });
                    }
                    void rafraichirListe();
                  }}
                >
                  <Icone nom="trash" />
                </button>
              </span>
            </div>
          ))}
        </div>
      </aside>

      {listeOuverte && (
        <button
          type="button"
          className="chat-voile"
          aria-label={t.workspace.fermer}
          onClick={() => setListeOuverte(false)}
        />
      )}

      {/* — Zone de discussion — */}
      <section className="chat chat-colonne">
        {/* Barre mobile : ouverture explicite du panneau des conversations.
            Auparavant le panneau s'ouvrait dès que le champ de saisie avait
            le focus, ce qui masquait la conversation au moment d'écrire. */}
        <div className="chat-barre">
          <button
            type="button"
            className={`chat-liste-bouton${listeOuverte ? ' actif' : ''}`}
            aria-expanded={listeOuverte}
            aria-controls="chat-liste"
            onClick={() => setListeOuverte((v) => !v)}
          >
            <Icone nom="comment-dots" />
            <span>{t.ws.conversationsTitre}</span>
            {conversations.length > 0 && (
              <em className="chat-liste-compte">{conversations.length}</em>
            )}
          </button>
          <button
            type="button"
            className="chat-nouveau-bouton"
            aria-label={t.ws.nouvelleConv}
            title={t.ws.nouvelleConv}
            onClick={nouvelleConversation}
          >
            <Icone nom="plus" />
          </button>
        </div>

        {erreur && (
          <EtatErreur
            message={erreur}
            action={
              <button type="button" className="btn-simple" onClick={() => setErreur(null)}>
                {t.ws.reessayer}
              </button>
            }
          />
        )}

        {chargement ? (
          <EtatChargement />
        ) : messages.length === 0 ? (
          <div className="chat-accueil">
            <h1 className="chat-accueil-titre">
              {t.chat.accueil}
            </h1>
            <p className="chat-accueil-sous">{t.ws.introAide}</p>
            <div className="chat-suggestions">
              {t.chat.suggestions.map((s) => (
                <button key={s} type="button" className="chat-suggestion" onClick={() => void envoyer(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="chat-messages">
            {messages.map((m, i) => (
              <MessageBulle
                key={m.id ?? `local-${i}`}
                message={m}
                langue={lang}
                enCours={i === messages.length - 1 && etat === 'envoi'}
                onRegenerer={
                  i === messages.length - 1 && m.role === 'assistant' && etat === 'idle'
                    ? () => void regenerer()
                    : undefined
                }
              />
            ))}
            <div ref={finRef} />
          </div>
        )}

        {(modeVocal || voixMessage) && (
          <div
            className={`voix-bandeau${modeVocal ? ' actif' : ''}`}
            data-etat={modeVocal ? etatVoix : 'repos'}
            role="status"
          >
            <span className="voix-icone" aria-hidden>
              <Icone nom={etatVoix === 'parle' ? 'bars-staggered' : 'microphone'} />
            </span>
            <span className="voix-texte">
              {voixMessage ??
                (voixPartiel && etatVoix === 'ecoute' ? (
                  <em className="voix-entendu">« {voixPartiel} »</em>
                ) : etatVoix === 'ecoute' ? (
                  t.ws.modeVocalEcoute
                ) : etatVoix === 'parle' ? (
                  t.ws.modeVocalParle
                ) : (
                  t.ws.modeVocalAide
                ))}
            </span>
            {modeVocal && (
              <button type="button" className="voix-quitter" onClick={desactiverModeVocal}>
                {t.ws.modeVocalQuitter}
              </button>
            )}
          </div>
        )}

        <form
          className="chat-composeur"
          onSubmit={(e) => {
            e.preventDefault();
            void envoyer(saisie);
          }}
        >
          <div className="chat-champ">
            <VignettesPieces pieces={pieces} onRetirer={retirer} />
            {pieces.length > 0 && (
              <label className="conserver-images">
                <input
                  type="checkbox"
                  checked={!conserverImages}
                  onChange={(e) => setConserverImages(!e.target.checked)}
                />
                <span>{t.ws.nonConserver}</span>
                <em>{t.ws.nonConserverAide}</em>
              </label>
            )}
            <textarea
              ref={saisieRef}
              className="chat-saisie"
              rows={1}
              placeholder={t.chat.placeholder}
              value={saisie}
              onChange={(e) => setSaisie(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void envoyer(saisie);
                }
              }}
              aria-label={t.chat.placeholder}
            />
            {erreurPieces && (
              <p className="composeur-erreur" role="status">
                {erreurPieces}
              </p>
            )}
          </div>
          <div className="chat-composeur-actions">
            {captureDispo && (
              <button
                type="button"
                className="chat-capture"
                aria-label={t.ws.captureTitre}
                title={t.ws.captureTitre}
                onClick={() => setCaptureOuverte(true)}
                disabled={pieces.length >= 3}
              >
                <Icone nom="camera" />
              </button>
            )}
            <button
              type="button"
              className="chat-capture"
              aria-label={t.ws.creerImageTitre}
              title={t.ws.creerImageTitre}
              onClick={() => setImageOuverte(true)}
            >
              <Icone nom="palette" />
            </button>
            <BoutonJoindre onFichiers={(f) => void ajouter(f)} desactive={pieces.length >= 3} />
            <SelecteurMode mode={mode} onMode={setMode} desactive={pieces.length > 0} />
            <SelecteurStyle style={style} onStyle={setStyle} />
            {recoVocale && (
              <button
                type="button"
                className={`chat-vocal${dictatee ? ' actif' : ''}`}
                onClick={dicter}
                aria-label={t.ws.dicter}
                title={t.ws.dicter}
              >
                <Icone nom="microphone" />
              </button>
            )}
            {recoVocale && (
              <BoutonVoix
                actif={modeVocal}
                etat={etatVoix}
                onBasculer={basculerModeVocal}
                libelles={{
                  mode: t.ws.modeVocal,
                  quitter: t.ws.modeVocalQuitter,
                  ecoute: t.ws.modeVocalEcoute,
                  parle: t.ws.modeVocalParle,
                }}
              />
            )}
            {etat === 'envoi' ? (
              <button
                type="button"
                className="btn-principal chat-arret"
                onClick={() => {
                  abortRef.current?.abort();
                  lecteurRef.current?.interrompre();
                }}
              >
                <Icone nom="stop" /> <span>{t.ws.arreter}</span>
              </button>
            ) : (
              <button
                type="submit"
                className="btn-principal chat-envoi"
                disabled={!saisie.trim() && !pieces.length}
              >
                <Icone nom="paper-plane" /> <span>{t.chat.envoyer}</span>
              </button>
            )}
          </div>
        </form>
      </section>

      {/* — Capture caméra ou écran — */}
      <CreerImage
        ouvert={imageOuverte}
        onFermer={() => setImageOuverte(false)}
        disponible={imagePossible}
      />
      <Capture
        ouvert={captureOuverte}
        onFermer={() => setCaptureOuverte(false)}
        onImage={(piece) => ajouterData(piece.data, piece.nom)}
        camera={captureDisponible()}
        ecran={ecranDisponible()}
      />

      {/* — Renommage — */}
      <Dialogue
        ouvert={Boolean(renommage)}
        onFermer={() => setRenommage(null)}
        titre={t.ws.renommer}
        pied={
          <>
            <button type="button" className="btn-simple" onClick={() => setRenommage(null)}>
              {t.ws.annuler}
            </button>
            <button
              type="button"
              className="btn-principal"
              onClick={async () => {
                if (renommage && renommage.titre.trim()) {
                  await api.majConversation(renommage.id, { titre: renommage.titre.trim() });
                  if (convActive?.id === renommage.id) {
                    setConvActive({ ...convActive, titre: renommage.titre.trim() });
                  }
                  void rafraichirListe();
                }
                setRenommage(null);
              }}
            >
              {t.ws.enregistrer}
            </button>
          </>
        }
      >
        <label className="champ">
          <span>{t.ws.nomLabel}</span>
          <input
            type="text"
            maxLength={120}
            value={renommage?.titre ?? ''}
            onChange={(e) =>
              setRenommage((r) => (r ? { ...r, titre: e.target.value } : r))
            }
          />
        </label>
      </Dialogue>

      {/* Lien discret vers l'historique complet */}
      <Link to="/historique" className="chat-lien-historique">
        <Icone nom="clock-rotate-left" /> {t.ws.historiqueNav}
      </Link>
    </div>
  );
};
