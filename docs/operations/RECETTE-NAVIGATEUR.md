# Recette navigateur — 12 minutes, une seule fois

Aucun test automatisé ne remplace un humain devant l'écran : les 530 tests
vérifient le serveur et les composants, pas le parcours réel d'un doigt sur un
bouton. Cette liste est courte exprès. **Note ce qui casse, même si c'est
« juste » lent.**

À faire sur `https://aura-seven-mocha-51.vercel.app`, sur ordinateur puis sur
téléphone.

## 1. Ouverture (1 min)

| Étape | Attendu |
|---|---|
| Ouvrir la racine | Aucun écran blanc, aucune erreur de console rouge |
| Créer un compte | Arrivée directe dans le chat, sans e-mail de confirmation |
| Se déconnecter, se reconnecter | La session revient, les conversations sont là |

## 2. Le chat répond (3 min)

| Étape | Attendu |
|---|---|
| « Bonjour » | Réponse courte, ton naturel, pas de liste à puces |
| « organise le lancement de ma boutique en étapes » | Une **carte d'action** sous la réponse, avec *Confirmer* |
| Cliquer **Confirmer** | La carte passe à « fait », un lien mène à Missions |
| Cliquer **une seconde fois** | **Aucun** doublon dans Missions |
| Écrire en anglais « How do I get a birth certificate? » | Réponse **en anglais**, même interface française |

## 3. Ce qui ne doit rien écrire (2 min)

| Étape | Attendu |
|---|---|
| « bonjour » (simple salutation) | **Aucune** carte d'action |
| « écris-moi une fonction Python » | Aucune carte d'action |
| Cliquer **Ignorer** sur une carte | Elle disparaît, **rien** n'est créé |

## 4. Modules (4 min)

| Étape | Attendu |
|---|---|
| Missions : créer, renommer, terminer | Chaque état survit à un rechargement |
| Studio : ouvrir la fiche créée depuis le chat | La demande est préremplie, **aucune** génération lancée |
| Studio : lancer une rédaction | Le résultat arrive, révisable |
| Projets, Ressources, Paramètres | S'ouvrent sans erreur, préférences conservées |

## 5. Téléphone (2 min)

| Étape | Attendu |
|---|---|
| Même parcours 1-2 sur mobile | Pas de débordement horizontal, boutons atteignables au pouce |
| Clavier ouvert dans le chat | La zone de saisie reste visible |

## Ce qui compte le plus

1. **Un écran blanc** → dis-le immédiatement, c'est bloquant.
2. **Une carte d'action qui écrit deux fois** → bloquant aussi.
3. **Une réponse en français à une question en anglais** → gênant, pas bloquant.
4. **Une lenteur > 5 s** sur un message simple → à signaler, on mesurera.

Le reste (couleurs, alignements) attendra : ce n'est pas ce qui empêche
d'utiliser Aura.
