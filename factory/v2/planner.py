"""Planificación conservadora; ninguna operación inicia o reserva trabajo."""
import base64
from collections import Counter
from datetime import date, timedelta
import json

from .core import ROOT, CommandError, GitHub, IssueRef, Repository, Runner, load_config, read_v1_jobs

ITEMS = '''query Items($owner:String!,$number:Int!,$cursor:String) {
  user(login:$owner) { projectV2(number:$number) {
    items(first:100,after:$cursor) { pageInfo { hasNextPage endCursor } nodes {
      id
      content { __typename ... on Issue { number title state url repository { nameWithOwner } } }
      fieldValues(first:100) { pageInfo { hasNextPage endCursor } nodes {
        ... on ProjectV2ItemFieldSingleSelectValue { name field { ... on ProjectV2SingleSelectField { name } } }
        ... on ProjectV2ItemFieldIterationValue { title iterationId field { ... on ProjectV2IterationField { name } } }
        ... on ProjectV2ItemFieldNumberValue { number field { ... on ProjectV2Field { name } } }
        ... on ProjectV2ItemFieldTextValue { text field { ... on ProjectV2Field { name } } }
      } }
    } }
  } }
}'''
MORE_VALUES = '''query MoreValues($id:ID!,$cursor:String!) { node(id:$id) {
 ... on ProjectV2Item { fieldValues(first:100,after:$cursor) { pageInfo { hasNextPage endCursor } nodes {
 ... on ProjectV2ItemFieldSingleSelectValue { name field { ... on ProjectV2SingleSelectField { name } } }
 ... on ProjectV2ItemFieldIterationValue { title iterationId field { ... on ProjectV2IterationField { name } } }
 ... on ProjectV2ItemFieldNumberValue { number field { ... on ProjectV2Field { name } } }
 ... on ProjectV2ItemFieldTextValue { text field { ... on ProjectV2Field { name } } }
 } } } } }'''
ITERATIONS = '''query Iterations($owner:String!,$number:Int!,$cursor:String) {
 user(login:$owner) { projectV2(number:$number) { fields(first:100,after:$cursor) {
 pageInfo { hasNextPage endCursor } nodes { ... on ProjectV2IterationField {
 name configuration { iterations { id title startDate duration } completedIterations { id title startDate duration } }
 } } } } }
}'''
ISSUE = '''query Issue($owner:String!,$repo:String!,$number:Int!,$cursor:String) {
 repository(owner:$owner,name:$repo) { issue(number:$number) { state
 labels(first:100,after:$cursor) { nodes { name } pageInfo { hasNextPage endCursor } }
 } }
}'''
DEPENDENCIES = '''query Dependencies($owner:String!,$repo:String!,$number:Int!,$cursor:String) {
 repository(owner:$owner,name:$repo) { issue(number:$number) {
 blockedBy(first:100,after:$cursor) { nodes { number state repository { nameWithOwner } }
 pageInfo { hasNextPage endCursor } } } }
}'''
GATE = '''query Gate($owner:String!,$repo:String!,$number:Int!) {
 repository(owner:$owner,name:$repo) { issue(number:$number) { state } }
}'''


def pages(fetch):
    cursor = None
    seen = set()
    while True:
        connection = fetch(cursor)
        if not isinstance(connection, dict) or not isinstance(connection.get("nodes"), list):
            raise CommandError("Conexión GitHub incompleta")
        yield from connection["nodes"]
        info = connection.get("pageInfo") or {}
        if info.get("hasNextPage") is False:
            break
        nxt = info.get("endCursor")
        if info.get("hasNextPage") is not True or not nxt or nxt in seen:
            raise CommandError("Paginación GitHub incompleta")
        seen.add(nxt)
        cursor = nxt


def project_connection(gh, query, owner, project, name, cursor):
    variables = {"owner": owner, "number": project}
    if cursor:
        variables["cursor"] = cursor
    data = gh.graphql(query, variables)
    project_data = (data.get("user") or {}).get("projectV2") or {}
    return project_data.get(name)


def issue_connection(gh, query, ref, name, cursor):
    variables = {"owner": ref.repository.owner, "repo": ref.repository.name, "number": ref.number}
    if cursor:
        variables["cursor"] = cursor
    data = gh.graphql(query, variables)
    issue = (data.get("repository") or {}).get("issue") or {}
    return issue.get(name)


