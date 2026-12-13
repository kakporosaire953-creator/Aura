# Langues — registre, détection, normalisation (phase 2)

Trois dimensions restent séparées, et le resteront :

| Dimension | Où elle est décidée | Aujourd'hui |
|---|---|---|
| Langue **d'interface** | préférence de l'appareil (`aura_lang`) | fr, en |
| Langue de **conversation** | ce que la personne écrit, ou son choix | fr, en |
| Langue de **traitement** | interne au moteur | jamais exposée |

Le registre est dans `server/language/registry.ts`, la détection dans
`detect.ts`, la normalisation dans `normalize.ts`.

## 1. Statuts — aucune compétence déduite d'un code

- `production` : interface, conversation et traitements testés ;
- `experimental` : activable derrière un drapeau, résultats publiés ;
- `preparation` : présent au registre, **aucune** capacité promise ;
- `indisponible` : retirée, conservée pour ne pas réécrire l'histoire.

| Langue | Statut | Traduction | Génération |
|---|---|---|---|
| Français | production | production | production |
| Anglais | production | production | production |
| Fon | **preparation** | non évaluée | non évaluée |
| Yoruba, Dendi, Bariba | **preparation** | non évaluée | non évaluée |

Aucune tâche n'est marquée `production` pour une langue qui ne l'est pas :
c'est vérifié par test. Le Fon ne sortira de `preparation` qu'après un jeu
d'évaluation **et** une revue par des locuteurs compétents.

## 2. Détection — probable, jamais certaine

`detecterLangue(texte, { forcee?, defaut? })` rend
`{ langue, confiance, incertain, alternatives, raisons }`.

- indices : caractères propres au fon (ɖ, ɛ, ɔ), tons, mots fréquents fr/en/fon ;
- les mots ambigus (« un », « na », « do ») ne comptent que 35 % : sans aucun
  indice discriminant, la confiance est plafonnée à 0,40 et `incertain` est vrai ;
- une langue forcée n'est jamais contredite (confiance 1, raison `langue:forcee`) ;
- `raisons` ne contient que des étiquettes — aucun extrait du texte.

En préférence `auto`, la réponse suit **ce qui est écrit**. Si la détection est
incertaine, ou si la langue détectée n'est pas en production (Fon par exemple),
on retombe sur la langue de l'interface : on ne prétend pas répondre en Fon.

## 3. Normalisation — ne rien détruire

`normaliserLangue(texte)` rend `{ original, derive, cle, regles }` :

- retire les caractères invisibles, unifie guillemets et espaces, applique NFC ;
- **ne retire jamais** un accent, un ton ou un caractère fon ;
- `original` est conservé intact ; `regles` documente chaque opération
  (`version:norm-1`).

C'est l'inverse de `mots()` du référentiel documentaire, qui supprime les
accents pour comparer du français. Deux usages, deux fonctions — les confondre
détruirait l'écriture fon.

## 4. Endpoint public

`GET /api/v1/languages` — sans compte, sans secret :

```json
{
  "langues": [{ "id": "fon", "statut": "preparation", "taches": { "generation": "non-evalue" } }],
  "selectionnables": ["fr", "en"],
  "traduction": ["fr", "en"],
  "generation": ["fr", "en"]
}
```

`selectionnables` ne contient que les langues réellement proposables ; une
interface qui s'y fie ne peut pas promettre le Fon.

## 5. Ce qui n'est pas fait

- L'interface ne propose pas encore de choisir la langue de conversation
  séparément : elle suit la préférence existante (`auto`, `fr`, `en`).
- Aucun corpus Fon n'est intégré : c'est la phase 3 (Language Lab), qui exige
  licences, consentements et stockage objet.
- Aucun ASR/TTS Fon : cela demande un modèle évalué, pas un code de langue.
