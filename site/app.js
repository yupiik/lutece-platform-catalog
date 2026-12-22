/*
 * Copyright (c) 2026 - present - Yupiik SAS - https://www.yupiik.com
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *  http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
const { createApp, ref, computed, watch, onMounted, onUnmounted } = Vue;

const COMP_KINDS = new Set(["plugin", "module", "library", "core"]);
const FUNC_KINDS = new Set(["plugin", "module"]);

createApp({
  setup() {
    const rootMeta = ref(null);
    const snapshots = ref([]);
    const repos = ref([]);
    const activeSnapshotId = ref("");
    const legacyItems = ref([]);
    const loading = ref(true);
    const errorMsg = ref("");
    const selectedItem = ref(null);

    const activeSnap = computed(() =>
      snapshots.value.find(s => s.id === activeSnapshotId.value) || snapshots.value[0] || null
    );

    const meta = computed(() => {
      if (!rootMeta.value) return null;
      const s = activeSnap.value;
      return {
        generatedAt: rootMeta.value.generatedAt,
        lutecePlatformRepo: rootMeta.value.lutecePlatformRepo,
        lutecePlatformCommit: s ? s.commit : (rootMeta.value.lutecePlatformCommit || ""),
        lutecePlatformCommitDate: s ? s.commitDate : (rootMeta.value.lutecePlatformCommitDate || ""),
        parentVersion: s ? s.parentVersion : (rootMeta.value.parentVersion || ""),
        coreVersion: s ? s.coreVersion : (rootMeta.value.coreVersion || ""),
        orgRepoCounts: rootMeta.value.orgRepoCounts || {},
      };
    });

    const items = computed(() => {
      if (!snapshots.value.length) return legacyItems.value;
      const snap = activeSnap.value;
      if (!snap) return [];

      const repoMap = new Map();
      repos.value.forEach(r => repoMap.set(r.fullName, r));

      const matched = new Set();
      const out = [];

      for (const e of snap.entries) {
        const r = e.fullName ? repoMap.get(e.fullName) : null;
        if (r) matched.add(r.fullName);
        out.push({
          artifactId: e.artifactId,
          repoName: r ? r.name : e.artifactId,
          fullName: r ? r.fullName : (e.fullName || ""),
          org: r ? r.org : "unknown",
          url: r ? r.url : "",
          description: r ? r.description : "",
          kind: e.kind,
          domain: r ? r.domain : "other",
          version: e.version,
          status: e.status,
          bom: e.bom,
          forms: e.forms,
          appointment: e.appointment,
          editorial: e.editorial,
          lutece: e.lutece,
          starterCount: e.starterCount,
          pushedAt: r ? r.pushedAt : "",
          stars: r ? r.stars : 0,
          defaultBranch: r ? r.defaultBranch : "",
          note: e.note || "",
        });
      }

      for (const r of repos.value) {
        if (matched.has(r.fullName)) continue;
        out.push({
          artifactId: r.inferredArtifactId || r.name,
          repoName: r.name,
          fullName: r.fullName,
          org: r.org,
          url: r.url,
          description: r.description,
          kind: r.kind,
          domain: r.domain,
          version: "",
          status: "orphan",
          bom: "no",
          forms: "no",
          appointment: "no",
          editorial: "no",
          lutece: "no",
          starterCount: 0,
          pushedAt: r.pushedAt,
          stars: r.stars,
          defaultBranch: r.defaultBranch,
          note: "",
        });
      }

      out.sort((a, b) => a.artifactId.localeCompare(b.artifactId, "fr"));
      return out;
    });

    function selectSnapshot(id) {
      activeSnapshotId.value = id;
      page.value = 1;
      try { localStorage.setItem("lutece-platform-catalog-snap", id); } catch (_) {}
    }

    // Mode: 'simple' (Vue Métier par défaut) | 'tech' (Vue Technique)
    const savedMode = localStorage.getItem("lutece-platform-catalog-mode") || "simple";
    const mode = ref(savedMode);

    // Theme: 'dark' par défaut (exact Yupiik Signal yupiik.io), basculable en clair
    const savedTheme = localStorage.getItem("lutece-platform-catalog-theme") || "dark";
    const theme = ref(savedTheme);
    document.documentElement.setAttribute("data-theme", savedTheme);

    // Simple mode state
    const simpleTab = ref("included");
    const simplePack = ref("all");
    const simpleIncludeLibs = ref(false);

    // Tech mode state
    const tab = ref("matrix");
    const search = ref("");
    const filterOrg = ref("all");
    const filterKind = ref("components");
    const filterStarter = ref("all");
    const filterDomain = ref("all");
    const filterVersion = ref("all");
    const sortCol = ref("artifactId");
    const sortDir = ref("asc");
    const page = ref(1);
    const pageSize = 100;

    function setMode(next) {
      mode.value = next;
      page.value = 1;
      localStorage.setItem("lutece-platform-catalog-mode", next);
    }

    function toggleTheme() {
      theme.value = theme.value === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", theme.value);
      localStorage.setItem("lutece-platform-catalog-theme", theme.value);
    }

    function onKeyDown(e) {
      if (e.key === "Escape" && selectedItem.value) {
        selectedItem.value = null;
      }
    }

    async function fetchData() {
      try {
        const res = await fetch("./data.json", { cache: "no-cache" });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        if (Array.isArray(data.snapshots)) {
          rootMeta.value = data;
          snapshots.value = data.snapshots;
          repos.value = data.repos || [];
          const savedSnap = localStorage.getItem("lutece-platform-catalog-snap");
          const valid = data.snapshots.some(s => s.id === savedSnap);
          activeSnapshotId.value = valid ? savedSnap : (data.defaultSnapshot || data.snapshots[0]?.id || "");
        } else {
          rootMeta.value = data.meta;
          legacyItems.value = data.items || [];
        }
        loading.value = false;
      } catch (e) {
        loading.value = false;
        errorMsg.value = `Impossible de charger data.json : ${e.message}`;
      }
    }

    onMounted(() => {
      fetchData();
      window.addEventListener("keydown", onKeyDown);
    });
    onUnmounted(() => {
      window.removeEventListener("keydown", onKeyDown);
    });

    watch([search, filterOrg, filterKind, filterStarter, filterDomain, filterVersion, tab, simpleTab, simplePack, simpleIncludeLibs], () => {
      page.value = 1;
    });

    const syncLabel = computed(() => {
      if (!meta.value || !meta.value.generatedAt) return "";
      const raw = meta.value.generatedAt; // "YYYY-MM-DD HH:MM UTC"
      const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})\s+UTC$/);
      if (!m) return raw;
      const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
      return d.toLocaleString("fr-FR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    });

    // ---------------- Helpers ----------------
    function friendlyName(aid) {
      if (!aid) return "";
      if (aid === "lutece-core") return "Lutece Core";
      const clean = aid.replace(/^(plugin|module|library)-/, "");
      return clean
        .split("-")
        .map(w => (w.length ? w[0].toUpperCase() + w.slice(1) : ""))
        .join(" ");
    }

    function kindLabel(k) {
      return {
        plugin: "Plugin",
        module: "Module",
        library: "Librairie",
        core: "Cœur",
        site: "Site",
        theme: "Thème",
        tool: "Outil",
        other: "Autre",
      }[k] || k;
    }

    function simpleStatusLabel(s) {
      if (s === "starter") return "Inclus dans les packs";
      if (s === "bom-only") return "Optionnel (hors pack)";
      if (s === "commented") return "En attente";
      return "Hors pack";
    }

    function packPresenceLabel(val) {
      if (val === "direct") return "Inclus";
      if (val === "inherited") return "Inclus (via sous-pack)";
      if (val === "commented") return "En attente";
      return "Non inclus";
    }

    function openDetail(item) {
      selectedItem.value = item;
    }

    // ---------------- Simple Mode (Vue Métier) ----------------
    const simpleBaseItems = computed(() => {
      const allowed = simpleIncludeLibs.value ? COMP_KINDS : FUNC_KINDS;
      return items.value.filter(i => allowed.has(i.kind));
    });

    const packCards = computed(() => {
      const base = simpleBaseItems.value;
      return [
        {
          id: "forms",
          icon: "📝",
          color: "forms",
          title: "Pack Formulaires",
          shortDesc: "Démarches en ligne, formulaires dynamiques & workflows",
          desc: "Création de démarches en ligne, formulaires dynamiques, workflows de traitement et PDF.",
          count: base.filter(i => i.forms === "direct").length,
        },
        {
          id: "appointment",
          icon: "📅",
          color: "appt",
          title: "Pack Rendez-vous",
          shortDesc: "Créneaux, guichets, alertes & intégration ANTS",
          desc: "Prise de rendez-vous, gestion des créneaux, guichets, alertes et intégration ANTS.",
          count: base.filter(i => i.appointment === "direct").length,
        },
        {
          id: "editorial",
          icon: "📰",
          color: "edit",
          title: "Pack Éditorial",
          shortDesc: "Pages HTML, blogs, newsletters & documents",
          desc: "Sites de contenu, pages HTML, blogs, newsletters, commentaires et gestion documentaire.",
          count: base.filter(i => i.editorial === "direct").length,
        },
        {
          id: "all",
          icon: "🧩",
          color: "lut",
          title: "Plateforme complète",
          shortDesc: "Les 3 packs + auth, recherche, SEO, stats & captcha",
          desc: "Réunit les 3 packs + authentification, recherche Solr/Elastic, SEO, statistiques et captcha.",
          count: base.filter(i => i.status === "starter").length,
        },
      ];
    });

    function selectPackFromHero(packId) {
      mode.value = "simple";
      simpleTab.value = "included";
      simplePack.value = packId;
      const el = document.getElementById("catalog");
      if (el) el.scrollIntoView({ behavior: "smooth" });
    }

    const simpleCounts = computed(() => {
      const base = simpleBaseItems.value;
      return {
        included: base.filter(i => i.status === "starter").length,
        waiting: base.filter(i => i.status === "commented").length,
        outside: base.filter(i => i.status === "orphan" || i.status === "bom-only").length,
      };
    });

    function selectPack(packId) {
      simpleTab.value = "included";
      simplePack.value = (simplePack.value === packId && packId !== "all") ? "all" : packId;
    }

    function resetSimpleFilters() {
      search.value = "";
      simplePack.value = "all";
      simpleIncludeLibs.value = false;
    }

    const simpleFilteredItems = computed(() => {
      let list = simpleBaseItems.value;
      if (simpleTab.value === "included") {
        list = list.filter(i => i.status === "starter");
        if (simplePack.value === "forms") list = list.filter(i => i.forms === "direct");
        else if (simplePack.value === "appointment") list = list.filter(i => i.appointment === "direct");
        else if (simplePack.value === "editorial") list = list.filter(i => i.editorial === "direct");
        else if (simplePack.value === "lutece-only") list = list.filter(i => i.lutece === "direct");
      } else if (simpleTab.value === "waiting") {
        list = list.filter(i => i.status === "commented");
      } else if (simpleTab.value === "outside") {
        list = list.filter(i => i.status === "orphan" || i.status === "bom-only");
      }

      if (search.value.trim()) {
        const q = search.value.trim().toLowerCase();
        list = list.filter(i =>
          i.artifactId.toLowerCase().includes(q) ||
          friendlyName(i.artifactId).toLowerCase().includes(q) ||
          i.repoName.toLowerCase().includes(q) ||
          (i.description || "").toLowerCase().includes(q)
        );
      }

      const col = sortCol.value;
      const dir = sortDir.value === "asc" ? 1 : -1;
      return [...list].sort((a, b) => {
        const va = col === "artifactId" ? friendlyName(a.artifactId) : (a[col] ?? "");
        const vb = col === "artifactId" ? friendlyName(b.artifactId) : (b[col] ?? "");
        return String(va).localeCompare(String(vb), "fr") * dir;
      });
    });

    const simpleTotalPages = computed(() => Math.max(1, Math.ceil(simpleFilteredItems.value.length / pageSize)));
    const pageStart = computed(() => (page.value - 1) * pageSize);
    const simplePagedItems = computed(() => simpleFilteredItems.value.slice(pageStart.value, pageStart.value + pageSize));

    const simpleStatCharts = computed(() => {
      const base = simpleBaseItems.value;
      const inSt = base.filter(i => i.status === "starter");
      const waiting = base.filter(i => i.status === "commented");
      const outside = base.filter(i => i.status === "orphan" || i.status === "bom-only");

      const packRows = [
        { label: "🧩 Plateforme complète", val: inSt.length, color: "#08bd68" },
        { label: "📝 Pack Formulaires", val: base.filter(i => i.forms === "direct").length, color: "#01c1fc" },
        { label: "📰 Pack Éditorial", val: base.filter(i => i.editorial === "direct").length, color: "#1845aa" },
        { label: "📅 Pack Rendez-vous", val: base.filter(i => i.appointment === "direct").length, color: "#e22c3f" },
        { label: "⏳ En attente", val: waiting.length, color: "#ffc300" },
      ];

      const repartitionRows = [
        { label: "✅ Inclus dans les packs", val: inSt.length, color: "#08bd68" },
        { label: "⏳ En attente", val: waiting.length, color: "#ffc300" },
        { label: "🔍 Hors packs", val: outside.length, color: "#6c7c96" },
      ];

      return [
        { title: "📦 Nombre de plugins & modules par pack", rows: packRows, max: Math.max(1, ...packRows.map(r => r.val)) },
        { title: "🎯 Répartition globale du catalogue", rows: repartitionRows, max: Math.max(1, ...repartitionRows.map(r => r.val)) },
      ];
    });

    // ---------------- Tech Mode (Vue Technique) ----------------
    const orgList = computed(() => {
      const set = new Set(items.value.map(i => i.org).filter(Boolean));
      return [...set].sort();
    });

    const orgSummary = computed(() => {
      if (!meta.value || !meta.value.orgRepoCounts) return "";
      return Object.entries(meta.value.orgRepoCounts)
        .map(([k, v]) => `${k === "lutece-secteur-public" ? "lsp" : k === "lutece-platform" ? "lp" : k}: ${v}`)
        .join(" · ");
    });

    const domainOptions = computed(() => {
      const counts = {};
      items.value.forEach(i => { counts[i.domain] = (counts[i.domain] || 0) + 1; });
      return Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => ({ name, count }));
    });

    const stats = computed(() => {
      const all = items.value;
      const comps = all.filter(i => COMP_KINDS.has(i.kind));
      const inStarter = all.filter(i => i.status === "starter").length;
      const bomOnly = all.filter(i => i.status === "bom-only").length;
      const commented = all.filter(i => i.status === "commented").length;
      const orphanComps = comps.filter(i => i.status === "orphan").length;
      return {
        compTotal: comps.length,
        inStarter,
        bomOnly,
        commented,
        orphanComps,
        forms: all.filter(i => i.forms === "direct").length,
        appt: all.filter(i => i.appointment === "direct").length,
        edit: all.filter(i => i.editorial === "direct").length,
        lutDirect: all.filter(i => i.lutece === "direct").length,
        coveragePct: comps.length ? ((inStarter / comps.length) * 100).toFixed(1) : "0.0",
      };
    });

    const columns = computed(() => {
      if (tab.value === "matrix") {
        return [
          { key: "artifactId", label: "Artefact / Dépôt" },
          { key: "kind", label: "Type" },
          { key: "org", label: "Org" },
          { key: "version", label: "Version" },
          { key: "bom", label: "BOM", center: true },
          { key: "forms", label: "Forms", center: true },
          { key: "appointment", label: "Appt", center: true },
          { key: "editorial", label: "Editorial", center: true },
          { key: "lutece", label: "Lutece", center: true },
          { key: "starterCount", label: "Nb", center: true },
          { key: "pushedAt", label: "Dernier push" },
        ];
      }
      return [
        { key: "artifactId", label: "Artefact / Dépôt" },
        { key: "kind", label: "Type" },
        { key: "org", label: "Org" },
        { key: "domain", label: "Domaine" },
        { key: "status", label: "Statut" },
        { key: "description", label: "Description" },
        { key: "pushedAt", label: "Dernier push" },
        { key: "stars", label: "★", center: true },
      ];
    });

    const filteredItems = computed(() => {
      let list = items.value;
      if (tab.value === "matrix") list = list.filter(i => i.status !== "orphan");
      else if (tab.value === "orphans") list = list.filter(i => i.status !== "starter");

      if (filterOrg.value !== "all") list = list.filter(i => i.org === filterOrg.value);

      if (filterKind.value === "components") list = list.filter(i => COMP_KINDS.has(i.kind));
      else if (filterKind.value === "non-components") list = list.filter(i => !COMP_KINDS.has(i.kind));
      else if (filterKind.value !== "all") list = list.filter(i => i.kind === filterKind.value);

      if (filterStarter.value === "forms") list = list.filter(i => i.forms === "direct");
      else if (filterStarter.value === "appointment") list = list.filter(i => i.appointment === "direct");
      else if (filterStarter.value === "editorial") list = list.filter(i => i.editorial === "direct");
      else if (filterStarter.value === "lutece-direct") list = list.filter(i => i.lutece === "direct");
      else if (filterStarter.value === "shared") list = list.filter(i => i.starterCount >= 2);
      else if (filterStarter.value === "bom-only") list = list.filter(i => i.status === "bom-only");
      else if (filterStarter.value === "commented") list = list.filter(i => i.status === "commented");
      else if (filterStarter.value === "orphan") list = list.filter(i => i.status === "orphan");

      if (filterDomain.value !== "all") list = list.filter(i => i.domain === filterDomain.value);

      if (filterVersion.value === "snapshot") list = list.filter(i => i.version.includes("SNAPSHOT"));
      else if (filterVersion.value === "beta") list = list.filter(i => i.version.includes("beta"));
      else if (filterVersion.value === "release") {
        list = list.filter(i => i.version && !i.version.includes("SNAPSHOT") && !i.version.includes("beta") && !i.version.startsWith("("));
      }

      if (search.value.trim()) {
        const q = search.value.trim().toLowerCase();
        list = list.filter(i =>
          i.artifactId.toLowerCase().includes(q) ||
          i.repoName.toLowerCase().includes(q) ||
          (i.description || "").toLowerCase().includes(q) ||
          (i.version || "").toLowerCase().includes(q) ||
          (i.domain || "").toLowerCase().includes(q)
        );
      }

      const col = sortCol.value;
      const dir = sortDir.value === "asc" ? 1 : -1;
      return [...list].sort((a, b) => {
        const va = a[col] ?? "";
        const vb = b[col] ?? "";
        if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
        return String(va).localeCompare(String(vb), "fr") * dir;
      });
    });

    const totalPages = computed(() => Math.max(1, Math.ceil(filteredItems.value.length / pageSize)));
    const pagedItems = computed(() => filteredItems.value.slice(pageStart.value, pageStart.value + pageSize));

    const statCharts = computed(() => {
      const all = items.value;
      const comps = all.filter(i => COMP_KINDS.has(i.kind));
      const inSt = all.filter(i => i.status === "starter");
      const orphanComps = comps.filter(i => i.status === "orphan");
      const bomItems = all.filter(i => i.bom === "active");

      const starterRows = [
        { label: "lutece-starter (total)", val: stats.value.inStarter, color: "#08bd68" },
        { label: "forms-starter", val: stats.value.forms, color: "#01c1fc" },
        { label: "editorial-starter", val: stats.value.edit, color: "#1845aa" },
        { label: "lutece-starter (direct)", val: stats.value.lutDirect, color: "#059652" },
        { label: "appointment-starter", val: stats.value.appt, color: "#e22c3f" },
        { label: "BOM seul (hors starters)", val: stats.value.bomOnly, color: "#ffc300" },
        { label: "Commentés (POM)", val: stats.value.commented, color: "#d62839" },
      ];

      const kindRows = ["plugin", "module", "library", "core"].map(k => {
        const inK = inSt.filter(i => i.kind === k).length;
        const totK = comps.filter(i => i.kind === k).length;
        const pct = Math.round((inK / Math.max(1, totK)) * 100);
        const color = k === "plugin" ? "#1845aa" : k === "module" ? "#3069de" : k === "library" ? "#08bd68" : "#ffc300";
        return { label: `${k} (${inK}/${totK})`, val: pct, display: `${pct}%`, color };
      });

      const orgRows = orgList.value.map(org => {
        const inO = inSt.filter(i => i.org === org).length;
        const totO = comps.filter(i => i.org === org).length;
        return {
          label: `${org} (${inO}/${totO})`,
          val: inO,
          color: org === "lutece-platform" ? "#01c1fc" : "#e22c3f",
        };
      });

      const snapCnt = bomItems.filter(i => i.version.includes("SNAPSHOT")).length;
      const betaCnt = bomItems.filter(i => i.version.includes("beta")).length;
      const relCnt = bomItems.length - snapCnt - betaCnt;
      const verRows = [
        { label: "beta", val: betaCnt, color: "#3069de" },
        { label: "SNAPSHOT", val: snapCnt, color: "#ffc300" },
        { label: "Release / hérité", val: relCnt, color: "#08bd68" },
      ];

      const shared3 = inSt.filter(i => i.forms === "direct" && i.appointment === "direct" && i.editorial === "direct").length;
      const shared2 = inSt.filter(i => [i.forms, i.appointment, i.editorial].filter(x => x === "direct").length === 2).length;
      const only1 = inSt.filter(i => [i.forms, i.appointment, i.editorial, i.lutece].filter(x => x === "direct").length === 1).length;
      const overlapRows = [
        { label: "Présents dans 1 starter", val: only1, color: "#01c1fc" },
        { label: "Communs à 2 sous-starters", val: shared2, color: "#1845aa" },
        { label: "Communs aux 3 sous-starters", val: shared3, color: "#08bd68" },
      ];

      const domMap = {};
      orphanComps.forEach(i => { domMap[i.domain] = (domMap[i.domain] || 0) + 1; });
      const topOrphanDoms = Object.entries(domMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([label, val]) => ({ label, val, color: "#3069de" }));

      return [
        { title: "📦 Taille des Starters & BOM", rows: starterRows, max: Math.max(1, ...starterRows.map(r => r.val)) },
        { title: "🎯 Taux de couverture par type", rows: kindRows, max: 100 },
        { title: "🏛 Composants dans les Starters par Organisation", rows: orgRows, max: Math.max(1, ...orgRows.map(r => r.val)) },
        { title: `🏷 Statut des versions dans lutece-bom (${bomItems.length})`, rows: verRows, max: Math.max(1, ...verRows.map(r => r.val)) },
        { title: "🔀 Recouvrement entre Starters", rows: overlapRows, max: Math.max(1, ...overlapRows.map(r => r.val)) },
        { title: "🔍 Top 12 domaines hors starters (composants)", rows: topOrphanDoms, max: Math.max(1, ...topOrphanDoms.map(r => r.val)) },
      ];
    });

    function setTab(next) { tab.value = next; }

    function quickFilter(nextTab, nextStarter, nextKind) {
      tab.value = nextTab;
      filterStarter.value = nextStarter;
      if (nextKind) filterKind.value = nextKind;
    }

    function resetFilters() {
      search.value = "";
      filterOrg.value = "all";
      filterKind.value = tab.value === "all" ? "all" : "components";
      filterStarter.value = "all";
      filterDomain.value = "all";
      filterVersion.value = "all";
    }

    function toggleSort(col) {
      if (sortCol.value === col) {
        sortDir.value = sortDir.value === "asc" ? "desc" : "asc";
      } else {
        sortCol.value = col;
        sortDir.value = (col === "pushedAt" || col === "stars" || col === "starterCount") ? "desc" : "asc";
      }
    }

    function versionClass(v) {
      if (v.includes("SNAPSHOT")) return "b-snap";
      if (v.includes("beta")) return "b-beta";
      return "b-rel";
    }

    function statusLabel(s) {
      if (s === "starter") return "Dans starter";
      if (s === "bom-only") return "BOM seul";
      if (s === "commented") return "Commenté";
      return "Hors plateforme";
    }

    function dotClass(val, directCls) {
      if (val === "direct" || val === "active") return ["dot", directCls];
      if (val === "inherited") return ["dot", "dot-inherited"];
      if (val === "commented") return ["dot", "dot-commented"];
      return ["dot", "dot-no"];
    }

    function dotChar(val) {
      if (val === "direct" || val === "active") return "●";
      if (val === "inherited") return "○";
      if (val === "commented") return "⏸";
      return "·";
    }

    function dotTitle(starterName, val) {
      if (val === "direct" || val === "active") return `Déclaré dans ${starterName}`;
      if (val === "inherited") return "Hérité dans lutece-starter via un sous-starter";
      if (val === "commented") return `Commenté dans ${starterName}`;
      return `Absent de ${starterName}`;
    }

    function barWidth(val, max) {
      return `${((val / Math.max(1, max)) * 100).toFixed(1)}%`;
    }

    function downloadFile(filename, content, mime) {
      const blob = new Blob([content], { type: mime });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
    }

    function exportCsv() {
      const rows = mode.value === "simple" ? simpleFilteredItems.value : filteredItems.value;
      const headers = ["artifactId","repoName","org","kind","domain","status","version","bom","forms","appointment","editorial","lutece","starterCount","pushedAt","stars","url","description"];
      const csv = [
        headers.join(","),
        ...rows.map(r => headers.map(h => `"${String(r[h] ?? "").replace(/"/g, '""')}"`).join(","))
      ].join("\n");
      downloadFile(`lutece-platform-catalog-${mode.value === "simple" ? simpleTab.value : tab.value}.csv`, csv, "text/csv;charset=utf-8");
    }

    function exportJson() {
      downloadFile(`lutece-platform-catalog-${tab.value}.json`, JSON.stringify(filteredItems.value, null, 2), "application/json");
    }

    return {
      rootMeta, meta, syncLabel, snapshots, activeSnapshotId, activeSnap, selectSnapshot,
      items, loading, errorMsg, selectedItem, openDetail,
      mode, setMode, theme, toggleTheme,
      simpleTab, simplePack, simpleIncludeLibs, packCards, simpleCounts, selectPack, selectPackFromHero, resetSimpleFilters,
      simpleFilteredItems, simpleTotalPages, simplePagedItems, simpleStatCharts,
      friendlyName, kindLabel, simpleStatusLabel, packPresenceLabel,
      tab, setTab, quickFilter, search, filterOrg, filterKind, filterStarter, filterDomain, filterVersion,
      sortCol, sortDir, toggleSort, page, pageSize, totalPages, pageStart, pagedItems,
      orgList, orgSummary, domainOptions, stats, columns, filteredItems, statCharts,
      resetFilters, versionClass, statusLabel, dotClass, dotChar, dotTitle, barWidth,
      exportCsv, exportJson
    };
  }
}).mount("#app");