def current_sprint(fields, today):
    sprints = sprint_list(fields, today)
    matching = [x for x in sprints if x['status'] == 'actual']
    if not matching:
        upcoming = next((x for x in sprints if x['status'] == 'futuro'), None)
        raise CommandError('No hay sprint activo' + (f"; próximo: {upcoming['title']} ({upcoming['startDate']})" if upcoming else '; no hay sprint futuro'))
    if len(matching) > 1:
        raise CommandError('Hay múltiples sprints activos')
    return matching[0]


def sprint_list(fields, today):
    matches = [f for f in fields if f.get('name') == 'Sprint']
    if len(matches) != 1 or not isinstance(matches[0].get('configuration'), dict):
        raise CommandError('Campo Sprint ausente o ambiguo')
    config = matches[0]['configuration']
    if not isinstance(config.get('iterations'), list) or not isinstance(config.get('completedIterations'), list):
        raise CommandError('Lista de sprints incompleta')
    result, ids = [], set()
    for item in config['iterations'] + config['completedIterations']:
        try:
            start = date.fromisoformat(item['startDate'])
            duration = item['duration']
            if type(duration) is not int or duration < 1 or not item['id'] or not item['title'] or item['id'] in ids:
                raise ValueError()
            end = start + timedelta(days=duration - 1)
            ids.add(item['id'])
            result.append({**item, 'endDate': end.isoformat(), 'status': 'pasado' if end < today else 'futuro' if start > today else 'actual'})
        except (KeyError, TypeError, ValueError, OverflowError) as exc:
            raise CommandError('Sprint con fechas o identidad inválidas') from exc
    return sorted(result, key=lambda x: (x['startDate'], x['id']))


def get_sprints(gh, config, project, today=None):
    if project != config.project:
        raise CommandError('Project no autorizado por la configuración')
    fields = list(pages(lambda c: project_connection(gh, ITERATIONS, config.owner, project, 'fields', c)))
    return sprint_list(fields, today or date.today())


def local_capacity(directory, config_path):
    result = {'verified_global': False, 'missing': ['Inventario y reservas atómicas compartidas de todos los ejecutores'], 'jobs': []}
    try:
        config = json.loads(config_path.read_text(encoding='utf-8'))
        limit = config['concurrency']
        if type(limit) is not int or limit < 1:
            raise ValueError()
        result['concurrency'] = limit
    except (OSError, ValueError, KeyError, TypeError):
        result['concurrency'] = None
        result['missing'].append('Concurrencia local válida en factory/config.json')
    try:
        jobs = read_v1_jobs(directory)
        known = {'intake', 'spec', 'build', 'gate', 'review', 'approve', 'merging', 'needs-info', 'needs-human', 'merged', 'rejected'}
        if any(j['stage'] not in known for j in jobs):
            raise ValueError()
        result['jobs'] = jobs
        result['active'] = sum(j['stage'] not in {'needs-info', 'needs-human', 'merged', 'rejected'} for j in jobs)
        result['waiting'] = sum(j['stage'] in {'needs-info', 'needs-human'} for j in jobs)
        result['finished'] = sum(j['stage'] in {'merged', 'rejected'} for j in jobs)
    except (OSError, ValueError, TypeError):
        result.update(active=None, waiting=None, finished=None)
        result['missing'].append('Lectura íntegra de jobs locales')
    return result


def canonical_map(gh, config, project):
    content = gh.api(f"repos/{config.source}/contents/contracts/task-repositories.json")
    if content.get("encoding") != "base64":
        raise CommandError("Mapa canónico inaccesible")
    try:
        document = json.loads(base64.b64decode(content["content"], validate=False))
        if document["project"] != project or not isinstance(document["tasks"], list):
            raise ValueError()
        mapping = {}
        for task in document["tasks"]:
            number, target = task["issue"], task["targetRepository"]
            if type(number) is not int or number < 1 or number in mapping or target not in {"Rtres", "R3-WordPress-Monitor", "Both"}:
                raise ValueError()
            mapping[number] = target
        if not mapping:
            raise ValueError()
        return mapping
    except (ValueError, KeyError, TypeError) as exc:
        raise CommandError("Mapa canónico inválido") from exc


def values(gh, item):
    connection = item.get("fieldValues") or {}
    def fetch(cursor):
        if cursor is None:
            return connection
        if not item.get("id"):
            raise CommandError("Identidad de item ausente")
        data = gh.graphql(MORE_VALUES, {"id": item["id"], "cursor": cursor})
        return (data.get("node") or {}).get("fieldValues")
    result = {}
    for field in pages(fetch):
        name = (field.get("field") or {}).get("name")
        if name:
            result[name] = field.get("name", field.get("title", field.get("number", field.get("text"))))
            if name == "Sprint":
                result["Sprint ID"] = field.get("iterationId")
    return result


