# De JARVIS à AURA — faisabilité, coûts, et démarches

Ce document répond à une question simple : **le guide « Ton propre Jarvis »
peut-il être transposé dans AURA, et à quelles conditions ?** Il ne promet rien
qui ne soit pas vérifiable dans ce dépôt, et il distingue systématiquement
trois états : ce qui **existe déjà** dans AURA, ce qui est **réalisable** sans
dépenser un franc, et ce qui **ne peut pas** fonctionner sur l'architecture
actuelle (Vercel, sans serveur persistant).

Source analysée : `Guide_JARVIS.pdf` (Marion de SOUZA / IROKO, 15 pages,
références datées du 24 octobre 2026).

---

## 1. Ce que le guide construit réellement

Le guide n'apprend pas à « coder une IA ». Il assemble **cinq briques** autour
d'un agent vocal qui tourne sur un PC personnel :

| Brique | Rôle | Outil du guide |
|---|---|---|
| Oreilles et bouche | écouter, répondre à voix haute, en direct | LiveKit Agents + LiveKit Cloud |
| Cerveau | comprendre, décider | Gemini Live (Google) |
| Yeux | voir la caméra et l'écran partagé | option vidéo de LiveKit |
| Mains | chercher sur le web, piloter un navigateur | Python (DuckDuckGo), Playwright |
| Visage | interface PC et téléphone | Next.js, puis Flutter |

Le socle technique est : **un PC Windows**, un dossier de projet, une clé API
Google, une CLI (`lk`), un agent Python qui tourne **en permanence** sur la
machine, et un navigateur Chromium piloté localement.

Deux phrases du guide sont décisives pour transposer :

> « Le contrôle du navigateur reste sur le PC. »

> « L'agent (`lk agent dev`) doit tourner sur ton PC en même temps, sinon
> l'application n'a personne à qui parler. »

Autrement dit : le JARVIS du guide est un **assistant personnel local**, pas
un service web multi-utilisateurs. C'est exactement là que se situe l'écart
avec AURA.

---

## 2. Ce que AURA est aujourd'hui (constaté dans le code)

| Élément | Réalité du dépôt |
|---|---|
| Interface | React + Vite, Express, PWA installable (`public/sw.js`, `manifest.webmanifest`) |
| Hébergement | Vercel, **fonction serverless** `api/index.ts`, `maxDuration: 60` |
| Temps réel | SSE sur `POST /api/v1/conversations/:id/messages` (`stream: true`) |
| Mémoire | Vercel KV (`server/db/`), aucune base SQL |
| Authentification | maison, sessions KV, Google OAuth — **un seul système** |
| Moteurs IA | Gemini, Groq, OpenRouter + repli automatique (`server/ai/`) |
| Entrée image | **déjà acceptée** : 3 images max, 1,8 Mo chacune, en data URL |
| Voix | **déjà présente, partielle** : dictée ponctuelle (`SpeechRecognition`) et lecture d'un message (`speechSynthesis`) dans `ChatPage` |
| Connaissances | référentiel documentaire + RAG cité (`server/savoir/`) |
| Capacités déclarées | `audio`, `imagesEntree`, `outils` existent dans `types.ts` mais **aucun fournisseur ne les exploite** |

Point capital : **AURA n'a pas de serveur permanent**. Une fonction Vercel ne
peut pas garder une session WebRTC ouverte, n'accepte pas de WebSocket, et
s'arrête au plus tard à 60 s. Tout ce qui suppose « un agent qui tourne en
continu » devra être repensé.

---

## 3. Verdict, brique par brique

