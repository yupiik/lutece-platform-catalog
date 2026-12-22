# Lutece Platform Catalog

Catalogue web statique (Vue 3, zéro dépendance externe) publié automatiquement chaque jour sur **GitHub Pages** (`https://yupiik.github.io/lutece-platform-catalog/`) permettant de visualiser et filtrer :
- la répartition des plugins, modules et libraries dans les packs/starters de [`lutece-platform/lutece-platform`](https://github.com/lutece-platform/lutece-platform) (`forms-starter`, `appointment-starter`, `editorial-starter`, `lutece-starter`) et le `lutece-bom`,
- les plugins en attente d'intégration (commentés dans les POMs),
- l'ensemble des dépôts publics de `lutece-platform` et `lutece-secteur-public` hors starters.

---

## Guide d'utilisation

L'interface propose un **sélecteur de mode** en haut à droite (mémorisé dans le navigateur) :

### 👤 Vue Métier *(par défaut — chefs de projet & testeurs)*
Conçue sans jargon technique (masque les librairies internes, les versions `SNAPSHOT` et les métadonnées GitHub) :
- **4 cartes Packs Lutece** cliquables :
  - 📝 **Pack Formulaires** (`forms-starter`) : démarches en ligne, formulaires dynamiques, workflows, PDF.
  - 📅 **Pack Rendez-vous** (`appointment-starter`) : prise de RDV, créneaux, guichets, alertes, ANTS.
  - 📰 **Pack Éditorial** (`editorial-starter`) : contenus, pages HTML, blogs, newsletters, médiathèque.
  - 🧩 **Plateforme complète** (`lutece-starter`) : réunit les 3 packs + authentification, recherche, SEO, stats, captcha.
- **4 onglets** : *Inclus dans les packs*, *En attente d'intégration*, *Hors packs (autres plugins)* et *Vue d'ensemble*.
- **Recherche & filtres** : recherche par mot-clé (nom ou description), filtres par pack, case *« Inclure les briques techniques »*, export **CSV** (Excel / LibreOffice).

### 🛠 Vue Technique *(développeurs)*
- **KPIs cliquables** : couverture des starters, artefacts gérés uniquement dans `lutece-bom`, artefacts commentés, orphelins, total dépôts.
- **Matrice complète** : version exacte (`SNAPSHOT`, `beta`, release), colonne `BOM`, colonnes par starter avec distinction **Déclaré directement** (`●`), **Hérité via sous-starter** (`○`) et **Commenté** (`⏸`).
- **Filtres avancés** : organisation, type, starter/statut, domaine métier, type de version, exports **CSV** et **JSON**.

### Fiche détaillée & thème
- **Clic sur n'importe quelle ligne** (dans les deux modes) : ouvre la fiche détaillée (description complète, présence dans les 4 packs, raison éventuelle de mise en attente, version, lien GitHub).
- **Thème Clair / Sombre** : mode clair Yupiik × Paris par défaut, basculable en sombre en un clic.

---

## Publication automatique (GitHub Pages)

Le workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) exécute `python3 scripts/generate.py` et publie le dossier `dist/` sur GitHub Pages :
- **1× par jour** à `06:00 UTC` (`schedule`),
- à chaque **`push` sur `main`**,
- à la demande depuis l'onglet **Actions** (`workflow_dispatch`).

### Activer GitHub Pages sur le dépôt (une seule fois)
Dans **Settings → Pages → Build and deployment**, sélectionner **Source : GitHub Actions**.

---

## Tester en local

Prérequis : Python 3.10+ (uniquement la bibliothèque standard, aucune installation requise).

```bash
# Générer dist/ (optionnel : export GITHUB_TOKEN=ghp_... si quota anonyme atteint)
python3 scripts/generate.py

# Servir localement
python3 -m http.server -d dist 8085
```

Puis ouvrir `http://localhost:8085`.

---

## Licence

Ce projet est distribué sous licence **Apache License, Version 2.0** — voir [LICENSE](LICENSE).
