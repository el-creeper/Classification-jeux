# 🎯 VennGamer — Micro · Meso · Macro

> **Découvre quel type de joueur tu es vraiment** grâce au Diagramme de Venn **Micro · Meso · Macro**, et classe les jeux avec la communauté.

Application web interactive inspirée de la vidéo [« What Kind of Gamer Are You, Really? »](https://youtu.be/EtI5DT7twd8) de **Cam_IX** (elle-même inspirée du cadre *Micro / Meso / Macro* de **Surnex**).

---

## 💡 Le concept : le Test de la Triche

Les genres classiques (*FPS, RPG, Course, Puzzle…*) prédisent mal ce qu'on aime vraiment. *Trackmania* et *Mario Kart* sont tous deux des jeux de course, mais ils ne sollicitent pas du tout les mêmes mécanismes cognitifs.

Pour classer n'importe quel jeu, on applique le **Test de la Triche** : *« Quelle triche casserait complètement ce jeu ? »*

| Pilier | Ce qu'il teste | La triche qui casse le jeu | Exemples de base |
| :--- | :--- | :--- | :--- |
| 🔴 **Micro** | Exécution, réflexes, rythme, aim, mémoire musculaire | Un **aimbot** ou un script d'inputs parfaits | *osu!, Geometry Dash, Trackmania, Beat Saber* |
| 🟠 **Meso** | Psychologie, bluff, lecture adverse, information cachée, RNG | Un **wallhack** / voir les cartes cachées | *Among Us, Poker, Pierre-Feuille-Ciseaux, Liar's Bar* |
| 🔵 **Macro** | Stratégie long terme, systèmes, économie, optimisation | Un **moteur IA** / coach optimal (*Stockfish*) | *Échecs, Factorio, Poly Bridge, Civilization VI* |

Les croisements de ces 3 cercles forment **7 archétypes de joueurs** :
- ⚡ **Le Mécanicien** (*Micro*)
- 🎭 **Le Mentaliste** (*Meso*)
- 🧠 **Le Stratège** (*Macro*)
- 🥊 **Le Duelliste** (*Micro + Meso*) — ex. *Street Fighter 6, Rocket League, Smash Bros.*
- 🔮 **Le Perfectionniste** (*Micro + Macro*) — ex. *Control*
- ♟️ **Le Tacticien** (*Meso + Macro*) — ex. *Slay the Spire, Balatro, TFT, Hearthstone*
- 👑 **Le Compétiteur Complet** (*Micro + Meso + Macro*) — ex. *League of Legends, CS2, Valorant, StarCraft II*

---

## ✨ Fonctionnalités

- **❤️ Tri personnel sur 5 cœurs** : grande interface centrée (*Jeu par jeu* ou *Tous les jeux*), options **Passer** (`Espace`) et **Retour** (`Backspace`), raccourcis clavier `1` à `5`.
  - `1 ❤️` : J'ai joué mais j'aime pas / basique
  - `2 ❤️` : Sympa mais bon je relancerais pas
  - `3 ❤️` : Jeu sympa
  - `4 ❤️` : J'y joue souvent
  - `5 ❤️` : Banger absolu
- **◎ Diagramme de Venn épuré & Résultats** : affichage minimaliste en points de couleur, calcul en direct de ton centre de gravité (**Ta Zone**), barres Micro / Meso / Macro, **recommandations sur-mesure** avec score d'affinité, **export PNG**, et **comparaison avec un ami** via un code à 6 caractères.
- **🗳️ Tri Communautaire en direct** : glisse le pion d'un jeu directement sur le Diagramme de Venn (ou ajuste les 3 curseurs du *Test de la Triche*) pour voter sa position, visualiser le nuage de votes, les jeux les plus débattus et les écarts par rapport à la vidéo.
- **🔍 Ajout de jeux avec autocomplétion & pochettes** : recherche intégrée (sans clé API) sur **Steam Store** (jeux vidéo), **TheBoardGameDB** (jeux de société) et **Wikipédia** pour récupérer automatiquement le titre et l'image.
- **👤 Menu Compte** : gestion du pseudo local, statistiques personnelles et réinitialisation protégée des notes.

---

## 🚀 Installation & Lancement

**Prérequis** : uniquement **Python 3.10+** (aucune dépendance externe à installer, tout utilise la bibliothèque standard Python + SQLite).

```bash
# Cloner le dépôt
git clone https://github.com/el-creeper/Classification-jeux
cd "Classification jeux"

# Lancer le serveur local
python server.py
```

Puis ouvre **http://127.0.0.1:8000** dans ton navigateur.  
Sous Windows, tu peux aussi double-cliquer directement sur **`start.bat`**.

*(La base SQLite `data/community.db` est créée automatiquement au premier lancement avec les 32 exemples issus de la vidéo originale.)*

---

## 📁 Structure du projet

```text
├── server.py               # Serveur HTTP Python (stdlib), API REST SQLite & proxy de recherche
├── start.bat               # Lanceur rapide Windows
├── public/
│   ├── index.html          # Interface principale (Tri, Résultats, Communauté, Catalogue, Théorie)
│   ├── styles.css          # Design sombre moderne & responsive
│   ├── app.js              # Logique interactive, 5 cœurs, vote drag & drop, autocomplétion
│   ├── venn-math.js        # Géométrie exacte des 7 régions du Diagramme de Venn
│   ├── games-data.js       # Métadonnées des 3 piliers et 7 archétypes
│   └── seed-games.json     # 32 exemples de base de la vidéo originale avec pochettes
└── .gitignore
```

---

## 🙏 Crédits

- Concept et classification inspirés de **Cam_IX** ([vidéo YouTube](https://youtu.be/EtI5DT7twd8)) et **Surnex** (*Once you see this, You'll see Competitive Games Differently*).
- Données d'autocomplétion et jaquettes via les API publiques de Steam Store, TheBoardGameDB et Wikipédia.
