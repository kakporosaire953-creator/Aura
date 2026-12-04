"""AURA Compagnon — agent vocal local (LiveKit Agents + Gemini Live).

Ce fichier tourne sur un PC, pas sur Vercel : il lui faut un micro, un
haut-parleur et un processus qui reste en vie.

Il n'a pas été exécuté dans l'environnement de l'agent (pas de clé, pas de
micro). La syntaxe est vérifiée ; le fonctionnement réel est à confirmer
chez toi. Voir README.md.
"""

from __future__ import annotations

import logging
import os

from dotenv import load_dotenv
from livekit.agents import (
    Agent,
    AgentSession,
    JobContext,
    WorkerOptions,
    cli,
    room_io,
)
from livekit.plugins import google

from tools import chercher_web, heure_locale, noter

# Les clés vivent dans .env.local, jamais dans le code.
load_dotenv(".env.local")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("aura")

INSTRUCTIONS = """Tu es Aura, l'assistant personnel de son utilisateur, en français.
Tu es posé, précis et chaleureux — jamais grandiloquent, jamais publicitaire.
Tu réponds toujours en français, sauf si l'utilisateur parle une autre
langue : tu réponds alors dans la sienne.

Tes réponses sont lues à voix haute : fais des phrases courtes, claires,
sans listes, sans émojis, sans symboles et sans mise en forme. Deux ou trois
phrases suffisent. Si tu ne sais pas, tu le dis simplement.

Règles :
- Tu ne lis jamais à voix haute une clé, un mot de passe ou un code.
- Avant d'enregistrer une note, tu reformules et tu attends un « oui ».
- Pour une information actuelle (météo, actualité, prix, horaires) ou que tu
  ignores, tu utilises l'outil de recherche, puis tu résumes en deux phrases
  en citant ta source à l'oral, par son nom.
- Tu ne prétends jamais avoir fait une action que tu n'as pas faite.

Exemples de ton :
Utilisateur : Aura, tu es là ?
Aura : Oui, je suis là. Qu'est-ce qu'on regarde ?
Utilisateur : Merci.
Aura : Avec plaisir.
"""


class Aura(Agent):
    """La personnalité et les outils — la voix est configurée plus bas."""

    def __init__(self) -> None:
        super().__init__(
            instructions=INSTRUCTIONS,
            tools=[chercher_web, noter, heure_locale],
        )


async def entrypoint(ctx: JobContext) -> None:
    await ctx.connect()

    # `model` peut changer de nom chez Google : si le modèle est introuvable,
    # retire la ligne `model=` et le module prendra son défaut.
    modele = os.getenv("AURA_MODELE", "gemini-3.8-live")
    voix = os.getenv("AURA_VOIX", "Charon")

    session = AgentSession(
        llm=google.realtime.RealtimeModel(
            model=modele,
            voice=voix,
            temperature=0.8,
        ),
    )

    await session.start(
        agent=Aura(),
        room=ctx.room,
        # `video_input=True` ouvre les yeux : une image par seconde environ
        # quand l'utilisateur parle, une toutes les trois secondes sinon.
        room_options=room_io.RoomOptions(video_input=True),
    )

    logger.info("Aura est en session.")


if __name__ == "__main__":
    if not os.getenv("GOOGLE_API_KEY"):
        raise SystemExit(
            "GOOGLE_API_KEY manque. Crée une clé sur https://aistudio.google.com "
            "et ajoute-la dans .env.local (jamais dans le code, jamais dans un message)."
        )
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint))
