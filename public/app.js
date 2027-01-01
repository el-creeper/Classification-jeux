/**
 * VennGamer — Application interactive Diagramme de Venn (Micro · Meso · Macro)
 * - Étape 1 : Grande fenêtre centrale « Trier mes jeux » (5 cœurs + Passer + Retour)
 * - Étape 2 : Vue dédiée « Mes Résultats » avec Diagramme de Venn épuré & recommandations
 * - Tri communautaire 100 % réel (aucun faux vote), recherche/autocomplétion Steam + BoardGameDB + Wikipédia,
 *   et menu Mon Compte (pseudo + réinitialisation cachée).
 */

(function () {
  const LS_RATINGS_KEY = "venngamer_ratings_v3";
  const LS_PREV_RATINGS_KEY = "venngamer_ratings_v2";
  const LS_PSEUDO_KEY = "venngamer_pseudo_v1";
  const LS_LOCAL_GAMES_KEY = "venngamer_local_games_v1";
  const LS_LOCAL_VOTES_KEY = "venngamer_local_votes_v1";

  const HEART_META = {
    1: { label: "J'ai joué mais j'aime pas / basique", short: "1/5", weight: 0, color: "#64748b", radius: 4 },
    2: { label: "Sympa mais bon je relancerais pas", short: "2/5", weight: 0.5, color: "#94a3b8", radius: 5 },
    3: { label: "Jeu sympa", short: "3/5", weight: 1.5, color: "#38BDF8", radius: 6 },
    4: { label: "J'y joue souvent", short: "4/5", weight: 2.8, color: "#FB923C", radius: 7 },
    5: { label: "Banger absolu", short: "5/5", weight: 4.4, color: "#FF4D6D", radius: 8 },
  };

  function loadMigratedRatings() {
    const v3 = loadJson(LS_RATINGS_KEY, null);
    if (v3 && typeof v3 === "object") {
      const clean = {};
      for (const [k, v] of Object.entries(v3)) {
        const n = Number(v);
        if (n >= 1 && n <= 5) clean[k] = n;
      }
      return clean;
    }
    const v2 = loadJson(LS_PREV_RATINGS_KEY, {});
    const migrated = {};
    const map4to5 = { 1: 1, 2: 3, 3: 4, 4: 5 };
    for (const [k, v] of Object.entries(v2 || {})) {
      const n = map4to5[Number(v)];
      if (n) migrated[k] = n;
    }
    return migrated;
  }

  const state = {
    serverOnline: false,
    games: [],
    activity: [],
    communityStats: { totalVotes: 0, totalGames: 0, communityGames: 0 },
    ratings: loadMigratedRatings(), // { [gameId]: 1 | 2 | 3 | 4 | 5 }
    history: [], // pile d'annulation [{ gameId, prevValue, wasSkipped }]
    pseudo: localStorage.getItem(LS_PSEUDO_KEY) || "",
    activeTab: "sort",

    // Options Diagramme Résultats
    coordSource: "video", // 'video' | 'community'
    vennFilter: "focus", // 'focus' | 'rated' | 'all'
    selectedZoneFilter: null,
    showShiftVectors: false,
    showDotLabels: false,

    // Trieur central
    sorterMode: "cards", // 'cards' (Jeu par jeu) | 'list' (Tous les jeux)
    quickSkipped: new Set(),
    forcedQuickGameId: null,

    // Studio de vote communautaire
    voteGameId: null,
    voteMicro: 50,
    voteMeso: 50,
    voteMacro: 50,
    showScatterCloud: true,
    isDraggingVotePin: false,

    // Autocomplétion externe (Proposer un jeu)
    extSearchKind: "all", // 'all' | 'video' | 'board'
    extSearchTimer: null,
    extLastResults: [],

    // Catalogue
    catalogZone: "all",
    catalogOrigin: "all",
    catalogSort: "affinity",
    catalogSearch: "",

    // Compte (confirmation 2 clics reset)
    resetArmed: false,

    // Comparaison ami
    friendProfile: null,
  };

  /* ==================== UTILITAIRES ==================== */

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveRatings() {
    localStorage.setItem(LS_RATINGS_KEY, JSON.stringify(state.ratings));
  }

  function savePseudo(name) {
    state.pseudo = (name || "").trim();
    localStorage.setItem(LS_PSEUDO_KEY, state.pseudo);
    syncPseudoInputs();
  }

  function syncPseudoInputs() {
    const label = document.getElementById("topbarPseudoLabel");
    if (label) label.textContent = state.pseudo || "Compte";
    ["votePseudo", "newGameAuthor", "sharePseudoInput", "accountPseudoInput"].forEach((id) => {
      const el = document.getElementById(id);
      if (el && el !== document.activeElement) el.value = state.pseudo;
    });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isLogoUrl(url) {
    if (!url) return false;
    return /(\.png(\?|$)|\.svg|logo|Rock-paper-scissors|Osu|Tetris|Valorant|Hearthstone|Teamfight_Tactics|League_of_Legends)/i.test(
      url
    );
  }

  function showToast(message) {
    const container = document.getElementById("toastContainer");
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(6px)";
      el.style.transition = "all 0.25s ease";
      setTimeout(() => el.remove(), 260);
    }, 3000);
  }

  function getCoords(game, source = state.coordSource) {
    if (source === "community" && game.community && game.community.voteCount > 0) {
      return {
        micro: game.community.micro,
        meso: game.community.meso,
        macro: game.community.macro,
        zone: game.community.zone,
      };
    }
    return {
      micro: game.micro,
      meso: game.meso,
      macro: game.macro,
      zone: game.baseZone || VennMath.computeZone(game.micro, game.meso, game.macro),
    };
  }

  function zoneBadgeHtml(zoneId) {
    const z = window.VENN_ZONES[zoneId] || window.VENN_ZONES.all;
    return `<span class="zone-pill" style="border-color:${z.color}66; color:${z.color}">${z.badge} ${escapeHtml(z.archetype)}</span>`;
  }

  function shortZoneBadgeHtml(zoneId) {
    const z = window.VENN_ZONES[zoneId] || window.VENN_ZONES.all;
    return `<span class="zone-pill" style="border-color:${z.color}66; color:${z.color}">${z.badge} ${escapeHtml(z.shortLabel)}</span>`;
  }

  function heartsDisplay(n) {
    if (!n) return "";
    return "❤️".repeat(n) + "🤍".repeat(5 - n);
  }

  function heartsWidgetHtml(gameId, currentVal, attrName = "data-heart-rate") {
    const val = Number(currentVal || 0);
    let html = `<div class="hearts-inline" role="group" aria-label="Noter sur 5 cœurs">`;
    for (let i = 1; i <= 5; i++) {
      html += `<button type="button" class="heart-pip ${i <= val ? "filled" : ""}" ${attrName}="${gameId}" data-hearts="${i}" title="${i}/5 — ${escapeHtml(HEART_META[i].label)}">❤️</button>`;
    }
    html += `</div>`;
    return html;
  }

  /* ==================== DONNÉES & API ==================== */

  function buildOfflineGames() {
    const base = window.FALLBACK_SEED_GAMES.slice();
    const added = loadJson(LS_LOCAL_GAMES_KEY, []);
    const votes = loadJson(LS_LOCAL_VOTES_KEY, []);
    const all = [...base, ...added];

    return all.map((g) => {
      const gVotes = votes.filter((v) => v.gameId === g.id);
      const count = gVotes.length;
      const avgMi = count ? gVotes.reduce((s, v) => s + v.micro, 0) / count : g.micro;
      const avgMe = count ? gVotes.reduce((s, v) => s + v.meso, 0) / count : g.meso;
      const avgMa = count ? gVotes.reduce((s, v) => s + v.macro, 0) / count : g.macro;
      return {
        ...g,
        imageUrl: g.imageUrl || "",
        isCommunityAdded: Boolean(g.isCommunityAdded),
        addedBy: g.addedBy || "Vidéo",
        baseZone: VennMath.computeZone(g.micro, g.meso, g.macro),
        community: {
          micro: Math.round(avgMi * 10) / 10,
          meso: Math.round(avgMe * 10) / 10,
          macro: Math.round(avgMa * 10) / 10,
          zone: VennMath.computeZone(avgMi, avgMe, avgMa),
          voteCount: count,
          consensus: 100,
          controversy: 0,
          shiftDistance: count ? Math.round(Math.hypot(avgMi - g.micro, avgMe - g.meso, avgMa - g.macro) * 10) / 10 : 0,
          zoneBreakdown: {},
          scatter: gVotes.map((v) => ({ micro: v.micro, meso: v.meso, macro: v.macro, voter: v.voter })),
          comments: gVotes.filter((v) => v.comment).slice(0, 6),
        },
      };
    });
  }

  async function fetchInitialData() {
    const statusBadge = document.getElementById("serverStatusBadge");
    try {
      const [gamesRes, actRes] = await Promise.all([
        fetch("/api/games", { cache: "no-store" }),
        fetch("/api/community/activity", { cache: "no-store" }),
      ]);
      if (!gamesRes.ok) throw new Error("API indisponible");
      const gamesData = await gamesRes.json();
      const actData = actRes.ok ? await actRes.json() : {};

      state.serverOnline = true;
      state.games = gamesData.games || [];
      state.activity = actData.activity || [];
      state.communityStats = {
        totalVotes: actData.totalVotes || 0,
        totalGames: actData.totalGames || state.games.length,
        communityGames: actData.communityGames || 0,
      };

      statusBadge.className = "status-dot online";
      statusBadge.querySelector(".status-text").textContent = "Communauté en direct";
    } catch {
      state.serverOnline = false;
      state.games = buildOfflineGames();
      state.communityStats = {
        totalVotes: loadJson(LS_LOCAL_VOTES_KEY, []).length,
        totalGames: state.games.length,
        communityGames: loadJson(LS_LOCAL_GAMES_KEY, []).length,
      };
      statusBadge.className = "status-dot local";
      statusBadge.querySelector(".status-text").textContent = "Mode local";
    }

    if (!state.voteGameId && state.games.length) {
      const rocket = state.games.find((g) => g.id === "rocket-league") || state.games[0];
      selectVoteGame(rocket.id);
    }

    renderAll();
  }

  async function refreshCommunityActivity() {
    if (!state.serverOnline) return;
    try {
      const res = await fetch("/api/community/activity", { cache: "no-store" });
      if (!res.ok) return;
      const actData = await res.json();
      state.activity = actData.activity || [];
      state.communityStats = {
        totalVotes: actData.totalVotes || 0,
        totalGames: actData.totalGames || state.games.length,
        communityGames: actData.communityGames || 0,
      };
    } catch {
      // silencieux
    }
  }

  /* ==================== CALCUL PROFIL (5 CŒURS) ==================== */

  function computeUserProfile() {
    let wSum = 0;
    let mi = 0;
    let me = 0;
    let ma = 0;
    const zoneWeights = {};
    let ratedCount = 0;
    let positiveCount = 0;
    let bangersCount = 0;

    for (const game of state.games) {
      const hearts = Number(state.ratings[game.id] || 0);
      if (!hearts) continue;
      ratedCount++;
      const meta = HEART_META[hearts];
      if (!meta || meta.weight <= 0) continue;

      if (hearts === 5) bangersCount++;
      positiveCount++;
      const c = getCoords(game, state.coordSource);
      mi += c.micro * meta.weight;
      me += c.meso * meta.weight;
      ma += c.macro * meta.weight;
      wSum += meta.weight;
      zoneWeights[c.zone] = (zoneWeights[c.zone] || 0) + meta.weight;
    }

    if (wSum === 0) {
      return {
        hasProfile: false,
        ratedCount,
        positiveCount,
        bangersCount,
        micro: 0,
        meso: 0,
        macro: 0,
        zone: null,
        zoneWeights,
        point: null,
        recommendations: [],
      };
    }

    const avgMi = Math.round(mi / wSum);
    const avgMe = Math.round(me / wSum);
    const avgMa = Math.round(ma / wSum);
    const zone = VennMath.computeZone(avgMi, avgMe, avgMa);
    const point = VennMath.scoresToPoint(avgMi, avgMe, avgMa);

    const profileObj = { micro: avgMi, meso: avgMe, macro: avgMa };
    const recommendations = state.games
      .filter((g) => !state.ratings[g.id])
      .map((g) => {
        const c = getCoords(g, state.coordSource);
        return { game: g, coords: c, score: VennMath.affinityScore(profileObj, c) };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    return {
      hasProfile: true,
      ratedCount,
      positiveCount,
      bangersCount,
      micro: avgMi,
      meso: avgMe,
      macro: avgMa,
      zone,
      zoneWeights,
      point,
      recommendations,
    };
  }

  /* ==================== ONGLET 1 : TRIER MES JEUX ==================== */

  function getNextQuickSortGame() {
    if (state.forcedQuickGameId) {
      const forced = state.games.find((g) => g.id === state.forcedQuickGameId);
      if (forced) return forced;
      state.forcedQuickGameId = null;
    }
    const candidates = state.games
      .filter((g) => !state.ratings[g.id] && !state.quickSkipped.has(g.id))
      .sort((a, b) => Number(b.isVideoExample) - Number(a.isVideoExample));
    if (candidates.length) return candidates[0];
    if (state.quickSkipped.size > 0) {
      state.quickSkipped.clear();
      const retry = state.games.filter((g) => !state.ratings[g.id]);
      if (retry.length) return retry[0];
    }
    return null;
  }

  function renderSorter() {
    const ratedCount = Object.keys(state.ratings).length;
    const total = state.games.length || 1;
    const pct = Math.min(100, Math.round((ratedCount / Math.min(total, 12)) * 100));

    document.getElementById("navRatedCounter").textContent = ratedCount;
    document.getElementById("sortProgressLabel").textContent =
      ratedCount <= 1 ? `${ratedCount} jeu trié` : `${ratedCount} jeux triés`;
    document.getElementById("sortProgressBar").style.width = `${pct}%`;

    const hintEl = document.getElementById("sortMilestoneHint");
    const ctaTitle = document.getElementById("ctaBarTitle");
    const ctaSub = document.getElementById("ctaBarSub");
    const profile = computeUserProfile();

    if (ratedCount === 0) {
      hintEl.textContent = "Note au moins 3 à 5 jeux pour un profil précis";
      ctaTitle.textContent = "Commence par noter quelques jeux ci-dessus";
      ctaSub.textContent = "Dès tes premières notes, ton Diagramme de Venn sera prêt.";
    } else if (!profile.hasProfile) {
      hintEl.textContent = "Donne au moins 2 cœurs à un jeu pour calculer ta zone !";
      ctaTitle.textContent = `${ratedCount} jeu${ratedCount > 1 ? "x" : ""} trié${ratedCount > 1 ? "s" : ""}`;
      ctaSub.textContent = "Les jeux notés 1 cœur sont écartés ; note au moins un jeu à 2–5 cœurs.";
    } else if (ratedCount < 4) {
      hintEl.textContent = `Encore ${4 - ratedCount} jeu(x) conseillé(s) pour affiner`;
      ctaTitle.textContent = "Ton profil est déjà prêt !";
      ctaSub.textContent = "Tu peux voir tes résultats maintenant ou continuer pour plus de précision.";
    } else {
      const z = window.VENN_ZONES[profile.zone];
      hintEl.textContent = `Profil affiné (${ratedCount} / ${total} jeux)`;
      ctaTitle.textContent = `Tes résultats sont prêts — tendance ${z.badge} ${z.archetype} !`;
      ctaSub.textContent = "Ouvre ton Diagramme de Venn épuré pour découvrir ta zone et tes recommandations.";
    }

    const canUndo = state.history.length > 0 || Object.keys(state.ratings).length > 0 || state.quickSkipped.size > 0;
    document.getElementById("qsUndo").disabled = !canUndo;

    // Affichage Jeu par jeu
    const cardEl = document.getElementById("quickSortCard");
    const dockEl = document.getElementById("heartRatingDock");
    const nextGame = getNextQuickSortGame();

    if (!nextGame) {
      dockEl.hidden = true;
      cardEl.innerHTML = `
        <div class="empty-results-card" style="margin:0; padding:34px 20px">
          <div class="empty-icon">🎉</div>
          <h2>Tu as trié tout le catalogue !</h2>
          <p class="muted">Découvre maintenant ta carte complète sur le Diagramme de Venn ou propose de nouveaux jeux.</p>
          <button class="btn btn-primary btn-lg" style="margin-top:12px" data-goto-results="1">
            🎯 Voir mes résultats →
          </button>
        </div>
      `;
    } else {
      dockEl.hidden = false;
      const c = getCoords(nextGame, state.coordSource);
      cardEl.dataset.gameId = nextGame.id;
      const logoCls = isLogoUrl(nextGame.imageUrl) ? "img-logo-fit" : "";
      const bannerHtml = nextGame.imageUrl
        ? `<img class="${logoCls}" src="${escapeHtml(nextGame.imageUrl)}" alt="${escapeHtml(nextGame.name)}" onerror="this.style.display='none'; this.nextElementSibling.style.display='block';" /><span class="hsc-banner-fallback-icon" style="display:none">${escapeHtml(nextGame.icon)}</span>`
        : `<span class="hsc-banner-fallback-icon">${escapeHtml(nextGame.icon)}</span>`;

      cardEl.innerHTML = `
        <div class="hsc-banner">
          ${bannerHtml}
          <div class="hsc-banner-overlay"></div>
        </div>
        <div class="hsc-body">
          <div class="hsc-top">
            <div class="hsc-identity">
              <div class="hsc-icon">${escapeHtml(nextGame.icon)}</div>
              <div>
                <div class="hsc-name">${escapeHtml(nextGame.name)}</div>
                <div class="hsc-meta">
                  ${escapeHtml(nextGame.genre)}
                  ${nextGame.isVideoExample ? " · 🎬 Exemple vidéo" : " · 🌍 Ajout communauté"}
                </div>
              </div>
            </div>
            ${shortZoneBadgeHtml(c.zone)}
          </div>
          <p class="hsc-summary">${escapeHtml(nextGame.summary || "Classé sur le Diagramme de Venn Micro · Meso · Macro.")}</p>
          <div class="hsc-cheat">
            <strong>🕵️ Indice (Test de la Triche) :</strong> ${escapeHtml(nextGame.cheat || "Aimbot, Wallhack ou Moteur IA ?")}
          </div>
        </div>
      `;
    }

    // Affichage Tous les jeux
    const q = (document.getElementById("sorterSearchInput").value || "").trim().toLowerCase();
    const listEl = document.getElementById("sorterGameList");
    const filtered = state.games.filter(
      (g) => !q || g.name.toLowerCase().includes(q) || g.genre.toLowerCase().includes(q)
    );

    listEl.innerHTML = filtered
      .map((g) => {
        const hearts = state.ratings[g.id] || 0;
        const c = getCoords(g, state.coordSource);
        const zm = window.VENN_ZONES[c.zone];
        const thumbHtml = g.imageUrl
          ? `<img class="mini-thumb" src="${escapeHtml(g.imageUrl)}" alt="" onerror="this.style.display='none'" />`
          : `<span style="font-size:1.35rem; width:30px; text-align:center">${escapeHtml(g.icon)}</span>`;
        return `
          <div class="sorter-row">
            <div class="reco-left" data-open-game="${g.id}">
              ${thumbHtml}
              <div>
                <div class="reco-name">${escapeHtml(g.name)}</div>
                <div class="reco-sub">${escapeHtml(g.genre)} · ${zm.badge} ${escapeHtml(zm.shortLabel)}</div>
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:8px">
              ${hearts ? `<span class="muted-xs">${HEART_META[hearts].short}</span>` : ""}
              ${heartsWidgetHtml(g.id, hearts)}
            </div>
          </div>
        `;
      })
      .join("");
  }

  function setHeartRating(gameId, hearts, pushHistory = false) {
    const num = Number(hearts);
    const prev = state.ratings[gameId] || 0;

    if (pushHistory) {
      state.history.push({ gameId, prevValue: prev, wasSkipped: false });
      state.ratings[gameId] = num;
    } else if (prev === num) {
      delete state.ratings[gameId];
    } else {
      state.ratings[gameId] = num;
    }

    state.quickSkipped.delete(gameId);
    state.forcedQuickGameId = null;
    saveRatings();
    renderSorter();
    if (state.activeTab === "results") renderResultsTab();
    if (state.activeTab === "catalog") renderCatalog();
  }

  function skipCurrentQuickGame() {
    const id = document.getElementById("quickSortCard").dataset.gameId;
    if (!id) return;
    state.history.push({ gameId: id, prevValue: state.ratings[id] || 0, wasSkipped: true });
    state.quickSkipped.add(id);
    state.forcedQuickGameId = null;
    renderSorter();
  }

  function undoLastSortAction() {
    const last = state.history.pop();
    if (last) {
      if (last.wasSkipped) {
        state.quickSkipped.delete(last.gameId);
      } else if (last.prevValue > 0) {
        state.ratings[last.gameId] = last.prevValue;
      } else {
        delete state.ratings[last.gameId];
      }
      state.forcedQuickGameId = last.gameId;
      saveRatings();
      renderSorter();
      if (state.activeTab === "results") renderResultsTab();
      return;
    }

    // Repli après rechargement de page : revenir au dernier jeu noté ou passé
    const ratedKeys = Object.keys(state.ratings);
    if (ratedKeys.length > 0) {
      const lastId = ratedKeys[ratedKeys.length - 1];
      delete state.ratings[lastId];
      state.forcedQuickGameId = lastId;
      saveRatings();
      renderSorter();
      return;
    }
    if (state.quickSkipped.size > 0) {
      const skippedArr = Array.from(state.quickSkipped);
      const lastSkipped = skippedArr[skippedArr.length - 1];
      state.quickSkipped.delete(lastSkipped);
      state.forcedQuickGameId = lastSkipped;
      renderSorter();
    }
  }

  /* ==================== RENDU SVG VENN ÉPURÉ ==================== */

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function renderVennBackdrop(svg, options = {}) {
    const {
      onRegionClick = null,
      activeZone = null,
      preferredZone = null,
      zoneWeights = null,
      maxZoneWeight = 1,
      showZoneWatermarks = true,
    } = options;

    const defs = svgEl("defs");
    defs.innerHTML = `
      <filter id="softGlow" x="-45%" y="-45%" width="190%" height="190%">
        <feGaussianBlur stdDeviation="5.5" result="blur"/>
        <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <marker id="shiftArrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#34D399"/>
      </marker>
    `;
    svg.appendChild(defs);

    const regionsGroup = svgEl("g", { class: "venn-regions-layer" });
    for (const zoneId of window.VENN_ZONE_ORDER) {
      const zMeta = window.VENN_ZONES[zoneId];
      const pathD = VennMath.REGION_PATHS[zoneId];

      let fillOpacity = 0.13;
      if (zoneWeights && zoneWeights[zoneId]) {
        const ratio = zoneWeights[zoneId] / Math.max(1, maxZoneWeight);
        fillOpacity = 0.14 + ratio * 0.28;
      }
      if (zoneId === preferredZone) fillOpacity = Math.max(fillOpacity, 0.34);
      if (activeZone && activeZone !== zoneId) fillOpacity *= 0.38;

      const path = svgEl("path", {
        d: pathD,
        fill: zMeta.color,
        "fill-opacity": fillOpacity.toFixed(2),
        stroke: zoneId === preferredZone ? "rgba(255,255,255,0.42)" : "rgba(255,255,255,0.09)",
        "stroke-width": zoneId === preferredZone ? "1.8" : "1",
        class: `venn-region${activeZone === zoneId ? " region-active" : ""}`,
        "data-zone": zoneId,
      });

      if (onRegionClick) {
        path.addEventListener("click", (e) => {
          e.stopPropagation();
          onRegionClick(zoneId);
        });
      }
      regionsGroup.appendChild(path);
    }
    svg.appendChild(regionsGroup);

    const ringsGroup = svgEl("g", { "pointer-events": "none" });
    const ringColors = { micro: "#FF4D6D", meso: "#F59E0B", macro: "#38BDF8" };
    for (const key of ["micro", "meso", "macro"]) {
      const c = VennMath.CIRCLES[key];
      ringsGroup.appendChild(
        svgEl("circle", {
          cx: c.x, cy: c.y, r: c.r, fill: "none",
          stroke: ringColors[key], "stroke-opacity": "0.58", "stroke-width": "1.9",
        })
      );
    }
    svg.appendChild(ringsGroup);

    const labelsGroup = svgEl("g", { "pointer-events": "none" });
    const pillarHeaders = [
      { x: VennMath.CX, y: 27, title: "MICRO", sub: "Exécution · Aimbot", color: "#FF4D6D", anchor: "middle" },
      { x: 46, y: 598, title: "MESO", sub: "Psychologie · Wallhack", color: "#F59E0B", anchor: "start" },
      { x: 694, y: 598, title: "MACRO", sub: "Stratégie · Moteur IA", color: "#38BDF8", anchor: "end" },
    ];
    for (const ph of pillarHeaders) {
      const t = svgEl("text", { x: ph.x, y: ph.y, fill: ph.color, "text-anchor": ph.anchor, class: "venn-pillar-title" });
      t.textContent = ph.title;
      const s = svgEl("text", { x: ph.x, y: ph.y + 15, "text-anchor": ph.anchor, class: "venn-pillar-sub" });
      s.textContent = ph.sub;
      labelsGroup.appendChild(t);
      labelsGroup.appendChild(s);
    }

    if (showZoneWatermarks) {
      const wmPos = {
        micro: { x: VennMath.CX, y: 84 },
        meso: { x: 148, y: 520 },
        macro: { x: 592, y: 520 },
        "micro-meso": { x: 242, y: 256 },
        "micro-macro": { x: 498, y: 256 },
        "meso-macro": { x: VennMath.CX, y: 520 },
        all: { x: VennMath.CX, y: 392 },
      };
      for (const zoneId of window.VENN_ZONE_ORDER) {
        const z = window.VENN_ZONES[zoneId];
        const pos = wmPos[zoneId];
        const lbl = svgEl("text", { x: pos.x, y: pos.y, class: "venn-zone-watermark" });
        lbl.textContent = z.archetype.toUpperCase();
        labelsGroup.appendChild(lbl);
      }
    }
    svg.appendChild(labelsGroup);
  }

  /* ==================== ONGLET 2 : MES RÉSULTATS ==================== */

  function renderResultsTab() {
    const profile = computeUserProfile();
    const emptyBanner = document.getElementById("resultsEmptyBanner");
    const workspace = document.getElementById("resultsWorkspace");

    if (profile.ratedCount === 0) {
      emptyBanner.hidden = false;
      workspace.hidden = true;
      return;
    }

    emptyBanner.hidden = true;
    workspace.hidden = false;

    renderMainVenn(profile);
    renderProfileColumn(profile);
  }

  function renderMainVenn(profile) {
    const svg = document.getElementById("mainVennSvg");
    svg.innerHTML = "";
    const maxW = Math.max(1, ...Object.values(profile.zoneWeights || { a: 1 }));

    renderVennBackdrop(svg, {
      onRegionClick: (zoneId) => {
        state.selectedZoneFilter = state.selectedZoneFilter === zoneId ? null : zoneId;
        renderMainVenn(profile);
      },
      activeZone: state.selectedZoneFilter,
      preferredZone: profile.hasProfile ? profile.zone : null,
      zoneWeights: profile.zoneWeights,
      maxZoneWeight: maxW,
      showZoneWatermarks: true,
    });

    const banner = document.getElementById("zoneFilterBanner");
    if (state.selectedZoneFilter) {
      const z = window.VENN_ZONES[state.selectedZoneFilter];
      document.getElementById("zoneFilterName").textContent = `${z.badge} ${z.archetype} (${z.label})`;
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }

    const recoIds = new Set((profile.recommendations || []).map((r) => r.game.id));

    let primaryGames = [];
    let ambientDots = [];

    if (state.vennFilter === "focus") {
      primaryGames = state.games.filter((g) => Boolean(state.ratings[g.id]) || recoIds.has(g.id));
    } else if (state.vennFilter === "rated") {
      primaryGames = state.games.filter((g) => Boolean(state.ratings[g.id]));
    } else {
      primaryGames = state.games.filter((g) => Boolean(state.ratings[g.id]));
      ambientDots = state.games.filter((g) => !state.ratings[g.id]);
    }

    const primaryCoordItems = primaryGames.map((g) => {
      const c = getCoords(g, state.coordSource);
      return { id: g.id, micro: c.micro, meso: c.meso, macro: c.macro };
    });
    const primaryLayout = VennMath.layoutPoints(primaryCoordItems, 22);

    if (state.showShiftVectors) {
      const shiftLayer = svgEl("g", { "pointer-events": "none" });
      for (const g of primaryGames) {
        if (!g.community || g.community.voteCount === 0 || g.community.shiftDistance < 4) continue;
        const pVideo = VennMath.scoresToPoint(g.micro, g.meso, g.macro);
        const pComm = VennMath.scoresToPoint(g.community.micro, g.community.meso, g.community.macro);
        if (Math.hypot(pComm.x - pVideo.x, pComm.y - pVideo.y) < 5) continue;
        shiftLayer.appendChild(
          svgEl("line", {
            x1: pVideo.x.toFixed(1), y1: pVideo.y.toFixed(1),
            x2: pComm.x.toFixed(1), y2: pComm.y.toFixed(1),
            stroke: "#34D399", "stroke-opacity": "0.75", "stroke-width": "1.6",
            "stroke-dasharray": "4 3", "marker-end": "url(#shiftArrow)",
          })
        );
      }
      svg.appendChild(shiftLayer);
    }

    const tooltip = document.getElementById("vennTooltip");
    const stageEl = document.getElementById("mainVennStage");

    const bindTooltipAndClick = (el, g, isReco = false) => {
      const coords = getCoords(g, state.coordSource);
      const zMeta = window.VENN_ZONES[coords.zone] || window.VENN_ZONES.all;
      const hearts = state.ratings[g.id] || 0;

      el.addEventListener("mouseenter", (e) => {
        const rect = stageEl.getBoundingClientRect();
        const x = Math.min(rect.width - 255, Math.max(10, e.clientX - rect.left + 14));
        const y = Math.min(rect.height - 190, Math.max(10, e.clientY - rect.top - 10));
        tooltip.style.left = `${x}px`;
        tooltip.style.top = `${y}px`;
        const thumbHtml = g.imageUrl
          ? `<img class="tooltip-thumb ${isLogoUrl(g.imageUrl) ? "img-logo-fit" : ""}" src="${escapeHtml(g.imageUrl)}" alt="" onerror="this.style.display='none'" />`
          : "";
        tooltip.innerHTML = `
          ${thumbHtml}
          <div class="tooltip-title">${escapeHtml(g.name)}</div>
          <div class="tooltip-meta">
            ${zMeta.badge} ${escapeHtml(zMeta.archetype)}
            ${hearts ? ` · ${heartsDisplay(hearts)}` : isReco ? " · ✨ Recommandé" : ""}
          </div>
          <div class="tooltip-scores">
            <span style="color:#FF4D6D">Mi ${Math.round(coords.micro)}</span>
            <span style="color:#F59E0B">Me ${Math.round(coords.meso)}</span>
            <span style="color:#38BDF8">Ma ${Math.round(coords.macro)}</span>
          </div>
        `;
        tooltip.hidden = false;
      });
      el.addEventListener("mouseleave", () => { tooltip.hidden = true; });
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        tooltip.hidden = true;
        openGameDetailModal(g.id);
      });
    };

    // Petits points discrets pour les jeux non notés (mode Tout le catalogue)
    if (ambientDots.length) {
      const dotItems = ambientDots.map((g) => {
        const c = getCoords(g, state.coordSource);
        return { id: g.id, micro: c.micro, meso: c.meso, macro: c.macro };
      });
      const dotLayout = VennMath.layoutPoints(dotItems, 16);
      const ambientLayer = svgEl("g", { class: "ambient-dots-layer" });

      for (const g of ambientDots) {
        const pt = dotLayout[g.id];
        if (!pt) continue;
        const c = getCoords(g, state.coordSource);
        const zMeta = window.VENN_ZONES[c.zone] || window.VENN_ZONES.all;
        const dimmed = state.selectedZoneFilter && c.zone !== state.selectedZoneFilter;

        const grp = svgEl("g", {
          class: `game-node${dimmed ? " dimmed" : ""}`,
          transform: `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)})`,
        });
        // Zone de clic invisible légèrement plus large
        grp.appendChild(svgEl("circle", { r: 9, fill: "transparent" }));
        grp.appendChild(
          svgEl("circle", {
            r: 3.6, fill: zMeta.color, "fill-opacity": "0.55",
            stroke: "#080c14", "stroke-width": "0.9", class: "dot-core",
          })
        );
        bindTooltipAndClick(grp, g, false);
        ambientLayer.appendChild(grp);
      }
      svg.appendChild(ambientLayer);
    }

    // Petits points de couleur épurés (sans icônes) pour tes jeux notés + recommandations
    const nodesLayer = svgEl("g", { class: "nodes-layer" });
    for (const g of primaryGames) {
      const pt = primaryLayout[g.id];
      if (!pt) continue;
      const hearts = Number(state.ratings[g.id] || 0);
      const isReco = !hearts && recoIds.has(g.id);
      const coords = getCoords(g, state.coordSource);
      const dimmed =
        hearts === 1 || (state.selectedZoneFilter && coords.zone !== state.selectedZoneFilter);

      const group = svgEl("g", {
        class: `game-node${dimmed ? " dimmed" : ""}`,
        transform: `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)})`,
      });

      const meta = HEART_META[hearts];
      const radius = isReco ? 5.8 : meta ? meta.radius : 5;
      const dotColor = isReco ? "#34D399" : meta ? meta.color : "#94a3b8";

      // Zone de clic confortable
      group.appendChild(svgEl("circle", { r: Math.max(12, radius + 5), fill: "transparent" }));

      if (hearts === 5) {
        group.appendChild(
          svgEl("circle", {
            r: radius + 4.5, fill: "rgba(255, 77, 109, 0.24)",
            stroke: "#FF4D6D", "stroke-width": "1", "stroke-opacity": "0.7",
          })
        );
      }

      group.appendChild(
        svgEl("circle", {
          r: radius,
          fill: isReco ? "rgba(8, 12, 20, 0.85)" : dotColor,
          stroke: isReco ? "#34D399" : "#080c14",
          "stroke-width": isReco ? "2.2" : "1.6",
          class: "dot-core",
        })
      );

      // Noms optionnels (désactivés par défaut pour garder le diagramme super propre)
      if (state.showDotLabels && !dimmed) {
        const shortName = g.name.length > 14 ? g.name.slice(0, 13) + "…" : g.name;
        const lbl = svgEl("text", {
          x: 0, y: (radius + 11.5).toFixed(1), class: "node-pill-text",
          style: "paint-order:stroke; stroke:#080c14; stroke-width:3px;",
        });
        lbl.textContent = shortName;
        group.appendChild(lbl);
      }

      bindTooltipAndClick(group, g, isReco);
      nodesLayer.appendChild(group);
    }
    svg.appendChild(nodesLayer);

    if (state.friendProfile) {
      const fp = VennMath.scoresToPoint(state.friendProfile.micro, state.friendProfile.meso, state.friendProfile.macro);
      const friendLayer = svgEl("g", { "pointer-events": "none" });
      if (profile.hasProfile) {
        friendLayer.appendChild(
          svgEl("line", {
            x1: profile.point.x, y1: profile.point.y, x2: fp.x, y2: fp.y,
            stroke: "#C084FC", "stroke-width": "1.8", "stroke-dasharray": "5 4",
          })
        );
      }
      friendLayer.appendChild(svgEl("circle", { cx: fp.x, cy: fp.y, r: 9, fill: "#C084FC", stroke: "#080C14", "stroke-width": "2" }));
      const fLbl = svgEl("text", { x: fp.x, y: fp.y - 14, class: "node-pill-text", fill: "#E9D5FF" });
      fLbl.textContent = state.friendProfile.pseudo;
      friendLayer.appendChild(fLbl);
      svg.appendChild(friendLayer);
    }

    if (profile.hasProfile && profile.point) {
      const bx = profile.point.x;
      const by = profile.point.y;
      const beacon = svgEl("g", { "pointer-events": "none" });

      beacon.appendChild(svgEl("circle", { cx: bx, cy: by, r: 14, fill: "none", stroke: "#FACC15", "stroke-width": "2", class: "beacon-pulse" }));
      beacon.appendChild(svgEl("circle", { cx: bx, cy: by, r: 8.5, fill: "#FACC15", stroke: "#080C14", "stroke-width": "2.2", filter: "url(#softGlow)" }));
      beacon.appendChild(svgEl("circle", { cx: bx, cy: by, r: 2.5, fill: "#080C14" }));

      const pillW = 68;
      beacon.appendChild(svgEl("rect", { x: bx - pillW / 2, y: by - 29, width: pillW, height: 16, rx: 8, fill: "#0f172a", stroke: "#FACC15", "stroke-width": "1.2" }));
      const lbl = svgEl("text", {
        x: bx, y: by - 18, "text-anchor": "middle", "font-size": "8.8", "font-weight": "700",
        fill: "#FEF08A", "font-family": "Space Grotesk, sans-serif",
      });
      lbl.textContent = "TA ZONE";
      beacon.appendChild(lbl);
      svg.appendChild(beacon);
    }
  }

  function renderProfileColumn(profile) {
    const zoneBadge = document.getElementById("profileZoneBadge");

    if (!profile.hasProfile) {
      zoneBadge.textContent = "Note ≥ 2 cœurs";
      zoneBadge.style.color = "";
      zoneBadge.style.borderColor = "";
      document.getElementById("profileEmoji").textContent = "🤔";
      document.getElementById("profileArchetype").textContent = "Aucun jeu aimé encore";
      document.getElementById("profileTagline").textContent = "Donne 2 à 5 cœurs à tes jeux appréciés.";
      document.getElementById("profileDesc").textContent =
        "Les jeux notés 1 cœur (j'aime pas / basique) sont écartés du calcul de ta zone préférée.";
      document.getElementById("barMicro").style.width = "0%";
      document.getElementById("barMeso").style.width = "0%";
      document.getElementById("barMacro").style.width = "0%";
      document.getElementById("pctMicro").textContent = "0%";
      document.getElementById("pctMeso").textContent = "0%";
      document.getElementById("pctMacro").textContent = "0%";
    } else {
      const z = window.VENN_ZONES[profile.zone];
      zoneBadge.textContent = `${z.badge} ${z.label}`;
      zoneBadge.style.color = z.color;
      zoneBadge.style.borderColor = `${z.color}88`;

      document.getElementById("profileEmoji").textContent = z.badge;
      document.getElementById("profileArchetype").textContent = z.archetype;
      document.getElementById("profileTagline").textContent = `« ${z.tagline} »`;
      document.getElementById("profileDesc").textContent = z.description;

      document.getElementById("barMicro").style.width = `${profile.micro}%`;
      document.getElementById("barMeso").style.width = `${profile.meso}%`;
      document.getElementById("barMacro").style.width = `${profile.macro}%`;
      document.getElementById("pctMicro").textContent = `${profile.micro}%`;
      document.getElementById("pctMeso").textContent = `${profile.meso}%`;
      document.getElementById("pctMacro").textContent = `${profile.macro}%`;
    }

    const friendStrip = document.getElementById("friendCompareStrip");
    if (state.friendProfile && profile.hasProfile) {
      const fz = window.VENN_ZONES[state.friendProfile.zone] || window.VENN_ZONES.all;
      const compat = VennMath.affinityScore(profile, state.friendProfile);
      document.getElementById("friendPseudo").textContent = state.friendProfile.pseudo;
      document.getElementById("friendZone").textContent = `${fz.badge} ${fz.archetype}`;
      document.getElementById("friendCompat").textContent = `${compat}% compatible`;
      friendStrip.hidden = false;
    } else {
      friendStrip.hidden = true;
    }

    const recoList = document.getElementById("recoList");
    if (!profile.hasProfile || !profile.recommendations.length) {
      recoList.innerHTML = `<div class="muted-xs">Note des jeux à 2–5 cœurs pour débloquer tes recommandations.</div>`;
    } else {
      recoList.innerHTML = profile.recommendations
        .map(({ game, coords, score }) => {
          const zm = window.VENN_ZONES[coords.zone];
          return `
            <div class="reco-item">
              <div class="reco-left" data-open-game="${game.id}">
                <span>${escapeHtml(game.icon)}</span>
                <div>
                  <div class="reco-name">${escapeHtml(game.name)}</div>
                  <div class="reco-sub">${zm.badge} ${escapeHtml(zm.archetype)}</div>
                </div>
              </div>
              <div class="reco-actions">
                <span class="affinity-badge">${score}%</span>
                ${heartsWidgetHtml(game.id, 0)}
              </div>
            </div>
          `;
        })
        .join("");
    }

    const ratedGames = state.games
      .filter((g) => Boolean(state.ratings[g.id]))
      .sort((a, b) => (state.ratings[b.id] || 0) - (state.ratings[a.id] || 0));

    document.getElementById("ratedSummaryCount").textContent = ratedGames.length;
    document.getElementById("ratedSummaryList").innerHTML = ratedGames
      .map((g) => {
        const hearts = state.ratings[g.id];
        const c = getCoords(g, state.coordSource);
        const zm = window.VENN_ZONES[c.zone];
        return `
          <div class="reco-item">
            <div class="reco-left" data-open-game="${g.id}">
              <span>${escapeHtml(g.icon)}</span>
              <div>
                <div class="reco-name">${escapeHtml(g.name)}</div>
                <div class="reco-sub">${zm.badge} ${escapeHtml(zm.shortLabel)}</div>
              </div>
            </div>
            ${heartsWidgetHtml(g.id, hearts)}
          </div>
        `;
      })
      .join("");
  }

  /* ==================== STUDIO TRI COMMUNAUTAIRE (100 % RÉEL) ==================== */

  function selectVoteGame(gameId) {
    const g = state.games.find((x) => x.id === gameId);
    if (!g) return;
    state.voteGameId = g.id;
    const c = g.community && g.community.voteCount > 0 ? g.community : g;
    state.voteMicro = Math.round(c.micro);
    state.voteMeso = Math.round(c.meso);
    state.voteMacro = Math.round(c.macro);

    const sel = document.getElementById("voteGameSelect");
    if (sel) sel.value = g.id;
    syncVoteControlsFromState();
    renderVoteStudio();
  }

  function syncVoteControlsFromState() {
    document.getElementById("voteMicro").value = state.voteMicro;
    document.getElementById("voteMeso").value = state.voteMeso;
    document.getElementById("voteMacro").value = state.voteMacro;
    document.getElementById("voteMicroVal").textContent = state.voteMicro;
    document.getElementById("voteMesoVal").textContent = state.voteMeso;
    document.getElementById("voteMacroVal").textContent = state.voteMacro;

    const zId = VennMath.computeZone(state.voteMicro, state.voteMeso, state.voteMacro);
    const z = window.VENN_ZONES[zId];
    const preview = document.getElementById("voteZonePreview");
    preview.textContent = `${z.badge} ${z.archetype} (${z.label})`;
    preview.style.color = z.color;
    preview.style.borderColor = `${z.color}88`;
  }

  function renderVoteStudio() {
    const sel = document.getElementById("voteGameSelect");
    const currentVal = state.voteGameId;
    sel.innerHTML = state.games
      .map(
        (g) =>
          `<option value="${g.id}">${escapeHtml(g.icon)} ${escapeHtml(g.name)} (${g.community?.voteCount || 0} vote${(g.community?.voteCount || 0) > 1 ? "s" : ""})</option>`
      )
      .join("");
    if (currentVal) sel.value = currentVal;

    document.getElementById("commTotalVotes").textContent = state.communityStats.totalVotes;
    document.getElementById("commTotalGames").textContent = state.communityStats.totalGames || state.games.length;
    document.getElementById("commAddedGames").textContent = state.communityStats.communityGames;

    const g = state.games.find((x) => x.id === state.voteGameId) || state.games[0];
    if (!g) return;

    const vCount = g.community?.voteCount || 0;
    const vidZ = window.VENN_ZONES[g.baseZone];
    const commZ = window.VENN_ZONES[g.community?.zone || g.baseZone];
    const commText =
      vCount > 0
        ? `Communauté : <strong style="color:${commZ.color}">${commZ.badge} ${commZ.shortLabel}</strong> (${vCount} vote${vCount > 1 ? "s" : ""} · Consensus ${g.community.consensus}%)`
        : `Communauté : <em>aucun vote encore — sois le premier !</em>`;

    document.getElementById("voteGameBanner").innerHTML = `
      <div class="qc-title-wrap">
        <div class="qc-icon">${escapeHtml(g.icon)}</div>
        <div>
          <div class="qc-name">${escapeHtml(g.name)} <span class="muted-xs">(${escapeHtml(g.genre)})</span></div>
          <div class="muted-xs">Vidéo : <strong>${vidZ.badge} ${vidZ.shortLabel}</strong> · ${commText}</div>
        </div>
      </div>
      ${vCount >= 2 ? `<span class="controversy-pill">🔥 Débat : ${Math.round(g.community.controversy)}%</span>` : ""}
    `;

    renderVoteVennSvg(g);
    renderCommunitySideLists();
  }

  function renderVoteVennSvg(game) {
    const svg = document.getElementById("voteVennSvg");
    svg.innerHTML = "";
    const chosenZone = VennMath.computeZone(state.voteMicro, state.voteMeso, state.voteMacro);

    renderVennBackdrop(svg, {
      activeZone: chosenZone,
      preferredZone: chosenZone,
      showZoneWatermarks: true,
    });

    if (state.showScatterCloud && game.community?.scatter?.length) {
      const cloud = svgEl("g", { "pointer-events": "none" });
      for (const s of game.community.scatter) {
        const pt = VennMath.scoresToPoint(s.micro, s.meso, s.macro);
        cloud.appendChild(
          svgEl("circle", {
            cx: pt.x.toFixed(1), cy: pt.y.toFixed(1), r: 5.2,
            fill: "rgba(52, 211, 153, 0.55)", stroke: "#080C14", "stroke-width": "1",
          })
        );
      }
      svg.appendChild(cloud);
    }

    const pVid = VennMath.scoresToPoint(game.micro, game.meso, game.macro);
    const refLayer = svgEl("g", { "pointer-events": "none" });
    refLayer.appendChild(
      svgEl("circle", {
        cx: pVid.x, cy: pVid.y, r: 9, fill: "rgba(15, 23, 42, 0.85)",
        stroke: "#94A3B8", "stroke-width": "2", "stroke-dasharray": "3 2",
      })
    );
    const vidLbl = svgEl("text", { x: pVid.x, y: pVid.y - 13, class: "node-pill-text", fill: "#CBD5E1" });
    vidLbl.textContent = "Vidéo";
    refLayer.appendChild(vidLbl);

    if (game.community && game.community.voteCount > 0) {
      const pComm = VennMath.scoresToPoint(game.community.micro, game.community.meso, game.community.macro);
      refLayer.appendChild(
        svgEl("circle", {
          cx: pComm.x, cy: pComm.y, r: 10, fill: "rgba(16, 185, 129, 0.28)",
          stroke: "#34D399", "stroke-width": "2.4",
        })
      );
      const commLbl = svgEl("text", { x: pComm.x, y: pComm.y + 21, class: "node-pill-text", fill: "#6EE7B7" });
      commLbl.textContent = "Commu";
      refLayer.appendChild(commLbl);
    }
    svg.appendChild(refLayer);

    const pUser = VennMath.scoresToPoint(state.voteMicro, state.voteMeso, state.voteMacro);
    const pin = svgEl("g", {
      id: "draggableVotePin",
      transform: `translate(${pUser.x.toFixed(1)}, ${pUser.y.toFixed(1)})`,
      style: "cursor: grab;",
    });
    pin.appendChild(svgEl("circle", { r: 18, fill: "rgba(250, 204, 21, 0.2)", stroke: "#FACC15", "stroke-width": "1.8", "stroke-dasharray": "4 3" }));
    pin.appendChild(svgEl("circle", { r: 9.5, fill: "#FFFFFF", stroke: "#FACC15", "stroke-width": "3", filter: "url(#softGlow)" }));
    pin.appendChild(svgEl("circle", { r: 2.8, fill: "#080C14" }));
    svg.appendChild(pin);
  }

  function updateVoteFromPointerEvent(e) {
    const svg = document.getElementById("voteVennSvg");
    const rect = svg.getBoundingClientRect();
    const rawX = ((e.clientX - rect.left) / rect.width) * VennMath.WIDTH;
    const rawY = ((e.clientY - rect.top) / rect.height) * VennMath.HEIGHT;
    const clamped = VennMath.clampToVennUnion(rawX, rawY);
    const scores = VennMath.pointToScores(clamped.x, clamped.y);
    state.voteMicro = scores.micro;
    state.voteMeso = scores.meso;
    state.voteMacro = scores.macro;
    syncVoteControlsFromState();

    const g = state.games.find((x) => x.id === state.voteGameId);
    if (g) renderVoteVennSvg(g);
  }

  function renderCommunitySideLists() {
    const debated = state.games
      .filter((g) => (g.community?.voteCount || 0) >= 2)
      .sort((a, b) => (b.community?.controversy || 0) - (a.community?.controversy || 0))
      .slice(0, 5);

    const debatedEl = document.getElementById("debatedGamesList");
    debatedEl.innerHTML = debated.length
      ? debated
          .map((g) => {
            const z = window.VENN_ZONES[g.community.zone];
            return `
              <div class="debate-item" data-vote-game="${g.id}">
                <div class="reco-left">
                  <span>${escapeHtml(g.icon)}</span>
                  <div>
                    <div class="reco-name">${escapeHtml(g.name)}</div>
                    <div class="reco-sub">${z.badge} ${z.shortLabel} · ${g.community.voteCount} votes</div>
                  </div>
                </div>
                <span class="controversy-pill">🔥 ${Math.round(g.community.controversy)}%</span>
              </div>
            `;
          })
          .join("")
      : `<div class="muted-xs">Les débats apparaîtront dès qu'un jeu aura reçu au moins 2 votes communautaires.</div>`;

    const shifted = state.games
      .filter((g) => !g.isCommunityAdded && (g.community?.voteCount || 0) >= 1 && g.community.shiftDistance > 0)
      .sort((a, b) => b.community.shiftDistance - a.community.shiftDistance)
      .slice(0, 5);

    const shiftedEl = document.getElementById("shiftedGamesList");
    shiftedEl.innerHTML = shifted.length
      ? shifted
          .map((g) => {
            const vz = window.VENN_ZONES[g.baseZone];
            const cz = window.VENN_ZONES[g.community.zone];
            const changedZone = g.baseZone !== g.community.zone;
            return `
              <div class="debate-item" data-vote-game="${g.id}">
                <div class="reco-left">
                  <span>${escapeHtml(g.icon)}</span>
                  <div>
                    <div class="reco-name">${escapeHtml(g.name)}</div>
                    <div class="reco-sub">${vz.badge} ${vz.shortLabel} → ${cz.badge} ${cz.shortLabel} ${changedZone ? "⚡" : ""}</div>
                  </div>
                </div>
                <span class="shift-pill">Δ ${g.community.shiftDistance}</span>
              </div>
            `;
          })
          .join("")
      : `<div class="muted-xs">Aucun jeu de la vidéo n'a encore été déplacé par la communauté.</div>`;

    const feedEl = document.getElementById("communityActivityFeed");
    const items = state.activity.slice(0, 8);
    feedEl.innerHTML = items.length
      ? items
          .map((a) => {
            const z = window.VENN_ZONES[a.zone] || window.VENN_ZONES.all;
            return `
              <div class="activity-item">
                <div class="activity-top">
                  <span><strong>${escapeHtml(a.voter)}</strong> sur ${escapeHtml(a.gameIcon)} <strong>${escapeHtml(a.gameName)}</strong></span>
                  <span style="color:${z.color}; font-weight:700; font-size:0.74rem">${z.badge} ${z.shortLabel}</span>
                </div>
                <div class="muted-xs">Micro ${a.micro} · Meso ${a.meso} · Macro ${a.macro}</div>
                ${a.comment ? `<div class="activity-comment">« ${escapeHtml(a.comment)} »</div>` : ""}
              </div>
            `;
          })
          .join("")
      : `<div class="muted-xs">Aucun vote encore enregistré. Glisse un pion à gauche pour lancer le tri communautaire !</div>`;
  }

  async function submitCommunityVote(e) {
    e.preventDefault();
    const gameId = state.voteGameId;
    if (!gameId) return;

    const voter = (document.getElementById("votePseudo").value || "").trim() || "Anonyme";
    const comment = (document.getElementById("voteComment").value || "").trim();
    if (voter !== "Anonyme") savePseudo(voter);

    const payload = {
      gameId,
      voter,
      micro: state.voteMicro,
      meso: state.voteMeso,
      macro: state.voteMacro,
      comment,
    };

    const btn = document.getElementById("btnSubmitVote");
    btn.disabled = true;

    try {
      if (state.serverOnline) {
        const res = await fetch("/api/votes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Erreur serveur");
        if (data.game) {
          const idx = state.games.findIndex((x) => x.id === gameId);
          if (idx >= 0) state.games[idx] = data.game;
        }
        await refreshCommunityActivity();
      } else {
        const votes = loadJson(LS_LOCAL_VOTES_KEY, []);
        votes.unshift({ ...payload, createdAt: new Date().toISOString() });
        localStorage.setItem(LS_LOCAL_VOTES_KEY, JSON.stringify(votes));
        state.games = buildOfflineGames();
        state.communityStats.totalVotes++;
      }

      document.getElementById("voteComment").value = "";
      document.getElementById("voteFeedback").textContent = "✅ Vote enregistré ! Le consensus communautaire a été mis à jour.";
      showToast("🗳️ Vote communautaire enregistré !");
      renderVoteStudio();
    } catch (err) {
      showToast(`Erreur : ${err.message}`);
    } finally {
      btn.disabled = false;
    }
  }

  /* ==================== AUTOCOMPLÉTION EXTERNE (STEAM + BGDB + WIKIPÉDIA) ==================== */

  function setCoverPreview(url, sourceLabel = "") {
    const strip = document.getElementById("newGameCoverPreview");
    const img = document.getElementById("newGameCoverImg");
    const srcEl = document.getElementById("newGameCoverSource");
    if (url && (url.startsWith("https://") || url.startsWith("http://"))) {
      img.src = url;
      srcEl.textContent = sourceLabel || "Image liée";
      strip.hidden = false;
    } else {
      img.src = "";
      strip.hidden = true;
    }
  }

  async function runExternalGameSearch(query) {
    const dd = document.getElementById("extSearchResults");
    const spinner = document.getElementById("extSearchSpinner");
    const q = (query || "").trim();
    if (q.length < 2) {
      dd.hidden = true;
      dd.innerHTML = "";
      spinner.hidden = true;
      return;
    }

    if (!state.serverOnline) {
      dd.hidden = false;
      dd.innerHTML = `<div class="muted-xs" style="padding:6px">La recherche automatique nécessite le serveur local (<code>python server.py</code>). Tu peux remplir les champs manuellement ci-dessous.</div>`;
      return;
    }

    spinner.hidden = false;
    try {
      const res = await fetch(
        `/api/search-games?q=${encodeURIComponent(q)}&kind=${encodeURIComponent(state.extSearchKind)}`
      );
      const data = await res.json();
      const results = data.results || [];
      state.extLastResults = results;

      if (!results.length) {
        dd.innerHTML = `<div class="muted-xs" style="padding:6px">Aucun résultat trouvé pour « ${escapeHtml(q)} ». Tu peux saisir le jeu manuellement ci-dessous.</div>`;
        dd.hidden = false;
        return;
      }

      dd.innerHTML = results
        .map((it, idx) => {
          const thumb = it.imageUrl
            ? `<img class="ac-thumb" src="${escapeHtml(it.imageUrl)}" alt="" onerror="this.style.display='none'" />`
            : `<div class="ac-thumb">${escapeHtml(it.icon || "🎮")}</div>`;
          const kindLbl = it.kind === "board" ? "🎲 Jeu de société" : "🎮 Jeu vidéo";
          return `
            <button type="button" class="ac-item" data-pick-ext="${idx}">
              ${thumb}
              <div>
                <div class="ac-title">${escapeHtml(it.name)}</div>
                <div class="ac-meta">${kindLbl} · ${escapeHtml(it.genre)} · Source : ${escapeHtml(it.source)}</div>
              </div>
            </button>
          `;
        })
        .join("");
      dd.hidden = false;
    } catch {
      dd.innerHTML = `<div class="muted-xs" style="padding:6px">Impossible de joindre les bases externes (hors-ligne).</div>`;
      dd.hidden = false;
    } finally {
      spinner.hidden = true;
    }
  }

  /* ==================== CATALOGUE ==================== */

  function renderCatalog() {
    const pillsBar = document.getElementById("catalogZonePills");
    const allPills = [
      { id: "all", label: "Toutes les zones" },
      ...window.VENN_ZONE_ORDER.map((zId) => ({
        id: zId,
        label: `${window.VENN_ZONES[zId].badge} ${window.VENN_ZONES[zId].archetype}`,
      })),
    ];
    pillsBar.innerHTML = allPills
      .map(
        (p) =>
          `<button class="chip-filter ${state.catalogZone === p.id ? "active" : ""}" data-cat-zone="${p.id}">${p.label}</button>`
      )
      .join("");

    const profile = computeUserProfile();
    const q = state.catalogSearch.trim().toLowerCase();

    let list = state.games.filter((g) => {
      const c = getCoords(g, state.coordSource);
      if (state.catalogZone !== "all" && c.zone !== state.catalogZone) return false;
      if (state.catalogOrigin === "video" && !g.isVideoExample) return false;
      if (state.catalogOrigin === "community" && !g.isCommunityAdded) return false;
      if (state.catalogOrigin === "liked" && (state.ratings[g.id] || 0) < 4) return false;
      if (q && !g.name.toLowerCase().includes(q) && !g.genre.toLowerCase().includes(q)) return false;
      return true;
    });

    list.sort((a, b) => {
      const ca = getCoords(a, state.coordSource);
      const cb = getCoords(b, state.coordSource);
      switch (state.catalogSort) {
        case "affinity":
          if (!profile.hasProfile) return Number(b.isVideoExample) - Number(a.isVideoExample);
          return VennMath.affinityScore(profile, cb) - VennMath.affinityScore(profile, ca);
        case "controversy":
          return (b.community?.controversy || 0) - (a.community?.controversy || 0);
        case "votes":
          return (b.community?.voteCount || 0) - (a.community?.voteCount || 0);
        case "micro":
          return cb.micro - ca.micro;
        case "meso":
          return cb.meso - ca.meso;
        case "macro":
          return cb.macro - ca.macro;
        default:
          return a.name.localeCompare(b.name, "fr");
      }
    });

    const grid = document.getElementById("catalogGrid");
    if (!list.length) {
      grid.innerHTML = `<div class="panel" style="grid-column:1/-1; text-align:center">Aucun jeu ne correspond à ces filtres.</div>`;
      return;
    }

    grid.innerHTML = list
      .map((g) => {
        const c = getCoords(g, state.coordSource);
        const hearts = state.ratings[g.id] || 0;
        const aff = profile.hasProfile ? VennMath.affinityScore(profile, c) : null;
        const coverInner = g.imageUrl
          ? `<img class="${isLogoUrl(g.imageUrl) ? "img-logo-fit" : ""}" src="${escapeHtml(g.imageUrl)}" alt="${escapeHtml(g.name)}" onerror="this.style.display='none'; this.nextElementSibling.style.display='block';" /><span class="gc-cover-icon" style="display:none">${escapeHtml(g.icon)}</span>`
          : `<span class="gc-cover-icon">${escapeHtml(g.icon)}</span>`;
        return `
          <article class="game-card">
            <div class="gc-cover" data-open-game="${g.id}">
              ${coverInner}
              ${aff !== null ? `<span class="affinity-badge gc-cover-aff">${aff}%</span>` : ""}
            </div>
            <div class="gc-body">
              <div>
                <div class="gc-name" data-open-game="${g.id}">${escapeHtml(g.name)}</div>
                <div class="gc-genre">${escapeHtml(g.genre)} ${g.isCommunityAdded ? "· 🌍 Commu" : "· 🎬 Vidéo"}</div>
              </div>

              <div>${zoneBadgeHtml(c.zone)}</div>

              <div class="gc-mini-bars">
                <div>
                  <div style="color:#FF4D6D; font-weight:700">Micro ${Math.round(c.micro)}</div>
                  <div class="bar-track"><div class="bar-fill fill-micro" style="width:${c.micro}%"></div></div>
                </div>
                <div>
                  <div style="color:#F59E0B; font-weight:700">Meso ${Math.round(c.meso)}</div>
                  <div class="bar-track"><div class="bar-fill fill-meso" style="width:${c.meso}%"></div></div>
                </div>
                <div>
                  <div style="color:#38BDF8; font-weight:700">Macro ${Math.round(c.macro)}</div>
                  <div class="bar-track"><div class="bar-fill fill-macro" style="width:${c.macro}%"></div></div>
                </div>
              </div>

              <div class="muted-xs">${escapeHtml(g.summary || g.cheat || "")}</div>

              <div class="gc-footer">
                ${heartsWidgetHtml(g.id, hearts)}
                <button class="btn btn-ghost btn-sm" data-goto-vote="${g.id}">
                  🗳️ (${g.community?.voteCount || 0})
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  /* ==================== LA THÉORIE ==================== */

  function renderTheory() {
    const pGrid = document.getElementById("theoryPillarsGrid");
    pGrid.innerHTML = ["micro", "meso", "macro"]
      .map((k) => {
        const p = window.VENN_PILLARS[k];
        return `
          <div class="pillar-card" style="border-top-color:${p.color}">
            <h3 style="color:${p.color}">${p.name} — ${p.subtitle}</h3>
            <p class="muted" style="font-size:0.86rem; margin:6px 0 0">${p.description}</p>
            <div class="pillar-cheat-box">
              <div style="font-weight:700; color:${p.color}; margin-bottom:3px">Test de la triche : ${p.cheatTitle}</div>
              <div class="muted-xs">${p.cheatQuestion}</div>
            </div>
            <div class="keyword-row">
              ${p.keywords.map((kw) => `<span class="kw-tag">${kw}</span>`).join("")}
            </div>
          </div>
        `;
      })
      .join("");

    const aGrid = document.getElementById("theoryArchetypesGrid");
    aGrid.innerHTML = window.VENN_ZONE_ORDER.map((zId) => {
      const z = window.VENN_ZONES[zId];
      const examples = state.games
        .filter((g) => g.baseZone === zId)
        .slice(0, 4)
        .map((g) => `${g.icon} ${g.name}`)
        .join(" · ");
      return `
        <div class="archetype-card" data-explore-zone="${zId}" style="border-left:3px solid ${z.color}">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px">
            <strong style="font-family:var(--font-display); font-size:1rem">${z.badge} ${z.archetype}</strong>
            <span class="muted-xs" style="color:${z.color}">${z.shortLabel}</span>
          </div>
          <div style="font-size:0.82rem; color:#cbd5e1; margin-bottom:6px">${z.tagline}</div>
          <div class="muted-xs" style="margin-bottom:8px">${z.description}</div>
          <div class="muted-xs" style="color:#94a3b8"><strong>Exemples vidéo :</strong> ${escapeHtml(examples || "À enrichir par la communauté !")}</div>
        </div>
      `;
    }).join("");
  }

  /* ==================== MODALES (DÉTAIL + MON COMPTE) ==================== */

  function openModal(id) {
    document.getElementById(id).hidden = false;
  }

  function closeModal(id) {
    document.getElementById(id).hidden = true;
  }

  function openAccountModal() {
    const profile = computeUserProfile();
    state.resetArmed = false;
    const resetBtn = document.getElementById("btnAccountReset");
    resetBtn.textContent = "↺ Réinitialiser mes notes";

    document.getElementById("accountPseudoInput").value = state.pseudo;
    document.getElementById("accRatedCount").textContent = profile.ratedCount;
    document.getElementById("accBangersCount").textContent = profile.bangersCount;
    document.getElementById("accZoneText").textContent = profile.hasProfile
      ? `${window.VENN_ZONES[profile.zone].badge}`
      : "—";

    openModal("accountModal");
  }

  function openGameDetailModal(gameId) {
    const g = state.games.find((x) => x.id === gameId);
    if (!g) return;
    const hearts = state.ratings[g.id] || 0;
    const vCount = g.community?.voteCount || 0;

    const commentsHtml = (g.community?.comments || []).length
      ? g.community.comments
          .map(
            (c) => `
          <div class="activity-item">
            <div class="activity-top">
              <strong>${escapeHtml(c.voter)}</strong>
              <span class="muted-xs">Mi ${c.micro} · Me ${c.meso} · Ma ${c.macro}</span>
            </div>
            <div class="activity-comment">« ${escapeHtml(c.comment)} »</div>
          </div>`
          )
          .join("")
      : `<div class="muted-xs">Aucun commentaire communautaire pour le moment.</div>`;

    document.getElementById("gameDetailBody").innerHTML = `
      ${g.imageUrl ? `<img class="detail-cover-banner" src="${escapeHtml(g.imageUrl)}" alt="${escapeHtml(g.name)}" onerror="this.style.display='none'" />` : ""}
      <div class="qc-title-wrap" style="margin-bottom:14px">
        <div class="qc-icon" style="width:50px; height:50px; font-size:1.7rem">${escapeHtml(g.icon)}</div>
        <div>
          <h2 id="detailTitle" style="margin:0; font-family:var(--font-display)">${escapeHtml(g.name)}</h2>
          <div class="muted-xs">${escapeHtml(g.genre)} · Ajouté par ${escapeHtml(g.addedBy || "Vidéo")}</div>
        </div>
      </div>

      <p style="margin:0 0 12px; color:#cbd5e1">${escapeHtml(g.summary || "")}</p>
      <div class="hsc-cheat" style="margin-bottom:16px; font-size:0.84rem">
        <strong>🕵️ Test de la triche :</strong> ${escapeHtml(g.cheat || "Non renseigné")}
      </div>

      <div class="form-row-2" style="margin-bottom:16px">
        <div class="slider-group">
          <div class="muted-xs" style="margin-bottom:6px">🎬 Référence Vidéo</div>
          <div style="margin-bottom:8px">${zoneBadgeHtml(g.baseZone)}</div>
          <div class="tooltip-scores">
            <span style="color:#FF4D6D">Micro ${g.micro}</span>
            <span style="color:#F59E0B">Meso ${g.meso}</span>
            <span style="color:#38BDF8">Macro ${g.macro}</span>
          </div>
        </div>
        <div class="slider-group">
          <div class="muted-xs" style="margin-bottom:6px">🌍 Consensus Communauté (${vCount} vote${vCount > 1 ? "s" : ""})</div>
          ${
            vCount > 0
              ? `<div style="margin-bottom:8px">${zoneBadgeHtml(g.community.zone)}</div>
                 <div class="tooltip-scores">
                   <span style="color:#FF4D6D">Micro ${Math.round(g.community.micro)}</span>
                   <span style="color:#F59E0B">Meso ${Math.round(g.community.meso)}</span>
                   <span style="color:#38BDF8">Macro ${Math.round(g.community.macro)}</span>
                 </div>`
              : `<div class="muted-xs" style="margin-top:10px">Pas encore de vote communautaire.</div>`
          }
        </div>
      </div>

      <div style="margin-bottom:16px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; background:rgba(255,255,255,0.03); padding:11px 14px; border-radius:12px; border:1px solid var(--border)">
        <div>
          <div class="field-label" style="margin:0">Ta note personnelle (5 cœurs)</div>
          <div class="muted-xs">${hearts ? `${hearts}/5 — ${HEART_META[hearts].label}` : "Non noté"}</div>
        </div>
        ${heartsWidgetHtml(g.id, hearts, "data-modal-heart")}
      </div>

      <div style="margin-bottom:14px">
        <div class="field-label">Avis & arguments de la communauté</div>
        <div class="activity-feed">${commentsHtml}</div>
      </div>

      <div class="modal-actions">
        <button class="btn btn-secondary" data-goto-vote="${g.id}">🗳️ Voter la position de ce jeu</button>
        <button class="btn btn-ghost" data-close-modal="gameDetailModal">Fermer</button>
      </div>
    `;

    openModal("gameDetailModal");
  }

  /* ==================== EXPORT PNG ==================== */

  function exportVennPng() {
    const svg = document.getElementById("mainVennSvg");
    const clone = svg.cloneNode(true);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");

    const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
    style.textContent = `
      .venn-pillar-title { font: 700 17px sans-serif; letter-spacing: 0.06em; }
      .venn-pillar-sub { font: 400 11px sans-serif; fill: rgba(203,213,225,0.75); }
      .venn-zone-watermark { font: 600 10.5px sans-serif; fill: rgba(226,232,240,0.36); text-anchor: middle; }
      .node-pill-bg { fill: rgba(8,12,22,0.88); }
      .node-pill-text { font: 600 9.8px sans-serif; fill: #f1f5f9; text-anchor: middle; }
      .dimmed { opacity: 0.2; }
    `;
    clone.prepend(style);

    const svgData = new XMLSerializer().serializeToString(clone);
    const svgBlob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();

    img.onload = () => {
      const profile = computeUserProfile();
      const canvas = document.createElement("canvas");
      const scale = 2;
      canvas.width = 740 * scale;
      canvas.height = 730 * scale;
      const ctx = canvas.getContext("2d");
      ctx.scale(scale, scale);

      ctx.fillStyle = "#080c14";
      ctx.fillRect(0, 0, 740, 730);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 20px sans-serif";
      ctx.fillText("VennGamer — Mon Diagramme Micro · Meso · Macro", 26, 36);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "13px sans-serif";
      if (profile.hasProfile) {
        const z = window.VENN_ZONES[profile.zone];
        ctx.fillText(
          `Archétype : ${z.badge} ${z.archetype}  |  Micro ${profile.micro}% · Meso ${profile.meso}% · Macro ${profile.macro}%`,
          26,
          58
        );
      } else {
        ctx.fillText("Cartographie personnalisée des jeux", 26, 58);
      }

      ctx.drawImage(img, 0, 78, 740, 640);
      URL.revokeObjectURL(url);

      const a = document.createElement("a");
      a.download = "mon-diagramme-venngamer.png";
      a.href = canvas.toDataURL("image/png");
      a.click();
      showToast("📸 Image PNG téléchargée !");
    };
    img.src = url;
  }

  /* ==================== NAVIGATION & ÉVÉNEMENTS ==================== */

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll(".nav-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
    document.querySelectorAll(".tab-view").forEach((s) => s.classList.toggle("active", s.id === `tab-${tabId}`));
    window.scrollTo({ top: 0, behavior: "smooth" });

    if (tabId === "sort") renderSorter();
    else if (tabId === "results") renderResultsTab();
    else if (tabId === "community") renderVoteStudio();
    else if (tabId === "catalog") renderCatalog();
    else if (tabId === "theory") renderTheory();
  }

  function renderAll() {
    renderSorter();
    renderResultsTab();
    renderVoteStudio();
    renderCatalog();
    renderTheory();
  }

  function updateNewGamePreview() {
    const mi = Number(document.getElementById("newGameMicro").value);
    const me = Number(document.getElementById("newGameMeso").value);
    const ma = Number(document.getElementById("newGameMacro").value);
    document.getElementById("newGameMicroVal").textContent = mi;
    document.getElementById("newGameMesoVal").textContent = me;
    document.getElementById("newGameMacroVal").textContent = ma;
    const z = window.VENN_ZONES[VennMath.computeZone(mi, me, ma)];
    const el = document.getElementById("newGameZonePreview");
    el.textContent = `${z.badge} ${z.archetype} (${z.label})`;
    el.style.color = z.color;
    el.style.borderColor = `${z.color}88`;
  }

  function bindEvents() {
    syncPseudoInputs();

    // Navigation
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });
    document.getElementById("brandHome").addEventListener("click", () => switchTab("sort"));
    document.getElementById("btnGoToResults").addEventListener("click", () => switchTab("results"));
    document.getElementById("btnBackToSort").addEventListener("click", () => switchTab("sort"));
    document.getElementById("btnEditMoreGames").addEventListener("click", () => switchTab("sort"));
    document.getElementById("btnStartSortingFromEmpty").addEventListener("click", () => switchTab("sort"));

    // Compte (pseudo + reset caché)
    document.getElementById("openAccountBtn").addEventListener("click", openAccountModal);
    document.getElementById("btnSaveAccountPseudo").addEventListener("click", () => {
      const val = document.getElementById("accountPseudoInput").value.trim();
      savePseudo(val);
      showToast(val ? `👤 Pseudo « ${val} » enregistré !` : "👤 Pseudo effacé.");
    });
    document.getElementById("btnAccountReset").addEventListener("click", () => {
      const btn = document.getElementById("btnAccountReset");
      if (!state.resetArmed) {
        state.resetArmed = true;
        btn.textContent = "⚠️ Cliquer encore pour confirmer";
        return;
      }
      state.ratings = {};
      state.history = [];
      state.quickSkipped.clear();
      state.resetArmed = false;
      saveRatings();
      closeModal("accountModal");
      renderAll();
      showToast("↺ Toutes tes notes personnelles ont été réinitialisées.");
    });

    // Bascule Jeu par jeu / Tous les jeux
    document.querySelectorAll("[data-sortermode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.sorterMode = btn.dataset.sortermode;
        document.querySelectorAll("[data-sortermode]").forEach((b) => b.classList.toggle("active", b === btn));
        document.getElementById("sorterCardsView").hidden = state.sorterMode !== "cards";
        document.getElementById("sorterListView").hidden = state.sorterMode !== "list";
      });
    });

    document.getElementById("sorterSearchInput").addEventListener("input", renderSorter);

    // Dock 5 cœurs
    const captionEl = document.getElementById("heartHoverCaption");
    const defaultCaption = "Note ce jeu de 1 à 5 cœurs (ou passe-le)";
    document.querySelectorAll(".heart-choice").forEach((btn) => {
      const n = Number(btn.dataset.heart);
      btn.addEventListener("mouseenter", () => {
        captionEl.textContent = `${heartsDisplay(n)} — ${HEART_META[n].label}`;
      });
      btn.addEventListener("mouseleave", () => {
        captionEl.textContent = defaultCaption;
      });
      btn.addEventListener("click", () => {
        const id = document.getElementById("quickSortCard").dataset.gameId;
        if (!id) return;
        setHeartRating(id, n, true);
      });
    });

    document.getElementById("qsSkip").addEventListener("click", skipCurrentQuickGame);
    document.getElementById("qsUndo").addEventListener("click", undoLastSortAction);

    // Raccourcis clavier (1–5 cœurs, Espace = passer, Backspace = retour)
    window.addEventListener("keydown", (e) => {
      if (state.activeTab !== "sort" || state.sorterMode !== "cards") return;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      if (
        !document.getElementById("addGameModal").hidden ||
        !document.getElementById("gameDetailModal").hidden ||
        !document.getElementById("accountModal").hidden
      ) {
        return;
      }
      const id = document.getElementById("quickSortCard").dataset.gameId;
      if (["1", "2", "3", "4", "5"].includes(e.key) && id) {
        setHeartRating(id, Number(e.key), true);
      } else if (e.key === " ") {
        e.preventDefault();
        skipCurrentQuickGame();
      } else if (e.key === "Backspace") {
        e.preventDefault();
        undoLastSortAction();
      }
    });

    // Contrôles Diagramme Résultats
    document.querySelectorAll("[data-source]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.coordSource = btn.dataset.source;
        document.querySelectorAll("[data-source]").forEach((b) => b.classList.toggle("active", b === btn));
        renderResultsTab();
        renderSorter();
      });
    });

    document.querySelectorAll("[data-vfilter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.vennFilter = btn.dataset.vfilter;
        document.querySelectorAll("[data-vfilter]").forEach((b) => b.classList.toggle("active", b === btn));
        renderResultsTab();
      });
    });

    document.getElementById("toggleShiftVectors").addEventListener("change", (e) => {
      state.showShiftVectors = e.target.checked;
      renderResultsTab();
    });

    document.getElementById("toggleDotLabels").addEventListener("change", (e) => {
      state.showDotLabels = e.target.checked;
      renderResultsTab();
    });

    document.getElementById("clearZoneFilterBtn").addEventListener("click", () => {
      state.selectedZoneFilter = null;
      renderResultsTab();
    });

    document.getElementById("btnExportPng").addEventListener("click", exportVennPng);

    // Délégation globale
    document.body.addEventListener("click", (e) => {
      const pickExt = e.target.closest("[data-pick-ext]");
      if (pickExt) {
        const item = state.extLastResults[Number(pickExt.dataset.pickExt)];
        if (item) {
          document.getElementById("newGameName").value = item.name;
          document.getElementById("newGameGenre").value = item.genre || "";
          document.getElementById("newGameIcon").value = item.icon || "🎮";
          document.getElementById("newGameImageUrl").value = item.imageUrl || "";
          setCoverPreview(item.imageUrl, `${item.name} (${item.source})`);
          document.getElementById("extSearchResults").hidden = true;
          document.getElementById("extGameSearchInput").value = item.name;
        }
        return;
      }

      const heartBtn = e.target.closest("[data-heart-rate]");
      if (heartBtn) {
        setHeartRating(heartBtn.dataset.heartRate, Number(heartBtn.dataset.hearts), false);
        return;
      }

      const modalHeart = e.target.closest("[data-modal-heart]");
      if (modalHeart) {
        const gid = modalHeart.dataset.modalHeart;
        setHeartRating(gid, Number(modalHeart.dataset.hearts), false);
        openGameDetailModal(gid);
        return;
      }

      const gotoRes = e.target.closest("[data-goto-results]");
      if (gotoRes) { switchTab("results"); return; }

      const openBtn = e.target.closest("[data-open-game]");
      if (openBtn) { openGameDetailModal(openBtn.dataset.openGame); return; }

      const gotoVote = e.target.closest("[data-goto-vote]");
      if (gotoVote) {
        closeModal("gameDetailModal");
        selectVoteGame(gotoVote.dataset.gotoVote);
        switchTab("community");
        return;
      }

      const voteGameItem = e.target.closest("[data-vote-game]");
      if (voteGameItem) { selectVoteGame(voteGameItem.dataset.voteGame); return; }

      const catZone = e.target.closest("[data-cat-zone]");
      if (catZone) { state.catalogZone = catZone.dataset.catZone; renderCatalog(); return; }

      const exploreZone = e.target.closest("[data-explore-zone]");
      if (exploreZone) {
        state.selectedZoneFilter = exploreZone.dataset.exploreZone;
        state.vennFilter = "all";
        document.querySelectorAll("[data-vfilter]").forEach((b) => b.classList.toggle("active", b.dataset.vfilter === "all"));
        switchTab("results");
        return;
      }

      const closeBtn = e.target.closest("[data-close-modal]");
      if (closeBtn) { closeModal(closeBtn.dataset.closeModal); return; }
    });

    document.querySelectorAll(".modal-backdrop").forEach((bd) => {
      bd.addEventListener("click", (e) => {
        if (e.target === bd) bd.hidden = true;
      });
    });

    /* --- Studio de vote communautaire --- */
    document.getElementById("voteGameSelect").addEventListener("change", (e) => {
      selectVoteGame(e.target.value);
      document.getElementById("voteFeedback").textContent = "";
    });

    document.getElementById("btnNextVoteGame").addEventListener("click", () => {
      if (state.games.length < 2) return;
      const others = state.games.filter((g) => g.id !== state.voteGameId);
      const next = others[Math.floor(Math.random() * others.length)];
      selectVoteGame(next.id);
      document.getElementById("voteFeedback").textContent = "";
    });

    document.getElementById("toggleScatterCloud").addEventListener("change", (e) => {
      state.showScatterCloud = e.target.checked;
      const g = state.games.find((x) => x.id === state.voteGameId);
      if (g) renderVoteVennSvg(g);
    });

    for (const [id, key] of [["voteMicro", "voteMicro"], ["voteMeso", "voteMeso"], ["voteMacro", "voteMacro"]]) {
      document.getElementById(id).addEventListener("input", (e) => {
        state[key] = Number(e.target.value);
        syncVoteControlsFromState();
        const g = state.games.find((x) => x.id === state.voteGameId);
        if (g) renderVoteVennSvg(g);
      });
    }

    const voteSvg = document.getElementById("voteVennSvg");
    voteSvg.addEventListener("pointerdown", (e) => {
      state.isDraggingVotePin = true;
      voteSvg.setPointerCapture(e.pointerId);
      updateVoteFromPointerEvent(e);
    });
    voteSvg.addEventListener("pointermove", (e) => {
      if (!state.isDraggingVotePin) return;
      updateVoteFromPointerEvent(e);
    });
    const endDrag = () => { state.isDraggingVotePin = false; };
    voteSvg.addEventListener("pointerup", endDrag);
    voteSvg.addEventListener("pointercancel", endDrag);

    document.getElementById("communityVoteForm").addEventListener("submit", submitCommunityVote);

    /* --- Catalogue --- */
    document.getElementById("catalogSearch").addEventListener("input", (e) => {
      state.catalogSearch = e.target.value;
      renderCatalog();
    });
    document.getElementById("catalogOriginFilter").addEventListener("change", (e) => {
      state.catalogOrigin = e.target.value;
      renderCatalog();
    });
    document.getElementById("catalogSort").addEventListener("change", (e) => {
      state.catalogSort = e.target.value;
      renderCatalog();
    });

    /* --- Modale Ajouter un jeu + Autocomplétion --- */
    const openAdd = () => {
      document.getElementById("extGameSearchInput").value = "";
      document.getElementById("extSearchResults").hidden = true;
      setCoverPreview(document.getElementById("newGameImageUrl").value);
      updateNewGamePreview();
      openModal("addGameModal");
    };
    document.getElementById("openAddGameBtn").addEventListener("click", openAdd);
    document.getElementById("catalogAddGameBtn").addEventListener("click", openAdd);

    document.querySelectorAll("[data-searchkind]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.extSearchKind = btn.dataset.searchkind;
        document.querySelectorAll("[data-searchkind]").forEach((b) => b.classList.toggle("active", b === btn));
        const val = document.getElementById("extGameSearchInput").value;
        if (val.trim().length >= 2) runExternalGameSearch(val);
      });
    });

    document.getElementById("extGameSearchInput").addEventListener("input", (e) => {
      clearTimeout(state.extSearchTimer);
      const val = e.target.value;
      state.extSearchTimer = setTimeout(() => runExternalGameSearch(val), 280);
    });

    document.getElementById("newGameImageUrl").addEventListener("input", (e) => {
      setCoverPreview(e.target.value.trim(), "URL personnalisée");
    });

    document.getElementById("btnClearCover").addEventListener("click", () => {
      document.getElementById("newGameImageUrl").value = "";
      setCoverPreview("");
    });

    ["newGameMicro", "newGameMeso", "newGameMacro"].forEach((id) => {
      document.getElementById(id).addEventListener("input", updateNewGamePreview);
    });

    document.getElementById("addGameForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = {
        name: document.getElementById("newGameName").value.trim(),
        icon: document.getElementById("newGameIcon").value.trim() || "🎮",
        genre: document.getElementById("newGameGenre").value.trim() || "Jeu vidéo",
        imageUrl: document.getElementById("newGameImageUrl").value.trim(),
        addedBy: document.getElementById("newGameAuthor").value.trim() || "Communauté",
        micro: Number(document.getElementById("newGameMicro").value),
        meso: Number(document.getElementById("newGameMeso").value),
        macro: Number(document.getElementById("newGameMacro").value),
        cheat: document.getElementById("newGameCheat").value.trim(),
        summary: document.getElementById("newGameSummary").value.trim(),
      };
      if (payload.addedBy !== "Communauté") savePseudo(payload.addedBy);

      try {
        let createdGame = null;
        if (state.serverOnline) {
          const res = await fetch("/api/games", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Erreur serveur");
          createdGame = data.game;
          state.games.push(createdGame);
          await refreshCommunityActivity();
        } else {
          const localGames = loadJson(LS_LOCAL_GAMES_KEY, []);
          createdGame = {
            ...payload,
            id: "local-" + Date.now(),
            isVideoExample: false,
            isCommunityAdded: true,
            color: "#38BDF8",
          };
          localGames.push(createdGame);
          localStorage.setItem(LS_LOCAL_GAMES_KEY, JSON.stringify(localGames));
          state.games = buildOfflineGames();
        }

        e.target.reset();
        document.getElementById("newGameIcon").value = "🎮";
        setCoverPreview("");
        closeModal("addGameModal");
        showToast(`🎉 « ${payload.name} » ajouté à la base communautaire !`);
        renderAll();
        if (createdGame) selectVoteGame(createdGame.id);
      } catch (err) {
        showToast(`Erreur : ${err.message}`);
      }
    });

    /* --- Partager / Comparer Profil --- */
    document.getElementById("btnCompareShare").addEventListener("click", () => {
      document.getElementById("shareCodeResult").hidden = true;
      document.getElementById("friendCodeFeedback").textContent = "";
      openModal("shareModal");
    });

    document.getElementById("btnGenerateShareCode").addEventListener("click", async () => {
      const profile = computeUserProfile();
      if (!profile.hasProfile) {
        showToast("Note au moins 1 jeu (≥ 2 cœurs) avant de partager ton profil !");
        return;
      }
      const pseudo = document.getElementById("sharePseudoInput").value.trim() || "Joueur";
      savePseudo(pseudo);

      if (state.serverOnline) {
        try {
          const res = await fetch("/api/profile/share", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              pseudo,
              ratings: state.ratings,
              micro: profile.micro,
              meso: profile.meso,
              macro: profile.macro,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Erreur");
          document.getElementById("generatedCodeText").textContent = data.code;
          document.getElementById("shareCodeResult").hidden = false;
          showToast(`🔗 Code de profil ${data.code} créé !`);
        } catch (err) {
          showToast(`Erreur : ${err.message}`);
        }
      } else {
        const localCode = btoa(
          JSON.stringify({ p: pseudo, mi: profile.micro, me: profile.meso, ma: profile.macro })
        );
        document.getElementById("generatedCodeText").textContent = localCode.slice(0, 12) + "…";
        document.getElementById("generatedCodeText").dataset.fullCode = localCode;
        document.getElementById("shareCodeResult").hidden = false;
      }
    });

    document.getElementById("btnCopyShareCode").addEventListener("click", () => {
      const el = document.getElementById("generatedCodeText");
      const val = el.dataset.fullCode || el.textContent;
      navigator.clipboard?.writeText(val);
      showToast("📋 Code copié !");
    });

    document.getElementById("btnLoadFriendCode").addEventListener("click", async () => {
      const code = document.getElementById("loadFriendCodeInput").value.trim();
      const fb = document.getElementById("friendCodeFeedback");
      if (!code) return;

      if (state.serverOnline && code.length <= 10) {
        try {
          const res = await fetch(`/api/profile/${encodeURIComponent(code.toUpperCase())}`);
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Code introuvable");
          state.friendProfile = data;
          closeModal("shareModal");
          renderResultsTab();
          showToast(`👥 Profil de ${data.pseudo} superposé sur ton diagramme !`);
          return;
        } catch (err) {
          fb.textContent = `❌ ${err.message}`;
          return;
        }
      }
      fb.textContent = "❌ Code invalide ou serveur communautaire non connecté.";
    });

    document.getElementById("clearFriendBtn").addEventListener("click", () => {
      state.friendProfile = null;
      renderResultsTab();
    });
  }

  /* ==================== DÉMARRAGE ==================== */
  bindEvents();
  fetchInitialData();
})();
