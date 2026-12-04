"""Outils d'Aura Compagnon — ce que l'agent peut décider de faire.

Trois outils, trois règles :
  - la recherche ne garde rien et cite sa source ;
  - une note n'est écrite qu'après confirmation (la règle est dans le prompt,
    et l'outil refuse un texte vide) ;
  - l'heure vient du fuseau configuré, jamais d'une invention.

Aucun outil ne lit un fichier sensible, n'ouvre un compte ni ne dépense.
"""

from __future__ import annotations

import asyncio
import logging
import os
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from livekit.agents import RunContext, function_tool

logger = logging.getLogger("aura.tools")

# Fuseau par défaut : Cotonou (UTC+1, sans heure d'été).
FUSEAU = os.getenv("AURA_FUSEAU", "Africa/Porto-Novo")
# Chemin des notes : relatif au projet, jamais construit depuis une phrase.
NOTES = Path(os.getenv("AURA_NOTES", "notes.md"))


# ───────────────────────── Recherche ─────────────────────────


def _chercher_sync(requete: str, maximum: int = 4) -> list[dict]:
    """Recherche DuckDuckGo — sans clé, sans compte.

    Le paquet a changé de nom (`duckduckgo_search` → `ddgs`) : on accepte les
    deux pour ne pas casser au premier `uv sync`.
    """
    try:
        from ddgs import DDGS  # type: ignore
    except ImportError:  # pragma: no cover - dépend de l'installation
        from duckduckgo_search import DDGS  # type: ignore

    with DDGS() as moteur:
        return list(moteur.text(requete, max_results=maximum))


@function_tool()
async def chercher_web(context: RunContext, requete: str) -> str:
    """Cherche sur internet une information actuelle : météo, actualité,
    prix, horaires, adresse, résultat récent. Donne une requête courte.

    Renvoie des extraits avec leur titre et leur site. Résume ensuite à
    l'oral en deux phrases, en nommant la source.
    """
    requete = (requete or "").strip()
    if not requete:
        return "La recherche a échoué : la requête est vide."

    try:
        # L'appel est bloquant : on le sort de la boucle audio.
        resultats = await asyncio.to_thread(_chercher_sync, requete)
    except Exception as e:  # noqa: BLE001 - on rend un message propre à l'agent
        logger.error("Recherche « %s » en échec : %s", requete, e)
        return f"La recherche a échoué : {e}"

    if not resultats:
        return "La recherche n'a rien renvoyé. Dis-le franchement."

    lignes = []
    for r in resultats[:4]:
        titre = (r.get("title") or "").strip()
        corps = (r.get("body") or "").strip()
        site = (r.get("href") or "").strip()
        if not corps:
            continue
        lignes.append(f"- {titre} ({site}) : {corps}")

    if not lignes:
        return "La recherche n'a rien renvoyé d'exploitable."
    return "Résultats de recherche :\n" + "\n".join(lignes)


# ───────────────────────── Notes ─────────────────────────


@function_tool()
async def noter(context: RunContext, texte: str) -> str:
    """Enregistre une note dans le fichier notes.md du projet.

    N'appelle cet outil qu'APRÈS avoir reformulé la note et obtenu un « oui »
    explicite de l'utilisateur. Ne l'utilise jamais pour un mot de passe, un
    code ou un numéro de carte.
    """
    texte = (texte or "").strip()
    if not texte:
        return "Rien n'a été enregistré : la note est vide."
    if len(texte) > 2000:
        return "La note est trop longue : demande à l'utilisateur de la résumer."

    horodatage = datetime.now(ZoneInfo(FUSEAU)).strftime("%Y-%m-%d %H:%M")
    try:
        nouveau = not NOTES.exists()
        with NOTES.open("a", encoding="utf-8") as f:
            if nouveau:
                f.write("# Notes d'Aura\n\n")
            f.write(f"- **{horodatage}** — {texte}\n")
    except OSError as e:
        logger.error("Écriture de la note impossible : %s", e)
        return f"La note n'a pas pu être enregistrée : {e}"

    return "Note enregistrée."


# ───────────────────────── Heure ─────────────────────────


@function_tool()
async def heure_locale(context: RunContext) -> str:
    """Donne la date et l'heure locales (fuseau de l'utilisateur)."""
    maintenant = datetime.now(ZoneInfo(FUSEAU))
    jours = [
        "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche",
    ]
    mois = [
        "janvier", "février", "mars", "avril", "mai", "juin",
        "juillet", "août", "septembre", "octobre", "novembre", "décembre",
    ]
    return (
        f"{jours[maintenant.weekday()]} {maintenant.day} "
        f"{mois[maintenant.month - 1]} {maintenant.year}, "
        f"{maintenant.strftime('%H:%M')} ({FUSEAU})."
    )