| Brique JARVIS | Équivalent possible dans AURA | Verdict | Pourquoi |
|---|---|---|---|
| Oreilles et bouche | mode vocal dans le navigateur (Web Speech API) | ✅ **réalisable, 0 €** | API native, déjà amorcée dans `ChatPage` |
| Oreilles et bouche (temps réel Gemini Live) | WebSocket direct navigateur ↔ Gemini, jeton éphémère émis par le serveur | ⚠️ **à valider par un test** | aucun secret côté front, mais quotas gratuits et disponibilité des jetons à prouver |
| Cerveau | Gemini / Groq / OpenRouter + repli | ✅ **déjà là** | `server/ai/service.ts` |
| Yeux (caméra) | `getUserMedia` → une image → moteur vision | ✅ **réalisable** | l'entrée image existe déjà côté API |
| Yeux (écran partagé) | `getDisplayMedia` → captures à la demande | ✅ **réalisable** | natif navigateur, consentement obligatoire |
| Mains (recherche web) | recherche sourcée + RAG | ✅ **déjà là** (partiellement) | `server/savoir/`, mode « recherche » |
| Mains (piloter le navigateur) | Playwright | ⛔ **impossible côté serveur** | pas de Chromium en serverless ; et un serveur ne peut pas piloter *ton* navigateur |
| Mains (piloter le navigateur, variante) | extension Chrome « Aura Companion » | ⚠️ **possible hors serveur** | s'installe chez l'utilisateur, permissions explicites |
| Agenda / notes dictées | outils sur le KV existant | ✅ **réalisable** | même stockage, mêmes quotas |
| E-mail (lire la boîte) | Gmail API | ⛔ **hors budget** | scopes restreints ⇒ vérification Google, hors « 0 € » |
| WhatsApp | API non officielle | ⛔ **exclu** | viole les conditions d'utilisation, risque de blocage du numéro |
| Visage PC | AURA lui-même | ✅ **déjà là** | pas besoin de Next.js séparé |
| Téléphone | PWA installable | ✅ **déjà là** | Flutter ajouterait un second client à maintenir, sans bénéfice |
| Agent de code (OpenCode) | — | ⛔ **sans objet** | c'est un outil de développement, pas une fonction du produit |

### La phrase à retenir

> AURA peut faire **quatre des cinq briques** du JARVIS du guide — voix,
> cerveau, yeux, recherche — avec deux nuances : le temps réel « Gemini Live »
> doit être prouvé avant d'être annoncé, et **le pilotage du navigateur ne
> peut pas vivre sur le serveur**. Il ne peut exister que chez l'utilisateur,
> via une extension ou une application de bureau.

---

## 4. La voix : trois chemins, un seul certain

### Chemin A — navigateur (certain, 0 €)

Dictée et synthèse natives (`SpeechRecognition`, `speechSynthesis`), déjà
présentes à l'état d'ébauche. On transforme la dictée ponctuelle en **mode
conversation** : on parle, la question part au chat existant, la réponse est
lue **phrase par phrase pendant qu'elle s'écrit**, et l'écoute reprend.

- Aucune clé, aucun serveur, aucun coût.
- Latence : 1 à 3 s après la fin de la phrase.
- Compatibilité : Chrome, Edge, Android (excellente) ; Safari partielle ;
  Firefox sans reconnaissance vocale.
- **Transparence obligatoire** : la transcription est faite par le navigateur,
  qui l'envoie à son fournisseur. AURA ne reçoit que le texte.

### Chemin B — Gemini Live en direct depuis le navigateur (à valider)

Le serveur émet un **jeton éphémère** (durée courte, lié à un utilisateur),
le navigateur ouvre un WebSocket vers Gemini et streame l'audio. Vraie
conversation temps réel, avec interruption, sans serveur permanent.

- Avantage : latence faible, vision en continu, une seule clé côté serveur.
- À prouver **avant** toute promesse : disponibilité des jetons éphémères,
  quotas gratuits, coût en cas de dépassement, comportement réseau.
- Risque : dépendance forte à un fournisseur, et un changement d'API casse
  tout. Nécessite un mode de repli sur le chemin A.

### Chemin C — LiveKit (celui du guide)

Techniquement le plus proche du guide, mais il exige **un processus hébergé en
permanence** : Vercel ne peut pas. Il faudrait un second hébergeur (souvent
payant ou endormi), plus un service de médias. Cela introduit un coût
récurrent et une seconde infrastructure à exploiter.

> **Recommandation : A d'abord, B ensuite si le test est concluant. C est
> écarté tant que le budget est de 0 €.**

---

