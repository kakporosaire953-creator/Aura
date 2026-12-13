# Restaurer une sauvegarde KV — la seule procédure jamais testée

AURA stocke les comptes et les conversations dans Vercel KV (Upstash). Une
sauvegarde qui n'a jamais été restaurée **n'est pas une sauvegarde**. Cette
procédure se fait une fois, en 15 minutes, et se répète ensuite sans stress.

**État réel : non exécutée à ce jour.** Ne pas considérer la reprise après
sinistre comme acquise tant que l'étape 5 n'a pas réussi.

## 0. Ce qu'il faut

- accès au tableau de bord Vercel (projet Aura) et à la base KV ;
- un environnement de prévisualisation pour ne pas toucher la production ;
- 15 minutes.

## 1. Vérifier qu'une sauvegarde existe

Tableau de bord KV → onglet **Backups** (ou *Data Browser* → export).
Si aucun export n'existe : en créer un, noter sa date, s'arrêter là et revenir
dans un mois — la procédure suppose une sauvegarde réelle.

## 2. Compter les données de production (lecture seule)

```bash
node scripts/diagnostic-prod.cjs https://aura-seven-mocha-51.vercel.app
```

Puis, dans le *Data Browser* KV, noter :

- le nombre de clés `aura:compte:*` ;
- le nombre de clés `aura:conv:*` ;
- la date de la dernière écriture.

Écrire ces trois chiffres. Sans eux, impossible de dire si une restauration a
marché.

## 3. Créer le terrain d'essai

1. Dans Vercel → *Storage* → créer une **seconde** base KV (`aura-restauration`).
2. Créer un environnement de prévisualisation qui pointe dessus avec
   `KV_REST_API_URL` / `KV_REST_API_TOKEN` — **jamais** sur la production.
3. Déployer. L'application doit démarrer avec 0 compte.

## 4. Restaurer

Dans la nouvelle base : *Restore* / *Import* → choisir la sauvegarde de
l'étape 1. Attendre la fin.

## 5. Vérifier, chiffre par chiffre

```bash
node scripts/diagnostic-prod.cjs https://<preview-de-restauration>
```

| Contrôle | Attendu |
|---|---|
| Diagnostic complet | Aucun point bloquant |
| Data Browser de la base restaurée | Comptes = chiffre de l'étape 2 |
| Connexion avec le compte de test inclus dans la sauvegarde | Réussie |
| Ouvrir une conversation restaurée | Messages présents, ordre intact |

**Ne jamais tester avec un mot de passe réel que tu ne connais pas.** Créer
d'abord un compte de test en production, l'inclure dans la sauvegarde, puis
l'utiliser.

## 6. Conclure

- Si les chiffres correspondent : noter la date, la durée réelle, l'opérateur.
  La procédure devient une sauvegarde digne de ce nom.
- Si les chiffres ne correspondent pas : **ne rien restaurer en production**.
  Documenter l'écart ; la reprise après sinistre n'existe pas encore.

## Ce que cette procédure ne couvre pas

- La restauration des fichiers envoyés (stockage objet séparé, non configuré).
- La restauration des secrets d'environnement (à conserver hors du dépôt).
