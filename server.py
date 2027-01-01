#!/usr/bin/env python3
"""
VennGamer — Serveur local léger (Python stdlib + SQLite)
- Base contenant uniquement les exemples de la vidéo originale + ajouts réels de la communauté (aucun faux vote).
- Proxy de recherche & autocomplétion en direct (Steam Store + TheBoardGameDB + Wikipédia) avec pochettes/images.
"""

import concurrent.futures
import json
import math
import os
import random
import re
import sqlite3
import string
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "community.db"
SEED_PATH = PUBLIC_DIR / "seed-games.json"

THRESHOLD = 50
USER_AGENT = "VennGamer/1.0 (+https://localhost)"
SEARCH_CACHE: dict[str, list[dict]] = {}


def compute_zone(micro: float, meso: float, macro: float) -> str:
    hi_mi = micro >= THRESHOLD
    hi_me = meso >= THRESHOLD
    hi_ma = macro >= THRESHOLD
    if hi_mi and hi_me and hi_ma:
        return "all"
    if hi_mi and hi_me:
        return "micro-meso"
    if hi_mi and hi_ma:
        return "micro-macro"
    if hi_me and hi_ma:
        return "meso-macro"
    if hi_mi:
        return "micro"
    if hi_me:
        return "meso"
    if hi_ma:
        return "macro"
    m = max(micro, meso, macro)
    if m == micro:
        return "micro"
    if m == meso:
        return "meso"
    return "macro"


def clamp_score(val) -> int:
    try:
        v = int(round(float(val)))
    except (TypeError, ValueError):
        return 50
    return max(0, min(100, v))


def slugify(text: str) -> str:
    s = text.lower().strip()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s[:48] or "jeu"