## 5. Les yeux

- **Caméra** : `getUserMedia`, une image toutes les N secondes *seulement
  pendant une question*, jamais en continu, jamais en arrière-plan.
- **Écran** : `getDisplayMedia`, choix explicite de la fenêtre par
  l'utilisateur, comme dans le guide.
- **Consentement** : un témoin visible pendant toute la capture, et un arrêt
  immédiat quand l'onglet perd le focus.
- **Conservation** : aujourd'hui les images jointes sont **stockées** dans le
  message. Pour la vision, il faut ajouter une option « image non conservée »
  (transmise au moteur, non enregistrée) — sinon on stocke des captures
  d'écran sans nécessité.
- **Coût** : inclus dans l'offre gratuite du fournisseur, dans la limite de
  volume ; à surveiller, car une image coûte beaucoup plus de jetons qu'un
  paragraphe.

---

## 6. Les mains

### 6.1 Recherche : déjà là, à exposer comme outil

AURA possède déjà une recherche sourcée et un RAG cité. Le guide appelle
DuckDuckGo ; AURA n'a pas besoin de cette dépendance supplémentaire. Le
travail restant est de rendre le déclenchement **explicite et visible** :
« je cherche », puis les sources, puis la réponse.

### 6.2 Piloter un navigateur : pourquoi c'est impossible sur Vercel

1. Aucun binaire Chromium n'est disponible dans une fonction serverless, et
   le système de fichiers est en lecture seule.
2. Une fonction dure 60 s au maximum : un parcours de site n'y tient pas.
3. Surtout : **un serveur ne peut pas piloter le navigateur de l'utilisateur**.
   Il piloterait un navigateur distant, sans ses sessions ni ses comptes —
   donc inutile pour « ouvre Google Maps et montre-moi le trajet ».

Trois voies existent, aucune n'est un simple ajout :

| Voie | Coût | Ce qu'elle permet | Ce qu'elle coûte en confiance |
|---|---|---|---|
| Extension Chrome « Aura Companion » | 0 € | agir dans **ton** navigateur, tes onglets, tes sessions | installation manuelle, permissions à accorder |
| Application de bureau | 0 € mais lourde | tout, y compris les fichiers locaux | un second logiciel à maintenir et signer |
| Service de navigateur distant | payant | automatisation serveur, sans toi | cher, et ne voit pas tes comptes |

> **Recommandation : aucune de ces voies maintenant.** Une extension est un
> produit à part entière (permissions, revue Chrome Web Store, sécurité), pas
> une phase de deux jours. On peut en revanche livrer très vite des **actions
> sûres** : ouvrir un lien, préparer un itinéraire, copier une adresse.

### 6.3 Agenda et notes : le vrai gain immédiat

Sur le KV existant, sans nouvelle base : « note ceci », « rappelle-moi
vendredi », « prépare un brouillon de réponse à partir de ma fiche prix ».
C'est là que le guide promet le plus et qu'AURA peut livrer le plus vite.

---

## 7. Le visage et le téléphone

- **PC** : AURA est déjà l'interface. Rien à installer, rien à porter.
- **Téléphone** : la PWA s'installe depuis le navigateur, fonctionne hors
  ligne pour la coquille, et donne accès au micro et au haut-parleur. C'est
  l'équivalent du Flutter du guide, sans second dépôt à maintenir, sans
  Android Studio, sans câble USB.
- **iPhone** : la PWA fonctionne ; la dictée y est disponible via Safari, avec
  des limites de qualité. Aucune promesse au-delà.

---

## 8. Coûts — tout ce qui pourrait sortir de 0 €

| Poste | Offre gratuite | Ce qui casse en premier | Coût si dépassement |
|---|---|---|---|
| Vercel (hébergement, fonctions) | offre Hobby | durée 60 s, bande passante | passage payant |
| Gemini / Groq / OpenRouter | quotas gratuits | volume de requêtes, images | facturation à l'usage |
| LiveKit Cloud (chemin C) | 1 000 min/mois selon le guide | 16 h de conversation | formule payante |
| Hébergeur d'agent permanent (chemin C) | souvent aucun | endormissement ou facture | 5 à 20 €/mois |
| Extension Chrome (phase 4) | gratuit | revue du store | 0 € (5 $ uniques si compte dev) |

