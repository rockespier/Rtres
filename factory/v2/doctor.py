"""Diagnóstico sin instalaciones ni cambios externos."""
import json
import os
from pathlib import Path
import shutil
import sys

from .core import ROOT, CommandError, GitHub, Runner, load_config


def diagnose(config, runner):
    results = []

    def add(name, status, detail):
        results.append({"check": name, "status": status, "detail": detail})

    commands = [("Python", [sys.executable, "--version"], False),
                ("Git", ["git", "--version"], False), ("GitHub CLI", ["gh", "--version"], False),
                ("Node.js", ["node", "--version"], False), ("npm", ["npm", "--version"], False),
                (".NET", ["dotnet", "--version"], False), ("Claude Code", ["claude", "--version"], False),
                ("Codex", ["codex", "--version"], False), ("Docker", ["docker", "--version"], True),
                ("Docker Compose", ["docker", "compose", "version"], True)]
    for name, cmd, optional in commands:
        try:
            output = runner.run(cmd).strip().splitlines()
            add(name, "PASS", output[0] if output else "Disponible")
        except CommandError:
            add(name, "WARN" if optional else "FAIL", "No disponible o no ejecutable")
    try:
        runner.run(["gh", "auth", "status"])
        authenticated = True
        add("GitHub autenticación", "PASS", "Autenticación disponible")
    except CommandError:
        authenticated = False
        add("GitHub autenticación", "FAIL", "No se pudo verificar la autenticación")
    github = GitHub(runner)
    for repo, settings in config.repositories.items():
        path = settings["path"]
        try:
            remote = runner.run(["git", "-C", str(path), "remote", "get-url", "origin"]).strip()
            # Sólo comparación; jamás mostrar una URL que podría incluir credenciales.
            normalized = remote.removesuffix(".git").replace(":", "/").lower()
            valid = normalized.endswith("/" + str(repo).lower())
            add(f"Ruta {repo}", "PASS" if valid else "FAIL", "Repositorio local y origin verificados" if valid else "origin no coincide")
        except CommandError:
            add(f"Ruta {repo}", "FAIL", "Ruta o remote inaccesible")
        if authenticated:
            try:
                github.api(f"repos/{repo}")
                add(f"GitHub {repo}", "PASS", "Acceso verificado")
            except CommandError:
                add(f"GitHub {repo}", "FAIL", "Acceso no verificable")
        else:
            add(f"GitHub {repo}", "SKIP", "Sin autenticación verificada")
    if authenticated:
        try:
            data = github.graphql("query Project($owner:String!,$number:Int!){user(login:$owner){projectV2(number:$number){id}}}",
                                  {"owner": config.owner, "number": config.project})
            if not (data.get("user") or {}).get("projectV2"):
                raise CommandError("Project no encontrado")
            add("GitHub Project", "PASS", "Acceso verificado")
        except CommandError:
            add("GitHub Project", "FAIL", "Acceso no verificable")
    else:
        add("GitHub Project", "SKIP", "Sin autenticación verificada")
    bash = os.environ.get("FACTORY_BASH") or shutil.which("bash")
    if os.name == "nt" and (not bash or "system32" in bash.lower() or "windowsapps" in bash.lower()):
        bash = str(Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Git/bin/bash.exe")
    try:
        if not bash:
            raise CommandError("bash ausente")
        runner.run([bash, "--version"])
        add("Git Bash", "PASS", "Disponible")
    except CommandError:
        add("Git Bash", "FAIL", "No disponible")
    for relative in ("factory/config.json", "factory/bin/job", "factory/bin/gate", "factory/bin/route", "factory/checks.sh", "factory/dashboard.html", ".claude/skills/factory/SKILL.md", ".claude/agents"):
        add(relative, "PASS" if (ROOT / relative).exists() else "FAIL", "Presente" if (ROOT / relative).exists() else "Ausente")
    return results


def main(argv=None):
    import argparse
    parser = argparse.ArgumentParser(description="Diagnóstico de Factory 2.0")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    try:
        results = diagnose(load_config(), Runner())
    except (OSError, ValueError, KeyError, TypeError) as exc:
        results = [{"check": "Configuración", "status": "FAIL", "detail": type(exc).__name__}]
    if args.json:
        print(json.dumps(results, ensure_ascii=False, indent=2))
    else:
        for result in results:
            print(f"{result['status']:4} {result['check']}: {result['detail']}")
    return 1 if any(x["status"] == "FAIL" for x in results) else 0
