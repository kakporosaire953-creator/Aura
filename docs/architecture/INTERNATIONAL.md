# Bilingue pour l'international — comment la langue est choisie

## 1. Ordre de décision (aucune devinette)

| Priorité | Source | Pourquoi |
|---|---|---|
| 1 | `?lang=fr` / `?lang=en` | un lien partagé dit ce qu'il veut ; il devient le choix mémorisé |
| 2 | choix mémorisé (`aura_lang`) | la personne a déjà tranché sur cet appareil |
| 3 | `navigator.languages`, dans l'ordre | un visiteur anglophone ne doit pas arriver sur du français |
| 4 | français | langue de référence du produit |

Une valeur inconnue (`?lang=de`, `<script>`) est **ignorée**, jamais interprétée.
Aucune langue n'est « devinée » au-delà de fr/en : une langue non prise en
charge retombe sur le français, sans prétendre la parler.

## 2. Ce qui suit la langue

- `<html lang>` — lecteurs d'écran, césure, dictionnaires ;
- `document.title`, `meta[name=description]`, `og:title`, `og:description`,
  `og:locale` — un lien partagé en anglais s'affiche en anglais ;
- l'interface entière, via les dictionnaires (678 clés, parité vérifiée) ;
- les e-mails transactionnels (déjà FR/EN) ;
- la langue de conversation, distincte : le serveur suit ce qui est **écrit**
  (voir `docs/architecture/LANGUES.md`).

## 3. Ce que la parité garantit — et ce qu'elle ne garantit pas

`tests/langue-internationale.test.ts` vérifie :

- mêmes clés des deux côtés, aucune chaîne vide, aucun « TODO » ;
- mêmes variables d'interpolation (`{n}`, `%s`) — un compteur cassé est un bug,
  pas une nuance de traduction ;
- aucune phrase française cachée dans l'anglais (au-delà des mots réellement
  communs comme *Chat*, *Studio*, *Missions*).

Il ne dit **pas** qu'une traduction est bonne. Aucun test ne peut le dire :
cela demande une relecture humaine.

## 4. Ce qui reste monolingue

- Les messages d'erreur de l'API (`messageErreur`) sont en français : un client
  non francophone reçoit un code stable (`limite`, `modele-indisponible`…) mais
  un texte français. À traiter si un intégrateur international apparaît.
- Les documents internes (`docs/`, `README.md`) sont en français.
- Aucune URL distincte par langue : pas de `hreflang`, pas de page statique
  anglaise pour les moteurs. Le produit est une application derrière compte ;
  le référencement n'est pas le canal d'acquisition.

## 5. Ajouter une troisième langue

1. Ajouter l'entrée au registre (`server/language/registry.ts`) en
   `preparation` — jamais en production sans évaluation.
2. Étendre `Lang` et `Content` : le test de parité échouera tant que toutes
   les clés ne sont pas présentes, ce qui est le but.
3. Étendre `langueInitiale` et le sélecteur.
4. Ne pas modifier `languesPour('generation')` avant d'avoir mesuré.