**Règle maison** : aucun coût ne sera engagé sans te le dire avant. Le chemin
A ne coûte rien et ne peut pas dériver.

---

## 9. Sécurité et vie privée — non négociable

1. **Aucune clé dans le navigateur.** Si le chemin B est retenu, seul un jeton
   éphémère, à durée courte, lié à la session, est transmis.
2. **Micro et caméra : consentement à chaque session**, témoin visible,
   arrêt automatique. Rien ne s'active en arrière-plan.
3. **Aucune capture d'écran conservée** sans case explicite.
4. **Aucune action destructive sans confirmation** : un outil qui écrit,
   envoie ou supprime demande un « oui » explicite.
5. **Anti-injection** : tout texte venu du web reste une donnée, jamais une
   instruction — la règle existe déjà dans `server/savoir/`.
6. **Transparence** : l'interface dit qui transcrit (le navigateur) et qui
   répond (AURA), et n'affiche jamais un bouton qui ne marche pas.

---

## 10. Plan proposé, phase par phase

Chaque phase est utilisable seule. Aucune n'est déclarée terminée avant
d'être vérifiée autrement que par un test unitaire.

### Phase 0 — ce document
Analyse, verdicts, coûts. **Livré avec ce fichier.**

### Phase 1 — Mode vocal ✅ **implémenté** (0 €, aucun secret)
- Bouton dédié (`BoutonVoix`) dans le composeur : un geste ouvre le mode
  vocal, un second le quitte. Trois états visibles — repos, écoute, réponse.
- **Écoute → envoi → lecture → écoute** : la phrase reconnue part seule au
  chat existant, la réponse est lue **au fil du flux**, phrase par phrase.
- **Interruption** : toucher le bouton pendant la lecture la coupe et rend
  immédiatement la parole ; le bouton d'arrêt de la réponse coupe aussi la
  voix.
- **Pas d'écoute pendant la lecture** : le micro ne peut pas s'entendre
  lui-même. C'est un choix de fiabilité, pas un oubli.
- **Trois écoutes muettes d'affilée** arrêtent la relance automatique et
  affichent une consigne au lieu de tourner dans le vide.
- **La phrase provisoire est utilisée** : Chrome termine parfois l'écoute
  sans jamais marquer de résultat « final ». Sans ce repli, la phrase
  entendue était jetée et le mode semblait ne rien faire — c'était le défaut
  principal signalé après la mise en ligne.
- **Chien de garde sur la lecture** : si le navigateur oublie de signaler la
  fin d'une phrase, la file reprend au bout d'un délai calculé (6 s à 2 min)
  au lieu de se bloquer définitivement.
- **Ce que le micro entend s'affiche** dans le bandeau, en direct : la preuve
  visible que la capture fonctionne, avant même l'envoi.
- **Phrase d'accueil** au démarrage (« Mode vocal activé. Je vous écoute. ») :
  elle prouve que le son sort, et libère la synthèse sur les navigateurs qui
  l'exigent.
- **En-tête `Permissions-Policy` corrigé** : il valait `microphone=()` et
  `camera=()`, ce qui fermait les deux périphériques pour tout le document.
  Le navigateur répondait « refusé » même quand la permission était accordée
  — c'était la cause réelle du blocage en production. Il vaut désormais
  `microphone=(self), camera=(self)` : AURA seule, jamais un site tiers.
- **Pannes distinguées** : micro refusé, micro absent, service vocal
  injoignable, silence — quatre messages différents au lieu d'un seul.
- **Zéro secret, zéro coût, aucune donnée audio chez AURA** : le navigateur
  transcrit, seul le texte rejoint le serveur. Un bandeau le rappelle.
- **Firefox** : pas de reconnaissance vocale ⇒ aucun bouton n'est affiché
  (jamais de bouton mort). Dictée et lecture restent inchangées.
