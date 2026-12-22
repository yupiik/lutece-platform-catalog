#
# Copyright (c) 2026 - present - Yupiik SAS - https://www.yupiik.com
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance
# with the License.  You may obtain a copy of the License at
#
#  http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing,
# software distributed under the License is distributed on an
# "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
# KIND, either express or implied.  See the License for the
# specific language governing permissions and limitations
# under the License.
#

"""Static site generator for Lutece Platform Catalog.

Fetches the 6 POMs from lutece-platform/lutece-platform and all public repositories
from lutece-platform and lutece-secteur-public, then outputs a self-contained static
website into dist/ (ready for GitHub Pages).
"""

from __future__ import annotations

import json
import os
import re
import shutil
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE_DIR = ROOT / "site"
DIST_DIR = ROOT / "dist"

LUTECE_PLATFORM_REPO = os.environ.get("LUTECE_PLATFORM_REPO", "lutece-platform/lutece-platform")
ORGS = [o.strip() for o in os.environ.get("LUTECE_ORGS", "lutece-platform,lutece-secteur-public").split(",") if o.strip()]
GITHUB_TOKEN = os.environ.get("GITHUB_TOKEN", "").strip()
USER_AGENT = "lutece-platform-catalog/1.0"

NS = {"m": "http://maven.apache.org/POM/4.0.0"}

MANUAL_REPO_MAP = {
    "library-sql-utils": "lutece-platform/lutece-build-library-sqlutils",
    "plugin-galleryimage": "lutece-platform/lutece-tech-plugin-image-gallery",
    "plugin-automaticroleprovider": "lutece-platform/lutece-auth-plugin-automatic-roleprovider",
    "plugin-modulenotifygrumappingmanager": "lutece-secteur-public/gru-module-notifygru-mapping-manager",
}

COMMENT_NOTES = {
    "plugin-parser": "En attente : conflit PDFBox 3.x (Tika 3.2.2) vs PDFBox 2.x (plugin-htmltopdf / openhtmltopdf).",
    "module-wiki-ai": "En attente : conflit Netty (langchain4j/azure-ai-openai vs plugin-solr/zookeeper) et httpclient.",
    "plugin-carto": "Commenté dans le BOM et editorial-starter.",
    "module-genericattributes-cartography": "Commenté dans le BOM et lutece-starter.",
    "module-cartography-solr": "Commenté dans le BOM et lutece-starter.",
    "module-forms-cartography": "Commenté dans le BOM et lutece-starter.",
    "module-forms-cartography-explorer": "Commenté dans le BOM et lutece-starter.",
    "plugin-wiki": "Commenté dans le BOM et lutece-starter.",
    "module-wiki-quiz": "Commenté dans le BOM et lutece-starter.",
    "module-seo-wiki": "Commenté dans le BOM et lutece-starter.",
}

rate_limit_remaining = -1


def http_get(url: str, accept: str | None = None) -> str:
    global rate_limit_remaining
    headers = {"User-Agent": USER_AGENT}
    if accept:
        headers["Accept"] = accept
    if GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {GITHUB_TOKEN}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=30) as resp:
        rem = resp.headers.get("X-RateLimit-Remaining")
        if rem is not None and rem.isdigit():
            rate_limit_remaining = int(rem)
        return resp.read().decode("utf-8")


def api_get_json(url: str):
    return json.loads(http_get(url, accept="application/vnd.github+json"))


def parse_props(pom_xml: str) -> dict[str, str]:
    root = ET.fromstring(pom_xml)
    props: dict[str, str] = {}
    p = root.find("m:properties", NS)
    if p is not None:
        for child in p:
            props[child.tag.split("}")[-1]] = (child.text or "").strip()
    return props


def resolve_prop(val: str, props: dict[str, str]) -> str:
    if not val:
        return ""
    m = re.match(r"^\$\{(.+)\}$", val)
    return props.get(m.group(1), val) if m else val


def parse_module_pom(pom_xml: str, props: dict[str, str], is_bom: bool = False) -> tuple[dict[str, str], dict[str, str]]:
    root = ET.fromstring(pom_xml)
    el = root.find("m:dependencyManagement/m:dependencies" if is_bom else "m:dependencies", NS)
    active: dict[str, str] = {}
    if el is not None:
        for d in el.findall("m:dependency", NS):
            aid = (d.findtext("m:artifactId", "", NS) or "").strip()
            if not aid or aid.endswith("-starter"):
                continue
            ver = resolve_prop((d.findtext("m:version", "", NS) or "").strip(), props)
            active[aid] = ver

    commented: dict[str, str] = {}
    for c in re.findall(r"<!--(.*?)-->", pom_xml, re.S):
        for m in re.finditer(r"<dependency>(.*?)</dependency>", c, re.S):
            blk = m.group(1)
            aid_m = re.search(r"<artifactId>\s*([^<\s]+)\s*</artifactId>", blk)
            if aid_m:
                aid = aid_m.group(1)
                if not aid.endswith("-starter"):
                    ver_m = re.search(r"<version>\s*([^<\s]+)\s*</version>", blk)
                    commented[aid] = resolve_prop(ver_m.group(1), props) if ver_m else ""
    return active, commented


