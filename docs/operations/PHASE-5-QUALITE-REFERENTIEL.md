# Phase 5 — qualité du référentiel : ce qui a été mesuré

**Date** : 13 décembre 2026 · branche `arena/1b5c4ef6-aura` (depuis `916e3f7`).

Le plan demande une mesure avant d'ajouter de la complexité (embeddings,
reranking). Voici la mesure, puis la seule correction qu'elle a justifiée.

## 1. Le corpus d'évaluation

13 fiches de test (administration, entrepreneuriat, culture, géographie,
éducation, statistiques, institutions, numérique) et 13 questions, chacune
visant **une** fiche. Corpus de test uniquement : organisme « Test », il ne
sert jamais de connaissance réelle.

Trois métriques : top-1, rappel@3, MRR.

## 2. Résultat avant correction

```
top1 = 12/13   MRR = 0,923   rappel@3 = 12/13
échec : « Comment obtenir une bourse d'études ? » → aucun passage
```

La fiche « Bourses d'études » existait, était active, et **n'était pas
retrouvée**. Cause : l'analyse lexicale ne réduisait pas les pluriels.
`bourse` (question) ne rencontrait jamais `bourses` (document) — aucun mot
commun, BM25 = 0, le passage était éliminé avant classement.

## 3. La correction

`server/savoir/texte.ts` : réduction prudente du pluriel dans `mots()`, donc
appliquée **identiquement** à l'index et à la question.

- uniquement le `s` final ;
- jamais avant 5 lettres (`cas`, `os`, `pays`, `mois` intacts) ;
- jamais sur `ss` (`classe` → `classe`) ;
- liste d'invariants explicite : `cours`, `corps`, `temps`, `francais`,
  `acces`, `processus`, `succès`, etc.

Pas de stemmer complet : il faudrait une dépendance et un réglage par langue,
pour un gain non mesuré. Ici, un seul caractère suffit et reste réversible.

## 4. Résultat après correction

```
top1 = 13/13   MRR = 1,000   rappel@3 = 13/13
```

Le test `tests/savoir-qualite.test.ts` verrouille ces seuils (top-1 ≥ 12,
rappel@3 = 13, MRR ≥ 0,90) : une régression future échouera.

## 5. Référentiels séparés

Nouveau champ `referentiel` (`documentaire` | `culturel`) :

- déduit du domaine à l'ingestion (`culture` → `culturel`, sinon
  `documentaire`), surchargeable explicitement à l'import ;
- absent des ressources plus anciennes → lu comme `documentaire`, sans
  migration destructive ;
- filtre **disponible** (`referentiels`) mais **pas imposé** : sans filtre, la
  recherche se comporte exactement comme avant (test dédié) ;
- propagé jusqu'aux références citées et affiché dans l'administration.

Pourquoi ne pas filtrer par défaut : une question sur le vodun peut légitimement
citer un texte administratif sur le patrimoine. Séparer les régimes de vérité
ne veut pas dire interdire le croisement — cela veut dire **savoir lequel on
cite**.

## 6. Fraîcheur

Vérifié par test : une ressource dont la vérification dépasse la fenêtre du
domaine reste **consultable**, porte l'alerte « à revérifier » et la recherche
émet un avertissement. Le bloc cité affiche la date de vérification réelle et
« date de publication inconnue » quand elle manque — jamais une date inventée.

## 7. Embeddings — non activés, et pourquoi

Aucun encodeur n'est enregistré. Le plan demande une comparaison BM25 / hybride
avant activation : elle suppose un encodeur **évalué sur du Fon**, un budget
d'appels et un jeu de test supervisé. Avec un MRR de 1,000 sur le jeu actuel et
aucun encodeur disponible, ajouter des embeddings serait un coût sans preuve.
La décision est donc : **rien**, documenté, plutôt qu'une dépendance décorative.

## 8. Limites

- 13 fiches, c'est petit : le jeu doit grandir avec les vraies ressources.
- Le corpus est en français uniquement ; un jeu Fon viendra en phase 4, avec
  des locuteurs.
- La réduction du pluriel est monolingue par construction ; l'anglais simple
  (`documents`, `prices`) en profite, pas les pluriels irréguliers.