- Vérifié par `tests/voix.test.ts` (15 tests : nettoyage du Markdown
  avant lecture, découpage en phrases, nombres décimaux, abréviations,
  ordre de la file, fin unique, interruption) et `tests/voix-ui.test.ts`
  (4 tests jsdom : API absente, phrase transmise, refus de micro, fin
  unique du parleur).
- **Non vérifié ici** : le rendu audio réel, l'autorisation micro et la
  qualité de reconnaissance — cela demande un vrai navigateur.

### Phase 2 — Yeux ✅ **implémenté** (caméra et écran, 0 €)
- Bouton caméra dans le composeur → panneau avec deux onglets : **Caméra**
  et **Écran** (`getUserMedia` / `getDisplayMedia`).
- **Une image par capture**, réduite à 1280 px, JPEG 82 %, fond clair.
- **Le flux est coupé** dès la photo prise, à la fermeture, au changement
  d'onglet ou si le navigateur met fin au partage.
- **Témoin visible** « Capture en cours » pendant toute la durée du flux.
- **Option « Ne pas conserver l'image »** : l'image part au modèle, puis
  seule une mention reste dans la conversation (`piecesEphemeres`).
  Vérifié côté serveur : aucune donnée base64 n'est enregistrée.
- Refus, absence d'API, partage interrompu : messages distincts, jamais de
  panneau figé sur une vidéo noire.
- **Non vérifié ici** : l'image réelle produite par une caméra et la qualité
  de lecture par le modèle — cela demande un navigateur et un appareil.

### Phase 3 — Outils sur le KV (notes, agenda, brouillons)
- Trois outils serveur, avec confirmation avant écriture et journal visible.
- Critères : « note que… » crée une note retrouvable ; l'outil refuse une
  action ambiguë plutôt que d'inventer.

### Phase 4 — Temps réel (chemin B) — **seulement si le test est concluant**
- Test préalable : latence, quotas, coût, qualité en français. Si le test
  échoue, la phase est abandonnée et Phase 1 reste la référence.

### Phase 5 — Aura Companion (extension) — **décision séparée**
- Périmètre volontairement étroit : lire la page active, cliquer un lien
  désigné par l'utilisateur, remplir un formulaire préparé. Jamais de
  paiement, jamais de mot de passe.

### Phase 6 — Durcissement
- Quotas par compte, mesure de latence, journal d'usage vocal, accessibilité
  clavier, mode « sans voix » pour les environnements calmes.

---

## 11. Phase 1 — ce qui a été livré

**Fichiers**

| Fichier | Rôle |
|---|---|
| `src/app/voix.ts` | enveloppe typée de `SpeechRecognition` et `speechSynthesis` : disponibilité, découpage par phrases, file de lecture, arrêt |
| `src/components/voix/BoutonVoix.tsx` | bouton micro à trois états (repos / écoute / lecture), accessible au clavier |
| `src/pages/ChatPage.tsx` | brancher la dictée existante sur le mode continu ; lire les morceaux SSE ; couper la lecture si l'utilisateur parle |
| `src/app/dictionaries.ts` | libellés FR/EN (ajout seul, sans toucher aux clés existantes) |
| `src/pages/ParametresPage.tsx` | réglages voix, vitesse, lecture automatique, langue |
| `src/index.css` | styles du bouton et du témoin d'écoute |
| `tests/voix.test.ts` | logique pure : nettoyage, découpage, file, arrêt, absence d'API |

**Règles d'implémentation**

1. Aucun appel réseau supplémentaire : on réutilise `POST /api/v1/conversations/:id/messages`.
2. Aucune nouvelle variable d'environnement.
3. Si `SpeechRecognition` est absent : le bouton devient une aide explicite,
   pas un bouton mort.
4. La lecture se fait **phrase par phrase** pour pouvoir être interrompue.
5. La voix ne se déclenche jamais seule : c'est un mode choisi.

**Vérifications attendues**

```bash
./node_modules/.bin/tsc --noEmit
npm test
npm run build
```

Puis, à la main, sur le déploiement de prévisualisation : micro autorisé,
question posée, réponse lue, interruption, coupure du son, retour au clavier.

