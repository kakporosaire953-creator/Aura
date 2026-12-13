# Validation — Phase 0 (stabilisation, sécurité, documentation)

**Date** : 12 décembre 2026 · **Branche** : `arena/b7d10d64-aura` (depuis
`main` = `038f6b8`) · **Node** `22.22.3` · **npm** `10.9.8`.

Ce rapport ne déclare terminé que ce qui a été **exécuté ici**. Les points
« non exécuté » sont écrits comme tels, sans arrondi.

## 1. Dépendance React Router — une seule voie d'intégration

| Élément | Constat |
|---|---|
| `main` avant ce lot | `react-router-dom` `^7.18.4` (2 avis *high* : prototype pollution via turbo-stream, DoS non authentifié sur l'expansion du manifeste de routes en SSR) |
| PR **#54** (cette branche) | `^7.18.7` |
| PR Dependabot **#47** | `^7.18.7` |
| Comparaison des lockfiles | **identiques** sur les paquets concernés : `react-router@7.18.7`, `react-router-dom@7.18.7`, `cookie@1.1.1` — aucune différence de résolution |
| Voie retenue | **#54** (elle porte aussi la note de contexte) ; #47 devient redondante et pourra être fermée une fois #54 fusionnée |

Vérifications :

```
npm audit → found 0 vulnerabilities
```

`react-router` et `react-router-dom` sont à la **même version** dans le
lockfile : pas de doublon d'implémentation.

## 2. Contrôles automatiques — sorties réelles

| Commande | Résultat |
|---|---|
| `npm ci --legacy-peer-deps` | installation propre, aucune erreur |
| `npm audit` | `found 0 vulnerabilities` |
| `npm run lint` (`tsc --noEmit`) | **0 erreur** |
| `npm test` | **465 / 465**, 0 échec |
| `npm run build` (`vite build`) | **OK** |
| `npm run verif:fonction` | `✓ Fonction serverless : imports ESM résolus, handler chargé.` |

`npm run verif:prod` enchaîne `build`, `verifier-prod.cjs` puis
`verif:fonction` ; il interroge la production publique et n'a pas été rejoué
dans son ensemble ici (réseau sortant restreint dans l'atelier). Les deux
premières étapes ont été exécutées séparément avec succès.

## 3. Documentation réalignée

| ID | Fichier | Correction |
|---|---|---|
| P0-01 | `docs/product/README.md` | « Images / fichiers : non disponible » remplacé par l'état réel : génération **opt-in**, pièces jointes = images lues par un moteur vision, recherche sourcée active |
| P0-02 | `docs/architecture/AI-MULTI-PROVIDER.md` | préambule « clés non configurées » remplacé par un état daté distinguant production, local/CI et ce qui reste non prouvé |
| P0-03 | `docs/architecture/001-architecture-cible.md` | schéma aligné sur le code : fournisseurs Groq/OpenRouter, service central, génération d'images, pièces jointes sans stockage objet |
| P0-04 | `docs/api/README.md` | contrat `/capabilities` complété : `lectureImages` ajouté, tableau de signification exacte des huit drapeaux, et ce que `fichiers` ne signifie **pas** |
| P0-05 | `docs/assistant/README.md`, `src/app/docs.ts` | images opt-in, `/images/models`, pièces jointes réelles (plus de « stockage objet »), dégradation sur quota |
| P0-06 | `README.md`, `.env.example` | `GEMINI_IMAGE_MODEL` et `AURA_RECHERCHE_AUTO` documentés ; défaut Groq corrigé (`openai/gpt-oss-120b` — `llama-3.3-70b-versatile` retiré par Groq le 16/08/2026) ; ligne « non livré » retirée |
| P0-07 | `docs/operations/CAPACITES-ENVIRONNEMENTS.md` | **nouveau** registre daté par environnement, avec colonne « preuve » et historique des relevés |

## 4. Sécurité — vérifications faites sur le code

| Contrôle | Constat |
|---|---|
| Secrets dans le bundle | **aucun** usage de `VITE_*` côté serveur ; aucune variable `VITE_*` référencée dans `src/` ni `server/` |
| Routes coûteuses | toutes les routes v1 sont derrière `authRequise` **sauf** `GET /capabilities` (booléens seulement, aucun secret) ; `/images` = auth + 12/5 min ; `/images/models` = auth |
| Isolation inter-comptes | assurée par les entrepôts par compte ; couverte par `tests/api.test.ts` et `tests/entrepots.test.ts` (accès au contenu d'un autre compte refusé) |
| Cookies | `HttpOnly`, `SameSite=Lax`, `Secure` en production (`serialiserCookie`) |
| En-têtes | CSP stricte (`default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`), `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` caméra/micro limités à l'origine, HSTS en production |
| Validation des entrées | images : MIME en liste blanche, taille par pièce et totale, data URL seulement, **aucune URL distante suivie** ; documents du référentiel : contrôles SSRF existants (`server/savoir/securite.ts`) |
| Actions destructives | suppression de compte : mot de passe + saisie « SUPPRIMER » ; missions : proposition validée avant enregistrement |

## 5. Ce qui n'a **pas** été exécuté

| Point du plan | Statut | Raison |
|---|---|---|
| 0.4 parcours navigateur complet (inscription, chat, images, Studio, missions, PWA, largeurs 360→1920) | **non exécuté** | aucun navigateur disponible dans cet atelier ; je ne déclare pas ce que je n'ai pas vu |
| Vérification des en-têtes **servis** en production | **non exécuté** | réseau sortant limité aux dépôts et registres ; seule la lecture des pages publiques est possible |
| `npm run verif:prod` complet | partiel | étapes build + fonction exécutées ; l'étape réseau ne peut pas l'être ici |
| Restauration d'une sauvegarde KV | **non exécuté** | aucune sauvegarde à disposition ; à traiter avant toute migration de données |

**À faire par un humain avec un navigateur** : le tableau 0.4 du plan, sur un
compte de test, en consignant captures et versions. C'est la seule partie de
la porte de sortie qui reste ouverte.

## 6. Anomalies restantes

### P0 — bloquant pour la suite

Aucune anomalie P0 en suspens après ce lot, sous réserve de la fusion de #54.

### P1 — à traiter en phase 1/2

1. **Aucun parcours navigateur reproductible en CI** : la recette dépend d'une
   exécution manuelle (`tests/parcours-acceptation.cjs` existe mais n'est pas
   branché à `npm test`).
2. **Un seul moteur pour la vision et la recherche** : toute panne de quota
   Gemini dégrade deux fonctions à la fois.
3. **Documents du Chat** : les pièces jointes restent limitées aux images ;
   l'import PDF/DOCX est absent et doit resté annoncé comme tel.
4. **`fichiers` et `lectureImages` sont redondants** : garder les deux pour la
   compatibilité, mais documenter que le premier suit le second.
5. **Préférences de style** : `concis/détaillé/pédagogique` seulement ; les
   quatre styles Aura arrivent en phase 1.

### P2 — dette sans impact utilisateur immédiat

1. `docs/analyse/*` contient des rapports historiques dont certains décrivent
   un état passé : les dater explicitement plutôt que les réécrire.
2. Le script `verif:prod` mélange build et vérifications réseau : le séparer
   rendrait la CI plus lisible.
3. Les parcours navigateur (`tests/parcours-*.cjs`) ne sont pas exécutés par
   `npm test` : les brancher demanderait une image de navigateur en CI.

## 7. Décision

**Go** pour la phase 1 (intelligence et styles), avec une réserve explicite :
la recette navigateur du point 0.4 reste à faire par un humain, et aucune
capacité ne sera annoncée comme validée avant cette recette.

Le correctif de dépendance est intégré **une seule fois** : #54 est la voie
d'intégration, #47 doit être fermée après fusion pour éviter deux chemins.
