# Registre des capacités par environnement

> **But** : ne plus jamais confondre trois choses — ce que le *code* sait faire,
> ce que l'*environnement local* peut faire, et ce que la *production* déclare.
> Chaque ligne est datée et rattachée à un commit. Un « ok » sans preuve n'a
> pas sa place ici.

Dernière mise à jour : **12 décembre 2026** — commit de référence `038f6b8`
(`main`), Node `22.22.3`, npm `10.9.8`.

## 1. Comment lire ce registre

| Colonne | Signification |
|---|---|
| **Code** | la capacité existe dans le dépôt et est couverte par des tests |
| **Local / CI** | elle fonctionne sans secret (fournisseurs simulés, stockage fichier) |
| **Production** | elle est déclarée par `GET /api/v1/capabilities` sur `aura-seven-mocha-51.vercel.app` |
| **Preuve** | ce qui a réellement été observé, et quand |

Une capacité « code OK, production inconnue » n'est **pas** une capacité
livrée : c'est une capacité à vérifier.

## 2. Capacités — relevé du 12/12/2026

| Capacité | Code | Local / CI | Production (`038f6b8`) | Preuve |
|---|---|---|---|---|
| Comptes, sessions, jetons | oui | oui (stockage fichier) | **oui** | `/capabilities` → `comptes: true`, `persistance.mode: "kv"` |
| Assistant texte | oui | oui (mock) | **oui** | `assistant.ok: true` |
| Streaming SSE | oui | oui | **oui** | `assistant.streaming: true` |
| Sortie structurée (Studio, Missions) | oui | oui | **oui** | `assistant.sortieStructuree: true`, `studio.ok: true` |
| Lecture d'images (vision) | oui | oui (mock) | **oui** | `lectureImages.ok: true` |
| Pièces jointes (images, 3 max) | oui | oui | **oui** | `fichiers.ok: true` — suit la lecture d'images, aucun stockage objet |
| Recherche sourcée (grounding) | oui | oui (mock) | **oui** | `recherche.ok: true` |
| Recherche automatique en conversation | oui | oui | **oui** | code `rechercheAutomatique()` ; comportement servi non testé depuis un compte réel |
| Génération d'images | oui | non (pas de clé) | **oui** | `images.ok: true` depuis `038f6b8` (variable `GEMINI_IMAGE_MODEL` lue après redéploiement) |
| Exports documentaires (PDF, DOCX, PPTX, XLSX, CSV, MD, HTML) | oui | oui | **oui** | route sous `authRequise` ; non rejoué sur la production |
| E-mails transactionnels | oui | non (aucun fournisseur) | **oui** | `/api/status` → `features.mail: "live"` |
| Connexion Google | oui | non (pas de client OAuth local) | **oui** | `/api/auth/google/statut` |
| Voix — dictée et lecture | oui (API navigateur) | dépend du navigateur | **non vérifiable côté serveur** | aucune preuve navigateur à ce jour |
| Micro / caméra (capture) | oui (API navigateur) | dépend du navigateur | **non vérifiable côté serveur** | idem |
| Import PDF/DOCX dans le Chat | **non** | — | non | les pièces jointes sont des images ; l'export, lui, produit des documents |
| Fon (langue) | **non** | — | non | aucune donnée autorisée, aucun modèle évalué à ce jour |

## 3. Ce que « ok: true » ne dit pas

- `images.ok: true` signifie **un modèle d'image est choisi**, pas qu'une image
  a été générée avec succès depuis un compte réel.
- `recherche.ok: true` signifie **un moteur de recherche est configuré**, pas
  que chaque réponse contient des sources : le quota peut tomber, et le repli
  sans recherche est alors annoncé dans l'interface.
- `fichiers.ok: true` signifie **les images jointes peuvent être lues**. Cela ne
  dit rien des PDF, DOCX ou ZIP : ils ne sont pas acceptés dans le Chat.
- Aucun drapeau ne prouve la **qualité** d'une réponse, ni le respect d'un
  quota réel.

## 4. Comment re-vérifier (sans secret)

```bash
curl -s https://aura-seven-mocha-51.vercel.app/api/v1/capabilities?verif=1
curl -s https://aura-seven-mocha-51.vercel.app/api/status
curl -s https://aura-seven-mocha-51.vercel.app/api/auth/google/statut
```

Le paramètre `verif` n'a d'autre rôle que de contourner un cache.

À consigner à chaque relevé : **date, commit déployé, sortie brute**. Un
changement de valeur entre deux relevés est un signal, pas un détail.

## 5. Historique des relevés

| Date (UTC) | Commit | Variation observée |
|---|---|---|
| 12/12/2026 | `038f6b8` | `images` passe à `true` (la variable `GEMINI_IMAGE_MODEL` n'était pas lue avant ce déploiement) ; `fichiers` passe à `true` (le drapeau suivait à tort « stockage objet ») |
| 12/12/2026 | `cc7d531` | `images: false` — aucun déploiement postérieur à l'ajout de la variable |