def make_plan(gh, config, project, sprint, today=None):
    if project != config.project:
        raise CommandError("Project no autorizado por la configuración")
    mapping = canonical_map(gh, config, project)
    fields = list(pages(lambda c: project_connection(gh, ITERATIONS, config.owner, project, "fields", c)))
    if sprint == "current":
        selected = current_sprint(fields, today or date.today())
    else:
        matches = [it for it in sprint_list(fields, today or date.today()) if it['title'] == sprint or it['id'] == sprint]
        if len(matches) != 1:
            raise CommandError("Sprint inexistente o ambiguo")
        selected = matches[0]
    items = list(pages(lambda c: project_connection(gh, ITEMS, config.owner, project, "items", c)))
    gate_ref = IssueRef(config.source, 51)
    try:
        gate = gh.graphql(GATE, {"owner": gate_ref.repository.owner, "repo": gate_ref.repository.name, "number": gate_ref.number})
        gate_state = ((gate.get("repository") or {}).get("issue") or {}).get("state")
    except CommandError:
        gate_state = None
    capacity = local_capacity(ROOT / 'factory/jobs', ROOT / 'factory/config.json')
    if gate_state == 'OPEN':
        approval = 'pendiente'
    elif gate_state == 'CLOSED':
        approval = 'issue_cerrada_sin_aprobacion_valida'
    else:
        approval = 'no_verificable'
    results = []
    for item in items:
        content = item.get("content") or {}
        if content.get("__typename") != "Issue":
            continue
        try:
            ref = IssueRef(Repository.parse(content["repository"]["nameWithOwner"]), content["number"])
            f = values(gh, item)
        except (KeyError, ValueError, TypeError, CommandError) as exc:
            raise CommandError("Issue o campos del Project incompletos") from exc
        reasons = []
        if content.get("state") != "OPEN": reasons.append("Issue no abierta")
        if f.get("Status") != "Ready": reasons.append("Status no es Ready")
        if f.get("Sprint ID") != selected["id"]: reasons.append("Sprint diferente o desconocido")
        try:
            labels = list(pages(lambda c: issue_connection(gh, ISSUE, ref, "labels", c)))
            if config.label not in [x.get("name") for x in labels]: reasons.append("Etiqueta factory ausente")
        except CommandError:
            reasons.append("Etiqueta no verificable")
        try:
            dependencies = list(pages(lambda c: issue_connection(gh, DEPENDENCIES, ref, "blockedBy", c)))
            refs = []
            for d in dependencies:
                dep = IssueRef(Repository.parse(d['repository']['nameWithOwner']), d['number'])
                if d.get('state') not in {'OPEN', 'CLOSED'}:
                    raise ValueError()
                refs.append({'issue': dep.url, 'state': d['state']})
            dependency_status = 'sin_dependencias' if not refs else 'pendientes' if any(d['state'] == 'OPEN' for d in refs) else 'resueltas'
            if dependency_status == 'pendientes': reasons.append('Dependencias pendientes')
        except (CommandError, ValueError, KeyError, TypeError):
            refs, dependency_status = [], 'no_verificables'
            reasons.append("Dependencias no verificables")
        target = mapping.get(ref.number) if ref.repository == config.source else None
        if target == "Both": reasons.append("Both requiere soporte multirepositorio")
        elif not target or not any(r.name == target for r in config.repositories): reasons.append("Destino no permitido o sin mapa canónico")
        if f.get("Target Repository") != target or not target: reasons.append("Target Repository no coincide con el mapa")
        if capacity['active'] is None: reasons.append("Jobs activos no verificables")
        elif any(j.get('issue_url', '').lower().rstrip('/') == ref.url.lower() and j['stage'] not in {'merged', 'rejected'} for j in capacity['jobs']): reasons.append('Ya existe un job activo o en espera')
        # Aún no existe una fuente verificable de aprobación ni reservas globales.
        reasons.append('WPM-051: ' + approval)
        reasons.append("Capacidad de ejecución no verificable")
        results.append({"issue": ref.url, "number": ref.number, 'title': content.get('title'), "repository": str(ref.repository),
                        "target": target, "fields": f, "in_sprint": f.get('Sprint ID') == selected['id'], "eligible": not reasons, "reasons": reasons,
                        'dependencies': {'status': dependency_status, 'issues': refs}})
    results.sort(key=lambda x: (str(x["fields"].get("Priority") or "~"), x["number"], x["repository"].lower()))
    distribution = dict(Counter(x["target"] or "desconocido" for x in results))
    hours = sum(x["fields"].get("Estimated Hours") or 0 for x in results if isinstance(x["fields"].get("Estimated Hours"), (int, float)))
    selected_issues = [x for x in results if x['in_sprint']]
    def issue_hours(issues):
        return sum(x['fields'].get('Estimated Hours') or 0 for x in issues if type(x['fields'].get('Estimated Hours')) in (int, float))
    blocked = [x for x in selected_issues if not x['eligible']]
    return {"sprint": selected["title"], 'sprint_id': selected['id'], "total": len(results), 'sprint_total': len(selected_issues),
            'outside_sprint': len(results) - len(selected_issues), "eligible": sum(x["eligible"] for x in selected_issues),
            "blocked": len(blocked), "distribution": distribution, "estimated_hours": hours,
            'sprint_hours': issue_hours(selected_issues), 'eligible_hours': issue_hours([x for x in selected_issues if x['eligible']]),
            'blocking_reasons': dict(Counter(reason for x in blocked for reason in x['reasons'])),
            'approval': {'status': approval}, 'capacity': {k: v for k, v in capacity.items() if k != 'jobs'},
            "unverifiable": ["Aprobación WPM-051", "Capacidad global"], "issues": results}