def get_db() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def init_db():
    conn = get_db()
    with conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS games (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                genre TEXT NOT NULL,
                icon TEXT NOT NULL DEFAULT '🎮',
                image_url TEXT NOT NULL DEFAULT '',
                color TEXT NOT NULL DEFAULT '#38BDF8',
                is_video_example INTEGER NOT NULL DEFAULT 0,
                is_community_added INTEGER NOT NULL DEFAULT 0,
                added_by TEXT NOT NULL DEFAULT 'Vidéo',
                base_micro REAL NOT NULL,
                base_meso REAL NOT NULL,
                base_macro REAL NOT NULL,
                cheat TEXT NOT NULL DEFAULT '',
                summary TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS community_votes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
                voter_name TEXT NOT NULL DEFAULT 'Anonyme',
                micro REAL NOT NULL,
                meso REAL NOT NULL,
                macro REAL NOT NULL,
                comment TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_votes_game ON community_votes(game_id);

            CREATE TABLE IF NOT EXISTS shared_profiles (
                code TEXT PRIMARY KEY,
                pseudo TEXT NOT NULL,
                ratings_json TEXT NOT NULL,
                micro REAL NOT NULL,
                meso REAL NOT NULL,
                macro REAL NOT NULL,
                zone TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )

        # Migration douce si image_url n'existe pas encore
        cols = [r["name"] for r in conn.execute("PRAGMA table_info(games)").fetchall()]
        if "image_url" not in cols:
            conn.execute("ALTER TABLE games ADD COLUMN image_url TEXT NOT NULL DEFAULT ''")

        # Peupler UNIQUEMENT les exemples de la vidéo originale (sans aucun faux vote simulé)
        existing_count = conn.execute("SELECT COUNT(*) FROM games").fetchone()[0]
        if existing_count == 0 and SEED_PATH.exists():
            seed_games = json.loads(SEED_PATH.read_text(encoding="utf-8"))
            now = datetime.now(timezone.utc).isoformat()
            for g in seed_games:
                conn.execute(
                    """
                    INSERT INTO games (
                        id, name, genre, icon, image_url, color, is_video_example,
                        is_community_added, added_by, base_micro, base_meso, base_macro,
                        cheat, summary, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, 1, 0, 'Vidéo', ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        g["id"],
                        g["name"],
                        g["genre"],
                        g.get("icon", "🎮"),
                        g.get("imageUrl", ""),
                        g.get("color", "#38BDF8"),
                        g["micro"],
                        g["meso"],
                        g["macro"],
                        g.get("cheat", ""),
                        g.get("summary", ""),
                        now,
                    ),
                )
    conn.close()


def fetch_all_games_with_community(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute("SELECT * FROM games ORDER BY is_video_example DESC, name ASC").fetchall()
    vote_rows = conn.execute(
        "SELECT id, game_id, voter_name, micro, meso, macro, comment, created_at FROM community_votes ORDER BY id DESC"
    ).fetchall()

    votes_by_game: dict[str, list[sqlite3.Row]] = {}
    for vr in vote_rows:
        votes_by_game.setdefault(vr["game_id"], []).append(vr)

    result = []
    for r in rows:
        gid = r["id"]
        g_votes = votes_by_game.get(gid, [])
        vote_count = len(g_votes)

        if vote_count > 0:
            avg_mi = sum(v["micro"] for v in g_votes) / vote_count
            avg_me = sum(v["meso"] for v in g_votes) / vote_count
            avg_ma = sum(v["macro"] for v in g_votes) / vote_count

            var_mi = sum((v["micro"] - avg_mi) ** 2 for v in g_votes) / vote_count
            var_me = sum((v["meso"] - avg_me) ** 2 for v in g_votes) / vote_count
            var_ma = sum((v["macro"] - avg_ma) ** 2 for v in g_votes) / vote_count
            rms_std = math.sqrt((var_mi + var_me + var_ma) / 3.0)
            controversy = round(min(100.0, (rms_std / 20.0) * 100.0), 1)
            consensus = round(max(0.0, 100.0 - controversy), 1)

            zone_counts: dict[str, int] = {}
            for v in g_votes:
                z = compute_zone(v["micro"], v["meso"], v["macro"])
                zone_counts[z] = zone_counts.get(z, 0) + 1
        else:
            avg_mi, avg_me, avg_ma = r["base_micro"], r["base_meso"], r["base_macro"]
            controversy = 0.0
            consensus = 100.0
            zone_counts = {}

        scatter = [
            {
                "micro": round(v["micro"]),
                "meso": round(v["meso"]),
                "macro": round(v["macro"]),
                "voter": v["voter_name"],
            }
            for v in g_votes[:60]
        ]
        recent_comments = [
            {
                "voter": v["voter_name"],
                "micro": round(v["micro"]),
                "meso": round(v["meso"]),
                "macro": round(v["macro"]),
                "zone": compute_zone(v["micro"], v["meso"], v["macro"]),
                "comment": v["comment"],
                "createdAt": v["created_at"],
            }
            for v in g_votes
            if v["comment"].strip()
        ][:8]

        shift_distance = (
            round(
                math.sqrt(
                    (avg_mi - r["base_micro"]) ** 2
                    + (avg_me - r["base_meso"]) ** 2
                    + (avg_ma - r["base_macro"]) ** 2
                ),
                1,
            )
            if vote_count > 0
            else 0.0
        )

        result.append(
            {
                "id": gid,
                "name": r["name"],
                "genre": r["genre"],
                "icon": r["icon"],
                "imageUrl": r["image_url"] or "",
                "color": r["color"],
                "isVideoExample": bool(r["is_video_example"]),
                "isCommunityAdded": bool(r["is_community_added"]),
                "addedBy": r["added_by"],
                "micro": round(r["base_micro"]),
                "meso": round(r["base_meso"]),
                "macro": round(r["base_macro"]),
                "baseZone": compute_zone(r["base_micro"], r["base_meso"], r["base_macro"]),
                "cheat": r["cheat"],
                "summary": r["summary"],
                "community": {
                    "micro": round(avg_mi, 1),
                    "meso": round(avg_me, 1),
                    "macro": round(avg_ma, 1),
                    "zone": compute_zone(avg_mi, avg_me, avg_ma),
                    "voteCount": vote_count,
                    "consensus": consensus,
                    "controversy": controversy,
                    "shiftDistance": shift_distance,
                    "zoneBreakdown": zone_counts,
                    "scatter": scatter,
                    "comments": recent_comments,
                },
            }
        )
    return result


# ==================== RECHERCHE EXTERNE (AUTOCOMPLÉTION + IMAGES) ====================

def http_get_json(url: str, timeout: float = 3.5):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def search_steam(query: str) -> list[dict]:
    try:
        q = urllib.parse.quote(query)
        url = f"https://store.steampowered.com/api/storesearch/?term={q}&l=french&cc=FR"
        data = http_get_json(url, timeout=3.5)
        items = data.get("items", [])[:6]
        out = []
        for it in items:
            appid = it.get("id")
            name = it.get("name", "").strip()
            if not name:
                continue
            header_img = (
                f"https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{appid}/header.jpg"
                if appid
                else it.get("tiny_image", "")
            )
            out.append(
                {
                    "name": name,
                    "kind": "video",
                    "source": "Steam",
                    "genre": "Jeu vidéo",
                    "icon": "🎮",
                    "imageUrl": header_img,
                }
            )
        return out
    except Exception:
        return []


def search_bgdb(query: str) -> list[dict]:
    try:
        q = urllib.parse.quote(query)
        url = f"https://api.theboardgamedb.com/v1/search?q={q}"
        data = http_get_json(url, timeout=3.5)
        rows = data.get("data", []) if isinstance(data, dict) else []
        out = []
        for it in rows[:6]:
            name = (it.get("name") or it.get("title") or "").strip()
            if not name:
                continue
            img = it.get("thumbnail") or it.get("image") or it.get("cover") or it.get("image_url") or ""
            year = it.get("year_published") or it.get("year") or ""
            out.append(
                {
                    "name": name,
                    "kind": "board",
                    "source": "BoardGameDB",
                    "genre": f"Jeu de société{f' ({year})' if year else ''}",
                    "icon": "🎲",
                    "imageUrl": img,
                }
            )
        return out
    except Exception:
        return []


def search_wikipedia(query: str, kind: str) -> list[dict]:
    try:
        suffix = " jeu de société" if kind == "board" else " jeu vidéo" if kind == "video" else " jeu"
        q = urllib.parse.quote(query + suffix)
        url = (
            "https://fr.wikipedia.org/w/api.php"
            f"?action=query&generator=search&gsrsearch={q}&gsrlimit=5"
            "&prop=pageimages|description&pilicense=any&pithumbsize=480&format=json&origin=*"
        )
        data = http_get_json(url, timeout=3.5)
        pages = list((data.get("query", {}).get("pages", {}) or {}).values())
        pages.sort(key=lambda p: p.get("index", 99))
        out = []
        for p in pages:
            title = (p.get("title") or "").strip()
            desc = (p.get("description") or "").strip()
            low = (title + " " + desc).lower()
            is_board = any(w in low for w in ("société", "plateau", "cartes", "échecs", "dés", "pions"))
            is_video = any(w in low for w in ("jeu vidéo", "jeux vidéo", "action", "aventure", "rpg", "nintendo", "playstation"))
            if not (is_board or is_video):
                continue
            thumb = (p.get("thumbnail") or {}).get("source", "")
            clean_title = re.sub(r"\s*\((jeu vidéo|jeu de société|jeu)\)\s*$", "", title, flags=re.I)
            out.append(
                {
                    "name": clean_title,
                    "kind": "board" if is_board and not is_video else "video",
                    "source": "Wikipédia",
                    "genre": "Jeu de société" if (is_board and not is_video) else "Jeu vidéo",
                    "icon": "🎲" if (is_board and not is_video) else "🎮",
                    "imageUrl": thumb,
                }
            )
        return out
    except Exception:
        return []


def search_external_games(query: str, kind: str = "all") -> list[dict]:
    q = query.strip()
    if len(q) < 2:
        return []
    cache_key = f"{kind}:{q.lower()}"
    if cache_key in SEARCH_CACHE:
        return SEARCH_CACHE[cache_key]

    tasks = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        if kind in ("all", "video"):
            tasks.append(ex.submit(search_steam, q))
            tasks.append(ex.submit(search_wikipedia, q, "video"))
        if kind in ("all", "board"):
            tasks.append(ex.submit(search_bgdb, q))
            tasks.append(ex.submit(search_wikipedia, q, "board"))

        merged = []
        for f in tasks:
            try:
                merged.extend(f.result(timeout=4.0))
            except Exception:
                pass

    # Déduplication par nom normalisé (priorité aux résultats avec image)
    by_key: dict[str, dict] = {}
    for item in merged:
        k = re.sub(r"[^a-z0-9]+", "", item["name"].lower())
        if not k:
            continue
        if k not in by_key or (not by_key[k].get("imageUrl") and item.get("imageUrl")):
            by_key[k] = item

    results = list(by_key.values())[:10]
    if len(SEARCH_CACHE) > 200:
        SEARCH_CACHE.clear()
    SEARCH_CACHE[cache_key] = results
    return results


class VennRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC_DIR), **kwargs)

    def log_message(self, format, *args):
        sys.stdout.write(f"[{self.log_date_time_string()}] {format % args}\n")
        sys.stdout.flush()

    def _send_json(self, payload, status=HTTPStatus.OK):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0 or length > 200_000:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            self._send_json({"ok": True, "mode": "server"})
            return

        if path == "/api/search-games":
            qs = parse_qs(parsed.query)
            q = (qs.get("q", [""])[0] or "").strip()
            kind = (qs.get("kind", ["all"])[0] or "all").strip().lower()
            if kind not in ("all", "video", "board"):
                kind = "all"
            results = search_external_games(q, kind)
            self._send_json({"results": results})
            return

        if path == "/api/games":
            conn = get_db()
            try:
                games = fetch_all_games_with_community(conn)
                self._send_json({"games": games})
            finally:
                conn.close()
            return

        if path == "/api/community/activity":
            conn = get_db()
            try:
                rows = conn.execute(
                    """
                    SELECT v.id, v.game_id, g.name AS game_name, g.icon AS game_icon,
                           v.voter_name, v.micro, v.meso, v.macro, v.comment, v.created_at
                    FROM community_votes v
                    JOIN games g ON g.id = v.game_id
                    ORDER BY v.id DESC
                    LIMIT 25
                    """
                ).fetchall()
                total_votes = conn.execute("SELECT COUNT(*) FROM community_votes").fetchone()[0]
                total_games = conn.execute("SELECT COUNT(*) FROM games").fetchone()[0]
                community_games = conn.execute("SELECT COUNT(*) FROM games WHERE is_community_added = 1").fetchone()[0]
                activity = [
                    {
                        "id": r["id"],
                        "gameId": r["game_id"],
                        "gameName": r["game_name"],
                        "gameIcon": r["game_icon"],
                        "voter": r["voter_name"],
                        "micro": round(r["micro"]),
                        "meso": round(r["meso"]),
                        "macro": round(r["macro"]),
                        "zone": compute_zone(r["micro"], r["meso"], r["macro"]),
                        "comment": r["comment"],
                        "createdAt": r["created_at"],
                    }
                    for r in rows
                ]
                self._send_json(
                    {
                        "totalVotes": total_votes,
                        "totalGames": total_games,
                        "communityGames": community_games,
                        "activity": activity,
                    }
                )
            finally:
                conn.close()
            return

        if path.startswith("/api/profile/"):
            code = path.split("/api/profile/", 1)[1].strip().upper()
            conn = get_db()
            try:
                row = conn.execute("SELECT * FROM shared_profiles WHERE code = ?", (code,)).fetchone()
                if not row:
                    self._send_json({"error": "Profil introuvable"}, HTTPStatus.NOT_FOUND)
                    return
                self._send_json(
                    {
                        "code": row["code"],
                        "pseudo": row["pseudo"],
                        "ratings": json.loads(row["ratings_json"]),
                        "micro": row["micro"],
                        "meso": row["meso"],
                        "macro": row["macro"],
                        "zone": row["zone"],
                        "createdAt": row["created_at"],
                    }
                )
            finally:
                conn.close()
            return

        if path == "/":
            self.path = "/index.html"
        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        try:
            body = self._read_json_body()
        except Exception:
            self._send_json({"error": "JSON invalide"}, HTTPStatus.BAD_REQUEST)
            return

        if path == "/api/votes":
            game_id = str(body.get("gameId", "")).strip()
            voter = str(body.get("voter", "Anonyme")).strip()[:32] or "Anonyme"
            comment = str(body.get("comment", "")).strip()[:240]
            micro = clamp_score(body.get("micro"))
            meso = clamp_score(body.get("meso"))
            macro = clamp_score(body.get("macro"))

            if not game_id:
                self._send_json({"error": "gameId requis"}, HTTPStatus.BAD_REQUEST)
                return

            conn = get_db()
            try:
                exists = conn.execute("SELECT id FROM games WHERE id = ?", (game_id,)).fetchone()
                if not exists:
                    self._send_json({"error": "Jeu introuvable"}, HTTPStatus.NOT_FOUND)
                    return

                now = datetime.now(timezone.utc).isoformat()
                with conn:
                    conn.execute(
                        """
                        INSERT INTO community_votes (game_id, voter_name, micro, meso, macro, comment, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        (game_id, voter, micro, meso, macro, comment, now),
                    )
                games = fetch_all_games_with_community(conn)
                updated = next((g for g in games if g["id"] == game_id), None)
                self._send_json({"ok": True, "game": updated}, HTTPStatus.CREATED)
            finally:
                conn.close()
            return

        if path == "/api/games":
            name = str(body.get("name", "")).strip()[:80]
            genre = str(body.get("genre", "Jeu vidéo")).strip()[:48] or "Jeu vidéo"
            icon = str(body.get("icon", "🎮")).strip()[:6] or "🎮"
            image_url = str(body.get("imageUrl", "")).strip()[:400]
            if image_url and not (image_url.startswith("https://") or image_url.startswith("http://")):
                image_url = ""
            added_by = str(body.get("addedBy", "Communauté")).strip()[:32] or "Communauté"
            cheat = str(body.get("cheat", "")).strip()[:240]
            summary = str(body.get("summary", "")).strip()[:240]
            micro = clamp_score(body.get("micro"))
            meso = clamp_score(body.get("meso"))
            macro = clamp_score(body.get("macro"))

            if len(name) < 2:
                self._send_json({"error": "Le nom du jeu doit contenir au moins 2 caractères."}, HTTPStatus.BAD_REQUEST)
                return

            zone_colors = {
                "micro": "#FF4D6D",
                "meso": "#F59E0B",
                "macro": "#38BDF8",
                "micro-meso": "#FB923C",
                "micro-macro": "#C084FC",
                "meso-macro": "#34D399",
                "all": "#F8FAFC",
            }
            color = zone_colors.get(compute_zone(micro, meso, macro), "#38BDF8")

            conn = get_db()
            try:
                base_slug = slugify(name)
                gid = base_slug
                suffix = 2
                while conn.execute("SELECT 1 FROM games WHERE id = ?", (gid,)).fetchone():
                    gid = f"{base_slug}-{suffix}"
                    suffix += 1

                now = datetime.now(timezone.utc).isoformat()
                with conn:
                    conn.execute(
                        """
                        INSERT INTO games (
                            id, name, genre, icon, image_url, color, is_video_example,
                            is_community_added, added_by, base_micro, base_meso, base_macro,
                            cheat, summary, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (gid, name, genre, icon, image_url, color, added_by, micro, meso, macro, cheat, summary, now),
                    )
                    conn.execute(
                        """
                        INSERT INTO community_votes (
                            game_id, voter_name, micro, meso, macro, comment, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        (gid, added_by, micro, meso, macro, summary or cheat or "Ajouté à la base communautaire", now),
                    )
                games = fetch_all_games_with_community(conn)
                created = next((g for g in games if g["id"] == gid), None)
                self._send_json({"ok": True, "game": created}, HTTPStatus.CREATED)
            finally:
                conn.close()
            return

        if path == "/api/profile/share":
            pseudo = str(body.get("pseudo", "Joueur")).strip()[:32] or "Joueur"
            ratings = body.get("ratings", {})
            micro = clamp_score(body.get("micro"))
            meso = clamp_score(body.get("meso"))
            macro = clamp_score(body.get("macro"))
            zone = compute_zone(micro, meso, macro)
            code = "".join(random.choices(string.ascii_uppercase + string.digits, k=6))
            now = datetime.now(timezone.utc).isoformat()

            conn = get_db()
            try:
                with conn:
                    conn.execute(
                        """
                        INSERT INTO shared_profiles (code, pseudo, ratings_json, micro, meso, macro, zone, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (code, pseudo, json.dumps(ratings, ensure_ascii=False), micro, meso, macro, zone, now),
                    )
                self._send_json({"ok": True, "code": code}, HTTPStatus.CREATED)
            finally:
                conn.close()
            return

        self._send_json({"error": "Endpoint inconnu"}, HTTPStatus.NOT_FOUND)


def main():
    port = int(os.environ.get("PORT", "8000"))
    host = os.environ.get("HOST", "127.0.0.1")
    init_db()
    server = ThreadingHTTPServer((host, port), VennRequestHandler)
    print(f"VennGamer démarré sur http://{host}:{port}")
    print(f"Base SQLite communautaire : {DB_PATH}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nArrêt du serveur.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
