# AURA Compagnon — agent vocal local, en Python

C'est le JARVIS du guide, mais **branché sur l'identité d'AURA** : un agent
qui tourne **sur ton PC**, écoute ton micro, répond à voix haute, voit ta
caméra, cherche sur le web, et note ce que tu lui demandes.

> **Statut, sans détour : ce code n'a pas été exécuté dans l'environnement de
> l'agent** (pas de clé API, pas de micro, pas de haut-parleur). Sa syntaxe
> est vérifiée ; son fonctionnement réel doit être confirmé chez toi, étape
> par étape. Aucune promesse au-delà de ça.

---

## Pourquoi Python ici, et pas dans AURA

AURA est un service web : interface React, serveur TypeScript, hébergé sur
Vercel. Un agent vocal temps réel a besoin d'un **processus qui tourne en
permanence** avec accès au micro — ce que Vercel ne fournit pas.

Python a donc sa place **chez toi**, pas dans le nuage : c'est exactement le
modèle du guide, et c'est ce qui permet de rester à **0 €**.

| | AURA (web) | AURA Compagnon (Python, local) |
|---|---|---|
| Où | Vercel | ton PC |
| Micro / caméra | navigateur, à la demande | accès direct |
| Contrôle du navigateur | impossible | possible (Playwright) |
| Coût | 0 € (offres gratuites) | 0 € (offres gratuites) |

---

## Les cinq briques

| Brique | Outil | Où c'est configuré |
|---|---|---|
| Oreilles et bouche | LiveKit Agents (audio) | `src/agent.py` |
| Cerveau | Gemini Live (voix + vision) | `src/agent.py` |
| Yeux | option vidéo de LiveKit | `src/agent.py` |
| Mains | recherche web + notes locales | `src/tools.py` |
| Visage | le navigateur de test de LiveKit | `lk agent dev` |

---

## Démarches exactes

### 1. Préparer le PC

```bash
# Python 3.11+ et uv (https://docs.astral.sh/uv/)
uv --version
```

Sous Windows, `uv` s'installe avec :

```powershell
powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
```

### 2. Créer le projet LiveKit

```bash
winget install LiveKit.LiveKitCLI     # puis rouvrir le terminal
lk cloud auth                          # choisir le projet, autoriser
lk agent init aura --template agent-starter-python
```

Ce dossier (`agent-python/`) **remplace** ensuite le contenu de `aura/src`
par celui fourni ici.

### 3. Installer les dépendances

```bash
cd agent-python
uv sync
```

### 4. La clé Gemini (gratuite)

1. <https://aistudio.google.com> → *Get API key* → créer une clé.
2. La copier dans `.env.local` (jamais dans un message, une capture ou Git) :

```
GOOGLE_API_KEY=ta_cle_ici
```

### 5. Lancer

```bash
lk agent dev
```

Le terminal affiche un lien : ouvre-le, démarre une session, autorise le
micro et parle.

Mode console, sans interface :

```bash
uv run src/agent.py console
```

---

## Ce que l'agent sait faire

| Phrase | Ce qui se passe |
|---|---|
| « Aura, tu es là ? » | réponse vocale immédiate |
| « Quel temps fait-il à Cotonou ? » | recherche web (DuckDuckGo), réponse en une phrase |
| « Note que je dois appeler Koffi demain » | écrit dans `notes.md`, à côté du projet |
| « Note, je dois appeler Koffi demain ? » | **demande confirmation** avant d'écrire |
| « Qu'est-ce que je porte ? » | si la caméra est activée et autorisée |

Les notes sont des **fichiers texte locaux**. Rien n'est envoyé à AURA.

---

## Sécurité — les règles non négociables

- `.env.local` n'est **jamais** commité (le `.gitignore` du dépôt couvre `.env*`).
- Aucune clé dans une capture d'écran, un message, un groupe WhatsApp.
- L'agent **ne touche pas** aux comptes sensibles (banque, Mobile Money).
- Toute action qui écrit demande un **« oui » explicite**.
- Le micro ne s'ouvre que pendant une session ; la caméra seulement si tu
  l'actives.

---

## Limites honnêtes

- **Non testé sur un vrai micro** dans l'environnement de l'agent : à valider
  chez toi.
- Quotas gratuits : Gemini Live et LiveKit ont des limites de volume
  (LiveKit Build : 1 000 minutes d'agent par mois selon le guide). Au-delà,
  l'assistant s'arrête — tu ne paies rien tant que tu n'actives pas la
  facturation.
- Le contrôle du navigateur (Playwright) **n'est pas** inclus ici : c'est une
  étape séparée, avec ses permissions.
- Aucun lien avec ton compte AURA : cet agent est autonome. Le relier à
  l'API d'AURA demanderait un jeton de service, donc une décision de sécurité
  à part.

---

## Fichiers

| Fichier | Rôle |
|---|---|
| `src/agent.py` | personnalité, session Gemini Live, caméra, outils |
| `src/tools.py` | recherche web, notes locales, date et heure |
| `.env.example` | variables attendues, sans valeur |
| `pyproject.toml` | dépendances Python |
| `notes.md` | créé au premier enregistrement |