def main(argv=None):
    import argparse
    import sys
    parser = argparse.ArgumentParser(description="Planificador de solo lectura")
    parser.add_argument("--project", type=int, required=True)
    parser.add_argument("--sprint")
    parser.add_argument('--list-sprints', action='store_true')
    parser.add_argument("--dry-run", action="store_true", help="Siempre es de solo lectura")
    parser.add_argument("--json", action="store_true")
    parser.add_argument('--verbose', action='store_true')
    filters = parser.add_mutually_exclusive_group()
    filters.add_argument('--eligible-only', action='store_true')
    filters.add_argument('--blocked-only', action='store_true')
    args = parser.parse_args(argv)
    if not args.list_sprints and not args.sprint:
        parser.error('se requiere --sprint salvo con --list-sprints')
    if args.list_sprints and (args.sprint or args.verbose or args.eligible_only or args.blocked_only):
        parser.error('--list-sprints no admite selección ni filtros')
    try:
        gh, config = GitHub(Runner()), load_config()
        if args.list_sprints:
            sprints = get_sprints(gh, config, args.project)
            if args.json: print(json.dumps({'sprints': sprints}, ensure_ascii=False, indent=2))
            else:
                for sprint in sprints:
                    print(f"{sprint['title']} | {sprint['id']} | {sprint['startDate']} | {sprint['endDate']} | {sprint['status']}")
            return 0
        result = make_plan(gh, config, args.project, args.sprint)
    except (CommandError, OSError, ValueError, KeyError, TypeError) as exc:
        result = {"error": str(exc), "eligible": 0, "unverifiable": ["Plan incompleto"]}
        if args.json: print(json.dumps(result, ensure_ascii=False, indent=2))
        else: print("Plan no verificable: " + str(exc), file=sys.stderr)
        return 1
    if args.eligible_only:
        result['issues'] = [x for x in result['issues'] if x['in_sprint'] and x['eligible']]
    elif args.blocked_only:
        result['issues'] = [x for x in result['issues'] if x['in_sprint'] and not x['eligible']]
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(f"Sprint: {result['sprint']} ({result['sprint_id']}) | Proyecto: {result['total']} | Sprint: {result['sprint_total']} | Fuera: {result['outside_sprint']}")
        print(f"Elegibles: {result['eligible']} | Bloqueadas en sprint: {result['blocked']} | Repositorios (proyecto): {result['distribution']}")
        print(f"Horas: backlog {result['estimated_hours']} | sprint {result['sprint_hours']} | elegibles {result['eligible_hours']}")
        print('Motivos de bloqueo (sprint): ' + str(result['blocking_reasons']))
        print('Capacidad: ' + '; '.join(result['capacity']['missing']))
        print("No verificable: " + ", ".join(result["unverifiable"]))
        if args.verbose or args.eligible_only or args.blocked_only:
            for issue in result['issues']:
                print(json.dumps(issue, ensure_ascii=False))
    return 0
