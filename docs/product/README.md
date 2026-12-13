# Produit — état fonctionnel AURA Workspace

Identité conservée : « Rubans & sculpture » (Fraunces + Manrope, dégradé
ruban lime→vert→or→feu, logo officiel inchangé). AURA est un environnement
de travail numérique, pas un clone de chatbot.

## Modules — état réel

| Module | État | Réalité |
|---|---|---|
| Vue d'ensemble | ✅ opérationnel | salutation, composeur, actions rapides, continuité de travail sur données persistées ; zéro statistique fictive |
| Assistant | ✅ opérationnel | conversations persistées serveur, streaming SSE + arrêt + régénération + copie, Markdown/tables/code sûrs, contexte visible (mémoires utilisées), saisie vocale et lecture voix (navigateur), états d'erreur honnêtes |
| Projets | ✅ opérationnel | CRUD, objectif/catégorie/instructions, espace projet (conversations, missions, créations, recherches, mémoire), isolation serveur |
| Missions | ✅ opérationnel | persistance API, vues liste/tableau/échéances, sous-tâches, priorités ; aide IA = **proposition validée par l'utilisateur avant enregistrement** |
| Mémoire | ✅ opérationnel | consultation/ajout/modification/désactivation/effacement ; pas de mémorisation automatique ; usage dans les réponses contrôlé par préférence |
| Studio | ✅ opérationnel (si moteur configuré) | génération réelle, versions successives, révision, export Markdown + **Imprimer / PDF** (rendu d'impression isolé) ; aucun pourcentage inventé, aucun contenu prédéfini présenté comme généré |
| Explorer | ⚠️ conditionnel | recherche sourcée réelle (grounding) uniquement si la clé serveur y accède ; sinon **indisponible affichée**, jamais de recherche simulée |
| AURA Local | ✅ opérationnel | profil pays/ville/langue/devise/fuseau/unités/domaine + préférences de réponse ; utilisé comme préférences, jamais présenté comme faits vérifiés |
| Voix | ✅ capacités réelles du navigateur | dictation (SpeechRecognition si disponible), lecture (speechSynthesis) ; sinon boutons absents — aucune reconnaissance simulée |
| Génération d'images | ⚙️ opt-in | active seulement si `GEMINI_IMAGE_MODEL` est posé ; sinon la palette liste les modèles réellement disponibles sur la clé et le bouton reste inerte |
| Pièces jointes | ✅ opérationnel (images) | 3 images max par message (PNG/JPEG/WEBP/GIF, 1,8 Mo après compression), envoyées avec le message — **aucun stockage objet** ; lues par un moteur vision. Pas d'import PDF/DOCX dans le Chat |
| Recherche | ✅ opérationnel | grounding Gemini attaché à toute la conversation hors mode `code` ; sources réelles, repli explicite si le quota tombe |

## Actions depuis le chat

Quand une demande s'y prête — planifier, rédiger, créer un projet — AURA
propose une action sous sa réponse. Elle décrit ce qui sera créé, puis attend
**votre confirmation**. Aucune écriture n'a lieu avant, et un double clic ne
crée pas de doublon.

## Style de réponse

Quatre styles — **Professionnel**, **Pédagogique**, **Naturel**, **Créatif** —
choisissables dans le composeur, avec **Style auto** par défaut : AURA choisit
selon la demande (une explication appelle le pédagogique, une rédaction le
créatif, du code le professionnel). Un style choisi à la main l'emporte
toujours. Les préférences de longueur (concis / détaillé) restent distinctes et
continuent de s'appliquer.

## Mode simulation

Permanent et étiqueté (bannière + badges « Démonstration »), **désactivé par
défaut en production**, entrée volontaire uniquement. Il utilise les mêmes
contrats que l'API (`src/services/local.ts`) et refuse explicitement de
simuler la recherche réelle.

## Règles d'interface tenues

- Aucune mention publique de « gratuits », « free tier » ou de stratégie de
  modèles à bas coût.
- Aucun bouton sans comportement réel ; aucune statistique inventée.
- Limitations affichées honnêtement (« Assistant non configuré »,
  « Stockage non configuré », « Recherche indisponible »).
- Confidentialité : note affichée sur la mémoire ; documentation complète
  dans `docs/ai/` et `docs/database/`.
- Suppression de compte : zone sensible dans Paramètres, confirmation par
  mot de passe + saisie « SUPPRIMER », message d'état accessible à la
  connexion, effacement complet (données, sessions, compte).

## Parcours de référence (§23) — vérifié

Inscription → vue d'ensemble → création de projet → conversation dans le
projet → échange → décomposition IA validée → document rattaché →
persistance après actualisation → retour ultérieur avec les données.
Automatisé dans `tests/parcours-acceptation.cjs` (13/13 vérifications,
captures dans `docs/analyse/`).