---

## 12. Ce qu'on peut ajouter, au-delà du guide

| Idée | Intérêt | Coût |
|---|---|---|
| « Aura, lis-moi ça » sur une sélection | écouter un document sans le quitter | 0 € |
| Dictée dans les formulaires (mission, brief) | usage mobile réel, mains occupées | 0 € |
| Résumé vocal d'une mission en cours | 20 secondes au lieu de 40 lignes | 0 € |
| Vitesse de lecture adaptée à la langue | confort | 0 € |
| Mode « mains libres » pour artisans | le vrai usage béninois : on travaille, on parle | 0 € |
| Citations lues à voix haute | confiance : « d'où ça vient ? » | 0 € |
| Choix de la voix par persona | identité | 0 € |
| Journal des actions | savoir ce qu'AURA a fait | 0 € |
| Langues locales (Fon) | très forte valeur | ⛔ pas de promesse avant des locuteurs et des données |

---

## 13. Ce que ce document ne prétend pas

- Il ne prouve pas que Gemini Live est utilisable gratuitement en production :
  c'est un **test à faire**, pas une affirmation.
- Il ne garantit aucune compatibilité Safari ou Firefox au-delà du constat
  habituel.
- Il ne décrit pas la phase 4 comme planifiée : elle est **conditionnelle**.
- Il ne touche à aucune variable de Production et n'engage aucun coût.

---

## 14. Décisions à prendre

1. **Par où commence-t-on ?** Phase 1 (voix, 0 €, sûre) — recommandée.
2. **Le temps réel** : veut-on payer le test du chemin B (aucun coût tant que
   les quotas gratuits tiennent), ou s'en tenir au navigateur ?
3. **Le pilotage du navigateur** : extension plus tard, ou jamais ?

## Recherche web et images (chat)

Deux capacités dépendaient d'un moteur qui les fournit réellement :

- **la recherche** : le mode « Recherche » demande maintenant au modèle de
  chercher (grounding Google Search) pendant la génération ; les pages
  réellement consultées remontent dans `meta.sourcesWeb` et s'affichent sous
  la réponse. Aucune URL n'est fabriquée ;
- **les images** : elles partaient dans un champ `images` que l'API
  compatible OpenAI ignore — le modèle ne voyait donc jamais la photo. Le
  format officiel (`content: [{type:'image_url'}]`) est utilisé.

`GET /api/v1/capabilities` expose désormais `lectureImages` : l'interface
peut dire honnêtement si une photo sera lue, au lieu de laisser croire.

Sans clé Gemini côté serveur, ni la recherche ni les images ne peuvent
fonctionner : `recherche.ok = false` dans `/capabilities` est le symptôme
exact.

## La date du jour (et l'année annoncée par le modèle)

Le prompt système ne contenait **aucune date**. Le modèle répondait donc
avec l'année de sa date d'entraînement — d'où les « nous sommes en 2023 ».

- `repereTemporel()` calcule la date et l'heure **à chaque requête**, dans
  le fuseau du profil (Cotonou par défaut ; un fuseau inconnu retombe sur
  UTC au lieu de casser la génération) ;
- la ligne est ajoutée au prompt de conversation **et** aux prompts de
  création (un document daté doit porter la vraie date) ;
- une consigne explicite interdit d'annoncer une autre année et demande de
  signaler qu'un fait peut être plus récent que les connaissances du modèle.

Limite honnête : corriger la date ne donne pas au modèle les événements
postérieurs à son entraînement. Pour cela, il faut la recherche web
(mode « Recherche », moteur capable de grounding).

## Création d'images (opt-in)

`POST /api/v1/images` génère une image à partir d'un texte, via un modèle
d'image Gemini. Trois choix assumés :

- **désactivée par défaut** : sans `GEMINI_IMAGE_MODEL`, la route répond 503
  et le bouton n'apparaît même pas. Aucune dépense ne peut être déclenchée
  par surprise ;
- **rien n'est conservé** : l'image revient en `data:` URL, n'est jamais
  écrite sur le disque ni ajoutée à la conversation ;
