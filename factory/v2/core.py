"""Configuración, referencias y ejecución aislada de comandos."""
from dataclasses import dataclass
import json
from pathlib import Path
import re
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True, order=True)
class Repository:
    owner: str
    name: str

    @classmethod
    def parse(cls, value):
        if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", value):
            raise ValueError("Repositorio inválido: se requiere owner/repo")
        return cls(*value.split("/"))

    def __str__(self):
        return f"{self.owner}/{self.name}"


@dataclass(frozen=True, order=True)
class IssueRef:
    repository: Repository
    number: int

    def __post_init__(self):
        if type(self.number) is not int or self.number < 1:
            raise ValueError("Número de issue inválido")

    @property
    def url(self):
        return f"https://github.com/{self.repository}/issues/{self.number}"


@dataclass(frozen=True)
class Config:
    owner: str
    project: int
    source: Repository
    repositories: dict
    label: str


def load_config(path=ROOT / "factory/config.v2.json"):
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    owner, project = raw["project_owner"], raw["project_number"]
    if not isinstance(owner, str) or not re.fullmatch(r"[A-Za-z0-9-]+", owner):
        raise ValueError("Owner inválido")
    if type(project) is not int or project < 1:
        raise ValueError("Project inválido")
    source = Repository.parse(raw["source_repository"])
    repos = {}
    for name, value in raw["repositories"].items():
        ref = Repository.parse(name)
        if not isinstance(value, dict) or not isinstance(value.get("path"), str) or not value["path"] or not isinstance(value.get("base"), str) or not value["base"]:
            raise ValueError("Ruta o rama base inválida")
        repos[ref] = {"path": (ROOT / value["path"]).resolve(), "base": value["base"]}
    if source not in repos:
        raise ValueError("Repositorio fuente no permitido")
    label = raw["factory_label"]
    if not isinstance(label, str) or not label.strip():
        raise ValueError("Etiqueta inválida")
    return Config(owner, project, source, repos, label)


class CommandError(Exception):
    pass


class Runner:
    def run(self, args, cwd=ROOT, timeout=30):
        try:
            resolved = shutil.which(args[0]) or args[0]
            result = subprocess.run([resolved, *args[1:]], cwd=cwd, capture_output=True, text=True,
                                    encoding="utf-8", errors="replace", timeout=timeout)
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise CommandError(f"No se pudo ejecutar {args[0]}: {type(exc).__name__}") from exc
        if result.returncode:
            # No incluir stderr: puede contener credenciales o datos privados.
            raise CommandError(f"{args[0]} terminó con código {result.returncode}")
        return result.stdout


class GitHub:
    def __init__(self, runner):
        self.runner = runner

    def api(self, endpoint):
        if not endpoint or endpoint.startswith("-"):
            raise ValueError("Endpoint inválido")
        try:
            return json.loads(self.runner.run(["gh", "api", "--method", "GET", endpoint]))
        except json.JSONDecodeError as exc:
            raise CommandError("Respuesta GitHub inválida") from exc

    def graphql(self, query, variables=None):
        # Sólo se admiten consultas: nunca mutations.
        if not query.lstrip().startswith("query ") or re.search(r"\bmutation\b", query):
            raise ValueError("Sólo se permiten consultas GraphQL")
        args = ["gh", "api", "graphql", "-f", "query=" + query]
        for key, value in (variables or {}).items():
            args += ["-F", f"{key}={value}"]
        try:
            data = json.loads(self.runner.run(args))
        except json.JSONDecodeError as exc:
            raise CommandError("Respuesta GraphQL inválida") from exc
        if data.get("errors") or not isinstance(data.get("data"), dict):
            raise CommandError("Error GraphQL o respuesta incompleta")
        return data["data"]


def read_v1_jobs(directory):
    """Lectura sin locks ni modificaciones; errores dejan el estado desconocido."""
    jobs = []
    directory = Path(directory)
    if not directory.exists():
        return []
    if not directory.is_dir():
        raise ValueError("Directorio de jobs inválido")
    for folder in sorted(directory.iterdir()):
        if not folder.is_dir():
            continue
        path = folder / "job.json"
        if not path.is_file():
            raise ValueError("Directorio de job incompleto")
        data = json.loads(path.read_text(encoding="utf-8"))
        if (not isinstance(data, dict) or type(data.get("issue")) is not int or data["issue"] < 1
                or not isinstance(data.get("stage"), str) or not isinstance(data.get("issue_url"), str)):
            raise ValueError("Job v1 inválido")
        jobs.append(data)
    return jobs
