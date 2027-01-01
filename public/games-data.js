/**
 * Métadonnées des 3 piliers (Micro / Meso / Macro) et des 7 zones du Diagramme de Venn,
 * issues de la vidéo « What Kind of Gamer Are You, Really? » (Cam_IX / Surnex).
 */

window.VENN_PILLARS = {
  micro: {
    id: "micro",
    name: "Micro",
    subtitle: "Exécution & Mécanique",
    color: "#FF4D6D",
    glow: "rgba(255, 77, 109, 0.35)",
    cheatTitle: "Aimbot / Script d'inputs parfaits",
    cheatQuestion: "Un aimbot ou un robot exécutant les touches au millième de seconde casserait-il le jeu ?",
    description:
      "Réflexes, précision du curseur, mémoire musculaire, timing à la frame près et maîtrise physique des commandes.",
    keywords: ["Aim", "Réflexes", "Timing", "Rythme", "Combos"],
  },
  meso: {
    id: "meso",
    name: "Meso",
    subtitle: "Psychologie, Bluff & Lecture",
    color: "#F59E0B",
    glow: "rgba(245, 158, 11, 0.35)",
    cheatTitle: "Wallhack / Rayons X / Voir l'information cachée",
    cheatQuestion: "Voir la main de l'adversaire, sa position cachée ou ses intentions casserait-il le jeu ?",
    description:
      "Mind games, bluff, lecture comportementale, adaptation dans le brouillard d'information et gestion du chaos / RNG.",
    keywords: ["Mind Games", "Bluff", "Reads", "Information cachée", "Adaptation"],
  },
  macro: {
    id: "macro",
    name: "Macro",
    subtitle: "Stratégie, Systèmes & Calcul",
    color: "#38BDF8",
    glow: "rgba(56, 189, 248, 0.35)",
    cheatTitle: "Moteur IA / Coach parfait (ex. Stockfish)",
    cheatQuestion: "Un algorithme calculant l'économie, le build ou le coup optimal casserait-il le jeu ?",
    description:
      "Planification à long terme, gestion de ressources, optimisation de systèmes, builds, économie et contrôle global.",
    keywords: ["Stratégie", "Économie", "Builds", "Optimisation", "Planification"],
  },
};

window.VENN_ZONES = {
  micro: {
    id: "micro",
    label: "Micro Pur",
    shortLabel: "Micro",
    archetype: "Le Mécanicien",
    badge: "⚡",
    color: "#FF4D6D",
    tagline: "La satisfaction du geste parfait.",
    description:
      "Tu adores sentir tes doigts progresser, battre tes records au millième près et entrer dans un état de flow pur où seule l'exécution compte.",
    pillars: ["micro"],
  },
  meso: {
    id: "meso",
    label: "Meso Pur",
    shortLabel: "Meso",
    archetype: "Le Mentaliste",
    badge: "🎭",
    color: "#F59E0B",
    tagline: "Tu ne joues pas au jeu, tu joues contre l'humain en face.",
    description:
      "Ce qui te fait vibrer, c'est lire les hésitations, tendre un piège psychologique, bluffer avec sang-froid et retourner une situation imprévisible.",
    pillars: ["meso"],
  },
  macro: {
    id: "macro",
    label: "Macro Pur",
    shortLabel: "Macro",
    archetype: "Le Stratège",
    badge: "🧠",
    color: "#38BDF8",
    tagline: "L'architecte qui a toujours cinq coups d'avance.",
    description:
      "Tu aimes démonter des systèmes complexes, optimiser chaque ressource, bâtir des machines ou des plans imparables et gagner par la pure réflexion.",
    pillars: ["macro"],
  },
  "micro-meso": {
    id: "micro-meso",
    label: "Micro + Meso",
    shortLabel: "Micro · Meso",
    archetype: "Le Duelliste",
    badge: "🥊",
    color: "#FB923C",
    tagline: "Réflexes fulgurants et guerre psychologique à bout portant.",
    description:
      "Tu t'épanouis dans les confrontations directes : feinter, punir la moindre erreur adverse à la frame près et imposer ton rythme en duel ou arène.",
    pillars: ["micro", "meso"],
  },
  "micro-macro": {
    id: "micro-macro",
    label: "Micro + Macro",
    shortLabel: "Micro · Macro",
    archetype: "Le Perfectionniste",
    badge: "🔮",
    color: "#C084FC",
    tagline: "Un plan redoutable exécuté avec une précision chirurgicale.",
    description:
      "Tu aimes préparer le build, la route ou la synergie idéale puis mettre tes réflexes à l'épreuve pour exécuter ce plan face à des défis exigeants.",
    pillars: ["micro", "macro"],
  },
  "meso-macro": {
    id: "meso-macro",
    label: "Meso + Macro",
    shortLabel: "Meso · Macro",
    archetype: "Le Tacticien",
    badge: "♟️",
    color: "#34D399",
    tagline: "Dompter les probabilités et anticiper les choix adverses.",
    description:
      "Pas besoin de cliquer à 300 APM : ton plaisir vient de la gestion du risque, des pivots stratégiques intelligents et de la lecture du jeu adverse.",
    pillars: ["meso", "macro"],
  },
  all: {
    id: "all",
    label: "Micro + Meso + Macro",
    shortLabel: "Centre (Les 3)",
    archetype: "Le Compétiteur Complet",
    badge: "👑",
    color: "#F8FAFC",
    tagline: "L'alchimie totale : mécanique, lecture humaine et vision globale.",
    description:
      "Tu recherches les grands jeux compétitifs complets où chaque partie sollicite à la fois ton exécution, ton instinct face aux humains et ta maîtrise macro.",
    pillars: ["micro", "meso", "macro"],
  },
};