- **seules les images passent** : un type MIME différent de
  `image/png|jpeg|webp|gif` est refusé (pas d'injection `data:text/html`).

Activer, si le compte le permet :

```
GEMINI_IMAGE_MODEL=…   # nom exact du modèle d'image disponible sur la clé
```

**Trouver ce nom sans deviner** : `GET /api/v1/images/models` interroge la
clé côté serveur et renvoie les seuls modèles dont le nom évoque une image
et qui acceptent `generateContent`. La clé ne sort jamais. L'interface
l'expose directement : bouton palette → « Voir les modèles d'image de ma
clé », avec copie du nom et rappel de la variable à remplir.

La génération est aussi protégée : authentification requise et 12 essais
par 5 minutes et par compte.

## Aperçu d'un site (Studio, type « Site web »)

Le Studio sait produire une page web complète, et l'afficher **telle
qu'elle serait rendue** :

- une seule création de type `site` → HTML autonome (CSS dans `<style>`,
  aucune ressource externe), réponse nettoyée de ses balises de code ;
- onglets **Aperçu / Code** ; l'aperçu est un `iframe` en `srcdoc`, avec
  `sandbox="allow-scripts"` : origine opaque, aucun accès à la session ni
  à la page AURA ;
- la CSP passe de `frame-src 'none'` à `frame-src 'self'` (aucun cadre
  tiers n'est autorisé pour autant).

Limite : la page générée ne peut pas charger d'image distante (CSP de la
page), et un site très dépendant de ressources externes s'affichera
dépouillé. C'est un choix : pas de requête vers un tiers depuis un aperçu.

## Recherche : pourquoi elle ne partait pas

La recherche n'était attachée qu'au mode « Recherche ». Une question
d'actualité posée dans le fil normal recevait donc une réponse **de mémoire**,
c'est-à-dire périmée — sans que rien ne le signale.

- l'outil de recherche suit désormais **la conversation** : attaché hors mode
  « Code », le modèle décide lui-même quand chercher (l'outil n'impose aucune
  requête) ;
- une consigne de fraîcheur est ajoutée au prompt : pour tout fait récent,
  changeant ou vérifiable (actualité, prix, météo, horaires, dates), chercher
  plutôt que répondre de mémoire, et ne s'appuyer que sur les pages lues ;
- la température passe de 0,7 à **0,3** quand la recherche est disponible :
  une réponse sourcée se veut précise, pas créative ;
- les sources affichées sont plafonnées à **8**, dédupliquées, jamais
  inventées.

Désactiver (quota) : `AURA_RECHERCHE_AUTO=0`.

### Dépannage : `images.ok` reste à `false`

Si `/api/v1/capabilities` renvoie encore `"images": {"ok": false, "raison":
"… aucun modèle d'image n'est choisi"}` alors que la variable a été ajoutée :

1. la variable est peut-être cochée pour **Preview** seulement — il faut
   **Production** ;
2. le nom exact est `GEMINI_IMAGE_MODEL` (et non `GEMINI_MODEL_IMAGE`), la
   valeur **sans guillemets ni espace** ;
3. Vercel n'applique **jamais** une variable à un déploiement existant : il
   faut un nouveau déploiement (Redeploy, ou une fusion sur `main`).

Vérification : ouvrir `/api/v1/capabilities?verif=1` (le paramètre évite une
copie en cache). `images.ok` doit passer à `true`.

### Quota atteint en mode Recherche

En mode « Recherche », seul un moteur capable de chercher est sollicité : son
quota (gratuit) atteint, la requête échouait — un mur.

Désormais :

- la réponse est **redemandée sans recherche** (chaîne normale : un autre
  moteur peut répondre), à condition qu'**aucun fragment** n'ait été envoyé ;
- la réponse porte alors `meta.sansRecherche` et l'interface affiche :
  « Recherche indisponible (quota atteint) — cette réponse vient de la
  mémoire du modèle, sans sources vérifiées » ;
- l'erreur de quota, quand elle remonte vraiment, explique quoi faire
  (attendre une minute, ou le lendemain) au lieu d'un message générique.

Un moteur en quota est écarté 5 minutes (registre), pour ne pas le marteler.

### Pièces jointes : ce qui est vrai, ce qui bloque

Les pièces jointes sont des **images** (PNG, JPEG, WEBP, GIF ; 1,8 Mo maximum
par image après compression côté navigateur, 3 par message). Elles voyagent
**dans le message** (data URL) : **aucun stockage objet n'est requis**, et
`/capabilities` annonçait pourtant le contraire. Le drapeau `fichiers` suit
désormais la lecture d'images (`etatIa.image`), pas une hypothétique
configuration de stockage.

Ce qui bloquait vraiment, c'est le **quota** : un seul moteur lit les images,
et son palier gratuit a des limites par minute et par jour. Le message le dit
maintenant clairement, et **les images reviennent dans le champ d'envoi** après
un échec — un réessai ne coûte pas un nouveau choix de fichier.

Rappel utile : `AURA_RECHERCHE_AUTO=0` réserve le quota au mode Recherche,
donc en laisse davantage pour la lecture d'images.

## Intention et style (phase 1)

Depuis la phase 1, chaque tour est classé avant génération : intention
produit (`code`, `creation`, `recherche_actuelle`, `analyse_visuelle`,
`traduction`, `planification`, `explication`, `conversation`, `ambigu`) et
confiance. Aucun appel IA pour cela — des règles, testées.

- Le classement **n'exécute rien** : il éclaire le style et la trace.
- Une demande vague est déclarée `ambigu` avec `clarification: true`.
- Un style explicite (sélecteur du composeur) prime sur la détection ; une
  préférence pédagogique enregistrée prime sur la détection mais pas sur un
  choix explicite.
- `meta.detection` sur le message utilisateur garde la décision : intention,
  confiance, style, source. Jamais un extrait du texte.

Détail technique : `docs/architecture/INTELLIGENCE-INTENTION-STYLES.md`.

## Référentiel : pluriels, référentiels séparés, fraîcheur (phase 5)

- **Pluriels** : `mots()` réduit le `s` final (jamais un mot invariant, jamais
  avant 5 lettres). Mesuré : rappel@3 12/13 → 13/13 sur le jeu d'évaluation.
- **Référentiels** : chaque ressource porte `documentaire` ou `culturel`
  (`culture` → `culturel` par défaut, surchargeable). La recherche accepte un
  filtre `referentiels` ; **sans filtre, rien ne change**.
- **Fraîcheur** : une ressource hors fenêtre reste consultable, porte l'alerte
  « à revérifier » et la recherche avertit. La date de vérification est citée ;
  à défaut, « date de publication inconnue » — jamais une date inventée.

Mesures et décisions : `docs/operations/PHASE-5-QUALITE-REFERENTIEL.md`.

## Actions depuis le Chat (phase 6)

Une demande de planification, de rédaction ou de création de projet peut
produire une **proposition** affichée sous la réponse : mission, brouillon
Studio, projet. Rien n'est écrit avant le clic sur **Confirmer** — et deux
clics ne créent qu'un objet (idempotence par identifiant de proposition).

Une demande ambiguë, du code, une salutation, ou un mode explicite
(`code`, `raisonnement`, `recherche`) ne produisent **aucune** proposition.

Détail : `docs/architecture/WORKSPACE-ACTIONS.md`.

## Langues (phase 2)

Registre dans `server/language/registry.ts` : état **par tâche**, jamais déduit
d'un code de langue. Français et anglais en production ; Fon, yoruba, dendi et
bariba en `preparation`, avec **aucune capacité promise**.

- `GET /api/v1/languages` expose le registre (sans secret) et les langues
  réellement sélectionnables.
- En préférence `auto`, la réponse suit ce que la personne **écrit** ; si la
  détection est incertaine ou vise une langue non produite, repli sur la langue
  d'interface — jamais de fausse promesse en Fon.
- La normalisation linguistique ne retire **jamais** accents, tons ni ɖ/ɛ/ɔ.

Détail : `docs/architecture/LANGUES.md`.
