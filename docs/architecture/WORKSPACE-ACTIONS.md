# Actions Workspace depuis le Chat (phase 6)

Une proposition n'est pas une commande. Ce document décrit comment AURA passe
d'une demande à une action — et tout ce qui l'empêche d'agir seule.

## 1. Le principe

Le modèle **ne déclenche rien**. À la fin d'un tour, le serveur calcule une
proposition structurée à partir de la détection d'intention (phase 1). Cette
proposition est attachée à la réponse, l'interface l'affiche, et l'écriture
n'a lieu qu'après un clic explicite.

```
message → détection → proposition (aucune écriture)
                       ↓ affichage dans le Chat
                 « Confirmer » → POST /api/v1/actions/:type → écriture
```

## 2. Registre

`server/intelligence/actions.ts` — trois actions, toutes `reversible` sauf
`creer_projet` (`consequential`) :

| Action | Effet | Confirmation | Module |
|---|---|---|---|
| `creer_mission` | ajoute une mission | oui | `/missions` |
| `creer_creation` | crée un **brouillon** Studio, sans génération | oui | `/studio` |
| `creer_projet` | crée un projet avec l'objectif | oui | `/projets` |

Chaque définition déclare ses champs, leur longueur maximale et son niveau
d'impact. Aucune action `destructive` n'existe, et il ne doit pas en exister
sans confirmation forte et journal d'audit.

## 3. Quand une proposition apparaît — et quand elle n'apparaît pas

Règles déterministes, sans appel IA :

- intention `planification` → mission ;
- intention `creation` → brouillon Studio ;
- demande explicite de projet → projet ;
- **rien** pour : demande ambiguë, code, salutation, mode `code` /
  `raisonnement` / `recherche`, demande de moins de 8 caractères, champ
  obligatoire vide.

Une proposition inutile est déjà du bruit : mieux vaut zéro proposition qu'une
carte que personne ne cliquera.

## 4. Exécution (`POST /api/v1/actions/:type`)

- authentification obligatoire (le routeur entier est derrière `authRequise`) ;
- limitation à 20 actions / 5 minutes par compte ;
- **validation stricte** : type connu, champs connus, aucune clé
  supplémentaire, longueurs bornées, champ obligatoire présent ;
- **idempotence** : l'identifiant de proposition est stocké sur l'objet créé
  (`actionId`). Un second clic renvoie l'objet existant avec `deja: true`,
  jamais un doublon ;
- **propriété** : l'écriture se fait dans l'entrepôt du compte authentifié
  (isolation déjà assurée par le middleware), jamais ailleurs ;
- chaque exécution laisse un événement technique (`autre`), sans contenu privé.

## 5. Interface

`src/components/ui/PropositionAction.tsx` : une carte qui décrit l'effet
(« Ajoute une mission… rien n'est enregistré avant votre confirmation »), le
titre concerné, puis deux boutons — **Confirmer**, **Ignorer**. Le bouton se
désactive pendant l'envoi ; après succès, un lien mène au module.

Le brouillon Studio est créé **sans génération** : aucun quota consommé, aucun
contenu affirmé. Studio préremplit la demande de révision à partir de
l'instruction, et la personne décide quand rédiger.

## 6. Limites assumées

- Trois actions seulement, toutes internes au Workspace. Aucune action
  externe (envoyer, publier, payer) n'est prévue ici.
- La proposition est calculée par des règles, pas par le modèle : elle peut
  manquer une intention formulée de façon inhabituelle. Elle ne peut pas en
  inventer une sans signal.
- Pas d'annulation automatique : supprimer l'objet créé se fait dans son
  module, avec les confirmations déjà en place.