window.VENN_ZONE_ORDER = [
  "micro",
  "meso",
  "macro",
  "micro-meso",
  "micro-macro",
  "meso-macro",
  "all",
];

/**
 * Fallback léger (uniquement les exemples de la vidéo originale) en mode hors-ligne.
 */
window.FALLBACK_SEED_GAMES = [
  { id: "osu", name: "osu!", genre: "Rythme", icon: "🎯", imageUrl: "", color: "#FF4D6D", isVideoExample: true, micro: 97, meso: 8, macro: 10, cheat: "Un bot de visée et de timing parfait pulvérise tous les scores.", summary: "L'archétype pur du Micro : vitesse du curseur et mémoire musculaire." },
  { id: "geometry-dash", name: "Geometry Dash", genre: "Plateforme / Rythme", icon: "🟨", imageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/322170/header.jpg", color: "#FF6B6B", isVideoExample: true, micro: 95, meso: 5, macro: 12, cheat: "Une macro TAS termine n'importe quel niveau extrême.", summary: "Précision absolue sur un seul bouton." },
  { id: "trackmania", name: "Trackmania", genre: "Course Arcade", icon: "🏎️", imageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2225070/header.jpg", color: "#FB7185", isVideoExample: true, micro: 92, meso: 10, macro: 22, cheat: "Un script d'inputs millimétrés garantit le record du monde.", summary: "Chasse au millième de seconde et trajectoires chirurgicales." },
  { id: "among-us", name: "Among Us", genre: "Déduction Sociale", icon: "🕵️", imageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/945360/header.jpg", color: "#F59E0B", isVideoExample: true, micro: 12, meso: 95, macro: 28, cheat: "Voir les rôles cachés détruit immédiatement tout l'intérêt.", summary: "Bluff, alibis et manipulation sociale pure." },
  { id: "poker", name: "Poker (Texas Hold'em)", genre: "Jeu de Cartes / Bluff", icon: "🃏", imageUrl: "", color: "#FBBF24", isVideoExample: true, micro: 5, meso: 92, macro: 48, cheat: "Voir les cartes cachées des adversaires rend le jeu trivial.", summary: "Information incomplète, psychologie et tells." },
  { id: "chess", name: "Échecs (Chess)", genre: "Jeu de Société / Stratégie", icon: "♟️", imageUrl: "", color: "#38BDF8", isVideoExample: true, micro: 8, meso: 34, macro: 97, cheat: "Un moteur de calcul comme Stockfish bat n'importe quel humain.", summary: "Information parfaite et calcul profond." },
  { id: "factorio", name: "Factorio", genre: "Automatisation", icon: "⚙️", imageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/427520/header.jpg", color: "#0EA5E9", isVideoExample: true, micro: 14, meso: 10, macro: 98, cheat: "Un solveur de ratios résout chaque goulot d'étranglement.", summary: "Optimisation systémique pure et logistique." },
  { id: "street-fighter-6", name: "Street Fighter 6", genre: "Combat 1v1", icon: "🥊", imageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1364780/header.jpg", color: "#FB923C", isVideoExample: true, micro: 88, meso: 86, macro: 32, cheat: "Auto-parry + lecture d'inputs rend imbattable.", summary: "Combos à la frame près et guerre psychologique permanente." },
  { id: "rocket-league", name: "Rocket League", genre: "Sport Arcade", icon: "⚽", imageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/252950/header.jpg", color: "#F97316", isVideoExample: true, micro: 90, meso: 72, macro: 44, cheat: "Bot de contrôle aérien + anticipation des 50/50.", summary: "Mécaniques physiques infinies et feintes en duel." },
  { id: "control", name: "Control", genre: "Action / Aventure", icon: "🔮", imageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/870780/header.jpg", color: "#C084FC", isVideoExample: true, micro: 80, meso: 20, macro: 70, cheat: "Visée parfaite + optimisation des mods et pouvoirs.", summary: "Exécution nerveuse couplée à l'optimisation des pouvoirs." },
  { id: "slay-the-spire", name: "Slay the Spire", genre: "Deckbuilder", icon: "🃏", imageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/646570/header.jpg", color: "#34D399", isVideoExample: true, micro: 6, meso: 68, macro: 90, cheat: "Voir l'ordre exact de la pioche + solveur de deck.", summary: "Planification de deck tout en apprivoisant le hasard." },
  { id: "balatro", name: "Balatro", genre: "Deckbuilder Poker", icon: "🤡", imageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2379780/header.jpg", color: "#10B981", isVideoExample: true, micro: 5, meso: 72, macro: 88, cheat: "Connaître les prochains tirages et shops.", summary: "Mathématiques exponentielles des jokers et gestion du hasard." },
  { id: "league-of-legends", name: "League of Legends", genre: "MOBA", icon: "🏆", imageUrl: "", color: "#F8FAFC", isVideoExample: true, micro: 82, meso: 80, macro: 88, cheat: "Script d'esquive + maphack + coach d'objectifs.", summary: "Le jeu total : skillshots, tracking du jungler et contrôle d'objectifs." },
  { id: "counter-strike-2", name: "Counter-Strike 2", genre: "FPS Tactique", icon: "💣", imageUrl: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/730/header.jpg", color: "#E2E8F0", isVideoExample: true, micro: 90, meso: 84, macro: 76, cheat: "Aimbot + Wallhack + gestion économique parfaite.", summary: "Exécution au headshot, fakes et discipline économique." },
  { id: "starcraft-2", name: "StarCraft II", genre: "STR (RTS)", icon: "🛸", imageUrl: "", color: "#F1F5F9", isVideoExample: true, micro: 88, meso: 76, macro: 94, cheat: "1000 APM + maphack + build order parfait.", summary: "APM extrêmes, scouting et économie de bases." },
];
