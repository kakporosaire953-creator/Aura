# Intelligence — intention et personnalité (phase 1)

Ce document décrit la couche ajoutée en phase 1 du plan directeur. Il ne
remplace ni `server/ai/` (fournisseurs, routage, repli) ni
`server/services/contexte.ts` (assemblage du contexte) : il les éclaire.

## 1. Pourquoi une couche séparée

Les modes de chat (`conversation`, `raisonnement`, `code`, `recherche`) sont
des **modes techniques** : ils disent *comment* traiter la demande, pas *ce que
la personne cherche à faire*. Résultat concret avant cette couche : « rédige un
rapport » et « corrige ce bug » partaient avec le même traitement par défaut.

La couche d'intelligence ajoute une **intention produit**, indépendante des
fournisseurs, et un **style** de réponse.

| Concept | Où il vit | Ce qu'il décrit |
|---|---|---|
| `IntentionAura` | `server/intelligence/types.ts` | ce que la personne veut faire |
| `StyleAura` | idem | comment AURA répond (personnalité) |
| `TacheAi` | `server/ai/types.ts` | ce qu'un moteur doit produire (existant, inchangé) |

## 2. Détection — règles, pas de modèle

`detecterIntention({ question, mode, images })` retourne :

```ts
{
  intention,        // conversation | explication | code | recherche_actuelle |
                    // analyse_visuelle | traduction | creation | planification | ambigu
  confiance,        // 0…0,95 — jamais 1 : une règle n'est pas une certitude
  sousIntentions,   // lectures concurrentes, pour la trace
  capacites,        // texte | vision | sources | structure
  clarification,    // vrai quand il faut demander plutôt qu'agir
  styleSuggere,
  raisons           // étiquettes techniques : `motif:actualite`, `mode:code`…
}
```

Décisions de conception :

- **Aucun appel IA.** Les règles sont testables, gratuites et explicables. Un
  classifieur par modèle ne se justifierait qu'après une mesure d'échec.
- **Aucun contenu utilisateur dans la sortie.** `raisons` ne contient que des
  étiquettes ; un test vérifie qu'aucun extrait du message ne fuite.
- **La demande vague est une réponse, pas un échec.** « ok », « ? », « et
  alors » → `ambigu` + `clarification: true`. Aucune recherche, aucune action.
- **Deux lectures concurrentes → ambiguïté.** Si deux intentions arrivent à
  moins de 0,15 l'une de l'autre sans signal fort, on ne tranche pas.
- **Le mode explicite reste le signal le plus fort** : `mode: code` classe
  code, `mode: recherche` classe recherche actuelle, une image jointe classe
  analyse visuelle.

## 3. Personnalité — quatre styles, une priorité claire

`server/intelligence/styles.ts` définit `professionnel`, `pedagogique`,
`naturel`, `creatif`, chacun avec une consigne **contraignante** en français et
en anglais (ce qu'il faut faire *et* ce qu'il ne faut pas faire).

Priorité, dans cet ordre et jamais autrement :

1. **choix explicite** de la personne (`style` dans le message) → source `utilisateur` ;
2. **préférence pédagogique** enregistrée → source `preference` ;
3. **détection** du tour → source `auto`.

`concis` et `detaille` ne sont **pas** des styles : ils règlent la longueur et
continuent de le faire. Aucun compte existant ne change de comportement sans
l'avoir demandé — c'est vérifié par un test.

## 4. Ce qui est envoyé au modèle

`construireContexte` accepte un champ facultatif `style` et ajoute sa consigne
**après** le ton et le repère temporel, donc sans jamais écraser la longueur
demandée ni la consigne de fraîcheur.

## 5. Traçabilité et interface

- Chaque message utilisateur porte `meta.detection = { intention, confiance,
  style, source }` : lisible, sans le texte du message.
- Le composeur offre un sélecteur **Style auto / Professionnel / Pédagogique /
  Naturel / Créatif**. `auto` est le défaut ; un choix explicite vaut pour la
  session et prime sur la détection.
- Aucun nom de fournisseur ni de modèle n'est exposé à l'interface.

## 6. Limites assumées

- Les règles sont **lexicales** : une formulation inattendue peut tomber en
  `conversation` plutôt qu'en `creation`. La confiance est exposée pour que
  l'erreur soit visible, pas pour la masquer.
- Aucune intention ne déclenche encore d'action sur le Workspace : c'est la
  phase 6, et toute écriture restera soumise à confirmation.
- Le style ne modifie pas la **qualité factuelle** : les garde-fous
  d'honnêteté (pas de source inventée, pas de chiffre inventé) restent dans
  l'instruction de base, au-dessus des styles.