def fetch_org_repos(org: str) -> list[dict]:
    repos: list[dict] = []
    page = 1
    while True:
        url = f"https://api.github.com/orgs/{org}/repos?per_page=100&type=public&page={page}"
        batch = api_get_json(url)
        if not batch:
            break
        for r in batch:
            repos.append({
                "name": r["name"],
                "full_name": r["full_name"],
                "org": org,
                "html_url": r["html_url"],
                "description": r.get("description") or "",
                "archived": bool(r.get("archived", False)),
                "default_branch": r.get("default_branch") or "",
                "pushed_at": r.get("pushed_at") or "",
                "stargazers_count": int(r.get("stargazers_count") or 0),
            })
        if len(batch) < 100:
            break
        page += 1
    return repos


def classify_name(name: str) -> str:
    n = name.lower()
    if n == "lutece-core":
        return "core"
    if "-plugin-" in n or n.startswith("plugin-"):
        return "plugin"
    if "-module-" in n or n.startswith("module-"):
        return "module"
    if "-library-" in n or n.startswith("library-"):
        return "library"
    if "-site-" in n or n.startswith("site-"):
        return "site"
    if "-theme-" in n or n.startswith("theme-"):
        return "theme"
    if "-tool-" in n or n.startswith("tool-") or "maven" in n or "pom" in n or "archetype" in n:
        return "tool"
    return "other"


def extract_domain(repo_name: str) -> str:
    n = repo_name.lower()
    for sep in ("-plugin-", "-module-", "-library-", "-site-", "-theme-"):
        if sep in n:
            return n.split(sep, 1)[0]
    return "other"


def infer_artifact_id(repo_name: str) -> str:
    n = repo_name.lower()
    for sep in ("-plugin-", "-module-", "-library-"):
        if sep in n:
            return sep.strip("-") + "-" + n.split(sep, 1)[1]
    return repo_name


def find_repo(aid: str, all_repos: list[dict], repo_by_full: dict[str, dict]) -> dict | None:
    if aid in MANUAL_REPO_MAP:
        return repo_by_full.get(MANUAL_REPO_MAP[aid])
    lower = aid.lower()
    for r in all_repos:
        if r["name"].lower() == lower:
            return r
    suffix = "-" + lower
    cands = [r for r in all_repos if r["name"].lower().endswith(suffix)]
    if not cands:
        return None
    cands.sort(key=lambda r: (r["archived"], r["org"] != "lutece-platform", len(r["name"])))
    return cands[0]


def generate() -> dict:
    print(f"Fetching repository metadata for {LUTECE_PLATFORM_REPO}...")
    repo_meta = api_get_json(f"https://api.github.com/repos/{LUTECE_PLATFORM_REPO}")
    branch = repo_meta.get("default_branch") or "main"

    commit_meta = api_get_json(f"https://api.github.com/repos/{LUTECE_PLATFORM_REPO}/commits/{branch}")
    full_sha = commit_meta.get("sha") or branch
    short_sha = full_sha[:7]
    raw_date = ((commit_meta.get("commit") or {}).get("committer") or {}).get("date") or ""
    commit_date = raw_date[:10]

    raw_base = f"https://raw.githubusercontent.com/{LUTECE_PLATFORM_REPO}/{full_sha}/"
    print(f"Downloading POMs from {LUTECE_PLATFORM_REPO}@{short_sha}...")
    root_pom = http_get(raw_base + "pom.xml")
    bom_pom = http_get(raw_base + "lutece-bom/pom.xml")
    forms_pom = http_get(raw_base + "forms-starter/pom.xml")
    appt_pom = http_get(raw_base + "appointment-starter/pom.xml")
    edit_pom = http_get(raw_base + "editorial-starter/pom.xml")
    lut_pom = http_get(raw_base + "lutece-starter/pom.xml")

    props = parse_props(root_pom)
    bom_d, bom_c = parse_module_pom(bom_pom, props, is_bom=True)
    forms_d, forms_c = parse_module_pom(forms_pom, props)
    appt_d, appt_c = parse_module_pom(appt_pom, props)
    edit_d, edit_c = parse_module_pom(edit_pom, props)
    lut_d, lut_c = parse_module_pom(lut_pom, props)

    all_repos: list[dict] = []
    org_counts: dict[str, int] = {}
    for org in ORGS:
        print(f"Fetching public repositories for {org}...")
        org_repos = fetch_org_repos(org)
        org_counts[org] = len(org_repos)
        all_repos.extend(org_repos)

    repo_by_full = {r["full_name"]: r for r in all_repos}
    all_pom_aids = sorted(
        set(bom_d) | set(forms_d) | set(appt_d) | set(edit_d) | set(lut_d)
        | set(bom_c) | set(forms_c) | set(appt_c) | set(edit_c) | set(lut_c)
    )

    matched_fulls: set[str] = set()
    items: list[dict] = []

    for aid in all_pom_aids:
        repo = find_repo(aid, all_repos, repo_by_full)
        if repo:
            matched_fulls.add(repo["full_name"])

        in_bom = aid in bom_d
        bom_comm = aid in bom_c
        in_forms = aid in forms_d
        in_appt = aid in appt_d
        in_edit = aid in edit_d
        in_lut_direct = aid in lut_d
        in_lut_inherited = (in_forms or in_appt or in_edit) and not in_lut_direct
        in_any_starter = in_forms or in_appt or in_edit or in_lut_direct

        version = (
            bom_d.get(aid) or forms_d.get(aid) or appt_d.get(aid) or edit_d.get(aid) or lut_d.get(aid)
            or bom_c.get(aid) or lut_c.get(aid) or edit_c.get(aid) or ""
        )
        if not version and aid == "library-lutece-unit-testing":
            version = "(hérité global-pom)"

        status = "starter" if in_any_starter else ("bom-only" if in_bom else "commented")

        items.append({
            "artifactId": aid,
            "repoName": repo["name"] if repo else aid,
            "fullName": repo["full_name"] if repo else "",
            "org": repo["org"] if repo else "unknown",
            "url": repo["html_url"] if repo else "",
            "description": repo["description"] if repo else "",
            "kind": classify_name(aid),
            "domain": extract_domain(repo["name"]) if repo else "other",
            "version": version,
            "status": status,
            "bom": "active" if in_bom else ("commented" if bom_comm else "no"),
            "forms": "direct" if in_forms else ("commented" if aid in forms_c else "no"),
            "appointment": "direct" if in_appt else ("commented" if aid in appt_c else "no"),
            "editorial": "direct" if in_edit else ("commented" if aid in edit_c else "no"),
            "lutece": "direct" if in_lut_direct else ("inherited" if in_lut_inherited else ("commented" if aid in lut_c else "no")),
            "starterCount": sum([in_forms, in_appt, in_edit, in_lut_direct]),
            "pushedAt": repo["pushed_at"][:10] if repo and repo.get("pushed_at") else "",
            "stars": repo["stargazers_count"] if repo else 0,
            "defaultBranch": repo["default_branch"] if repo else "",
            "note": COMMENT_NOTES.get(aid, ""),
        })

    for repo in all_repos:
        if repo["full_name"] in matched_fulls:
            continue
        items.append({
            "artifactId": infer_artifact_id(repo["name"]),
            "repoName": repo["name"],
            "fullName": repo["full_name"],
            "org": repo["org"],
            "url": repo["html_url"],
            "description": repo["description"],
            "kind": classify_name(repo["name"]),
            "domain": extract_domain(repo["name"]),
            "version": "",
            "status": "orphan",
            "bom": "no",
            "forms": "no",
            "appointment": "no",
            "editorial": "no",
            "lutece": "no",
            "starterCount": 0,
            "pushedAt": repo["pushed_at"][:10] if repo.get("pushed_at") else "",
            "stars": repo["stargazers_count"],
            "defaultBranch": repo["default_branch"],
            "note": "",
        })

    items.sort(key=lambda x: x["artifactId"].lower())

    return {
        "meta": {
            "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
            "lutecePlatformRepo": LUTECE_PLATFORM_REPO,
            "lutecePlatformBranch": branch,
            "lutecePlatformCommit": short_sha,
            "lutecePlatformCommitDate": commit_date,
            "parentVersion": props.get("lutece.lutece-bom.version", ""),
            "coreVersion": props.get("lutece.core.version", ""),
            "totalRepos": len(all_repos),
            "orgRepoCounts": org_counts,
            "rateLimitRemaining": rate_limit_remaining,
        },
        "items": items,
    }


def main() -> int:
    data = generate()

    if DIST_DIR.exists():
        shutil.rmtree(DIST_DIR)
    shutil.copytree(SITE_DIR, DIST_DIR)

    # Disable Jekyll on GitHub Pages
    (DIST_DIR / ".nojekyll").write_text("", encoding="utf-8")

    data_path = DIST_DIR / "data.json"
    data_path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print(f"Generated {DIST_DIR} with {len(data['items'])} repositories (commit {data['meta']['lutecePlatformCommit']}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
