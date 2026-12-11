import base64
from datetime import date
import json
import io
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout, redirect_stderr
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from v2.core import CommandError, GitHub, IssueRef, Repository, load_config, read_v1_jobs
from v2.doctor import diagnose
from v2.planner import current_sprint, make_plan, pages, sprint_list, local_capacity, main

CONFIG = load_config()


class ConfigTests(unittest.TestCase):
    def test_valid(self):
        self.assertEqual(CONFIG.project, 8)

    def test_invalid(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / 'config.json'
            path.write_text('{"project_owner":"x", "project_number":0}', encoding='utf-8')
            with self.assertRaises((ValueError, KeyError)):
                load_config(path)

    def test_full_issue_identity(self):
        a = IssueRef(Repository.parse('a/one'), 1)
        b = IssueRef(Repository.parse('a/two'), 1)
        self.assertNotEqual(a, b)
        self.assertNotEqual(a.url, b.url)

    def test_job_v1_read_without_modification(self):
        fixture = Path(__file__).parent / 'fixtures/job-v1.json'
        with tempfile.TemporaryDirectory() as d:
            folder = Path(d) / 'job'
            folder.mkdir()
            data = fixture.read_bytes()
            (folder / 'job.json').write_bytes(data)
            self.assertEqual(read_v1_jobs(d)[0]['stage'], 'build')
            self.assertEqual((folder / 'job.json').read_bytes(), data)


class FakeRunner:
    def run(self, args, **kwargs):
        if args[0] == 'docker' or args[:3] == ['gh', 'auth', 'status'] or 'remote' in args:
            raise CommandError('unavailable')
        return 'ok'


class DoctorTests(unittest.TestCase):
    def test_docker_and_auth_and_missing_repositories(self):
        result = {x['check']: x['status'] for x in diagnose(CONFIG, FakeRunner())}
        self.assertEqual(result['Docker'], 'WARN')
        self.assertEqual(result['Docker Compose'], 'WARN')
        self.assertEqual(result['GitHub autenticación'], 'FAIL')
        self.assertEqual(result['GitHub Project'], 'SKIP')
        self.assertEqual(result['Ruta rockespier/Rtres'], 'FAIL')


def connection(nodes):
    return {'nodes': nodes, 'pageInfo': {'hasNextPage': False, 'endCursor': None}}


def field(name, value, key='name'):
    return {'field': {'name': name}, key: value}


def item(number=1, target='Rtres', status='Ready', repo='rockespier/R3-WordPress-Monitor'):
    return {'content': {'__typename': 'Issue', 'number': number, 'state': 'OPEN', 'repository': {'nameWithOwner': repo}},
            'fieldValues': connection([field('Status', status), field('Target Repository', target),
                                       {'field': {'name': 'Sprint'}, 'title': 'S1', 'iterationId': 's1'},
                                       field('Priority', 'P1'), field('Estimated Hours', 2, 'number')])}


class FakeGithub:
    def __init__(self):
        self.items = [item()]
        self.deps = []
        self.labels = [{'name': 'factory'}]
        self.calls = []
        self.mapping = [{'issue': 1, 'targetRepository': 'Rtres'}]

    def api(self, endpoint):
        self.calls.append(('GET', endpoint))
        body = json.dumps({'project': 8, 'tasks': self.mapping}).encode()
        return {'encoding': 'base64', 'content': base64.b64encode(body).decode()}

    def graphql(self, query, variables):
        self.calls.append(('query', query))
        if query.startswith('query Iterations'):
            c = connection([{'name': 'Sprint', 'configuration': {'iterations': [{'id': 's1', 'title': 'S1', 'startDate': '2026-01-01', 'duration': 14}], 'completedIterations': []}}])
            return {'user': {'projectV2': {'fields': c}}}
        if query.startswith('query Items'):
            return {'user': {'projectV2': {'items': connection(self.items)}}}
        if query.startswith('query Dependencies'):
            return {'repository': {'issue': {'blockedBy': connection(self.deps)}}}
        if query.startswith('query Issue'):
            return {'repository': {'issue': {'labels': connection(self.labels)}}}
        if query.startswith('query Gate'):
            return {'repository': {'issue': {'state': 'OPEN'}}}
        raise AssertionError(query)


class PlannerTests(unittest.TestCase):
    def setUp(self):
        self.gh = FakeGithub()

    def plan(self):
        with patch('v2.planner.read_v1_jobs', return_value=[]):
            return make_plan(self.gh, CONFIG, 8, 'current', date(2026, 1, 2))

    def test_pagination(self):
        calls = []
        def fetch(cursor):
            calls.append(cursor)
            return {'nodes': [cursor], 'pageInfo': {'hasNextPage': cursor is None, 'endCursor': 'next'}}
        self.assertEqual(list(pages(fetch)), [None, 'next'])
        self.assertEqual(calls, [None, 'next'])

    def test_pagination_invalid(self):
        with self.assertRaises(CommandError):
            list(pages(lambda _: {'nodes': [], 'pageInfo': {'hasNextPage': True, 'endCursor': None}}))

    def test_sprint_missing(self):
        with self.assertRaises(CommandError):
            current_sprint([], date.today())

    def test_unverifiable_capacity_and_approval(self):
        reasons = self.plan()['issues'][0]['reasons']
        self.assertTrue(any('Capacidad' in r for r in reasons))
        self.assertTrue(any('WPM-051' in r for r in reasons))
        self.assertIn('WPM-051: pendiente', reasons)

    def test_sprint_states_and_identifier(self):
        fields = [{'name': 'Sprint', 'configuration': {'iterations': [
            {'id': 'now', 'title': 'Now', 'startDate': '2026-01-02', 'duration': 2},
            {'id': 'next', 'title': 'Next', 'startDate': '2026-02-01', 'duration': 3}],
            'completedIterations': [{'id': 'old', 'title': 'Old', 'startDate': '2025-12-01', 'duration': 1}]}}]
        self.assertEqual([x['status'] for x in sprint_list(fields, date(2026, 1, 2))], ['pasado', 'actual', 'futuro'])
        self.assertEqual(sprint_list(fields, date(2026, 1, 2))[1]['endDate'], '2026-01-03')
        with self.assertRaisesRegex(CommandError, 'próximo: Next'):
            current_sprint(fields, date(2026, 1, 10))
        fields[0]['configuration']['iterations'][1]['startDate'] = '2026-01-02'
        with self.assertRaisesRegex(CommandError, 'múltiples'):
            current_sprint(fields, date(2026, 1, 2))
        with patch('v2.planner.read_v1_jobs', return_value=[]):
            self.assertEqual(make_plan(self.gh, CONFIG, 8, 's1', date(2026, 1, 2))['sprint'], 'S1')

    def test_sprint_metrics_and_dependencies(self):
        other = item(2)
        other['fieldValues']['nodes'][2]['iterationId'] = 'other'
        self.gh.items.append(other)
        self.gh.deps = [{'number': 9, 'state': 'CLOSED', 'repository': {'nameWithOwner': 'other/repo'}}]
        plan = self.plan()
        self.assertEqual((plan['total'], plan['sprint_total'], plan['outside_sprint'], plan['blocked']), (2, 1, 1, 1))
        self.assertEqual((plan['estimated_hours'], plan['sprint_hours'], plan['eligible_hours']), (4, 2, 0))
        self.assertEqual(plan['issues'][0]['dependencies']['status'], 'resueltas')
        self.assertTrue(plan['issues'][0]['dependencies']['issues'][0]['issue'].endswith('/other/repo/issues/9'))
        self.gh.deps = []
        self.assertEqual(self.plan()['issues'][0]['dependencies']['status'], 'sin_dependencias')

    def test_local_capacity_and_incomplete_jobs(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            config = root / 'config.json'
            config.write_text('{"concurrency": 3}')
            for index, stage in enumerate(['build', 'needs-human', 'merged']):
                folder = root / 'jobs' / str(index)
                folder.mkdir(parents=True)
                (folder / 'job.json').write_text(json.dumps({'issue': index + 1, 'issue_url': f'https://github.com/a/b/issues/{index + 1}', 'stage': stage}))
            capacity = local_capacity(root / 'jobs', config)
            self.assertEqual((capacity['active'], capacity['waiting'], capacity['finished']), (1, 1, 1))
            self.assertFalse(capacity['verified_global'])
            (root / 'jobs' / 'incomplete').mkdir()
            self.assertIsNone(local_capacity(root / 'jobs', config)['active'])

    def test_gate_closed_and_query_failure(self):
        original = self.gh.graphql
        def closed(query, variables):
            return {'repository': {'issue': {'state': 'CLOSED'}}} if query.startswith('query Gate') else original(query, variables)
        self.gh.graphql = closed
        self.assertEqual(self.plan()['approval']['status'], 'issue_cerrada_sin_aprobacion_valida')
        def failing(query, variables):
            if query.startswith('query Gate'):
                raise CommandError('No disponible')
            return original(query, variables)
        self.gh.graphql = failing
        self.assertEqual(self.plan()['approval']['status'], 'no_verificable')

    def test_dependencies_external_pending(self):
        self.gh.deps = [{'number': 3, 'state': 'OPEN', 'repository': {'nameWithOwner': 'other/repo'}}]
        self.assertTrue(any('Dependencias pendientes' in r for r in self.plan()['issues'][0]['reasons']))

    def test_mismatch_and_ready_missing(self):
        self.gh.items = [item(target='R3-WordPress-Monitor', status='')]
        reasons = self.plan()['issues'][0]['reasons']
        self.assertTrue(any('Target Repository' in r for r in reasons))
        self.assertTrue(any('Ready' in r for r in reasons))

    def test_both(self):
        self.gh.items = [item(target='Both')]
        self.gh.mapping[0]['targetRepository'] = 'Both'
        self.assertTrue(any('Both' in r for r in self.plan()['issues'][0]['reasons']))

    def test_no_write_operations(self):
        self.plan()
        self.assertTrue(all(kind in ('GET', 'query') for kind, _ in self.gh.calls))
        self.assertTrue(all('mutation' not in text for _, text in self.gh.calls))

    def test_equal_numbers_different_repositories(self):
        self.gh.items.append(item(repo='another/repository'))
        result = self.plan()
        self.assertEqual(result['total'], 2)
        self.assertNotEqual(result['issues'][0]['issue'], result['issues'][1]['issue'])
        outsider = next(i for i in result['issues'] if i['repository'] == 'another/repository')
        self.assertIn('Destino no permitido o sin mapa canónico', outsider['reasons'])

    def test_dependency_access_failure_blocks(self):
        original = self.gh.graphql
        def failing(query, variables):
            if query.startswith('query Dependencies'):
                raise CommandError('No disponible')
            return original(query, variables)
        self.gh.graphql = failing
        self.assertIn('Dependencias no verificables', self.plan()['issues'][0]['reasons'])

    def test_repo_access_failure(self):
        class NoRepoRunner:
            def run(self, args):
                raise CommandError('No disponible')
        with self.assertRaises(CommandError):
            GitHub(NoRepoRunner()).api('repos/no/existe')

    def test_graphql_error(self):
        class BadRunner:
            def run(self, args):
                return '{"errors":[{"message":"failed"}]}'
        with self.assertRaises(CommandError):
            GitHub(BadRunner()).graphql('query Test { viewer { login } }')


class CliTests(unittest.TestCase):
    def setUp(self):
        self.gh = FakeGithub()
        self.out, self.err = io.StringIO(), io.StringIO()

    def invoke(self, args):
        with patch('v2.planner.GitHub', return_value=self.gh), patch('v2.planner.load_config', return_value=CONFIG), redirect_stdout(self.out), redirect_stderr(self.err):
            try:
                return main(args)
            except SystemExit as exc:
                return exc.code

    def test_list_sprints_json(self):
        self.assertEqual(self.invoke(['--project', '8', '--list-sprints', '--json']), 0)
        self.assertEqual(json.loads(self.out.getvalue())['sprints'][0]['id'], 's1')
        self.assertTrue(all(kind == 'query' for kind, _ in self.gh.calls))
        self.out = io.StringIO()
        self.assertEqual(self.invoke(['--project', '8', '--list-sprints']), 0)
        self.assertIn('S1 | s1 | 2026-01-01 | 2026-01-14', self.out.getvalue())

    def test_select_current_name_and_id(self):
        for value in ('current', 'S1', 's1'):
            with self.subTest(value=value):
                self.out = io.StringIO()
                with patch('v2.planner.date') as fake_date:
                    fake_date.today.return_value = date(2026, 1, 2)
                    fake_date.fromisoformat.side_effect = date.fromisoformat
                    self.assertEqual(self.invoke(['--project', '8', '--sprint', value, '--json']), 0)
                self.assertEqual(json.loads(self.out.getvalue())['sprint_id'], 's1')

    def test_verbose_and_filters(self):
        sample = {'sprint': 'S1', 'sprint_id': 's1', 'total': 3, 'sprint_total': 2,
                  'outside_sprint': 1, 'eligible': 1, 'blocked': 1, 'distribution': {},
                  'estimated_hours': 3, 'sprint_hours': 2, 'eligible_hours': 1,
                  'blocking_reasons': {'blocked': 1}, 'capacity': {'missing': []}, 'unverifiable': [],
                  'issues': [{'issue': 'eligible', 'eligible': True, 'in_sprint': True},
                             {'issue': 'blocked', 'eligible': False, 'in_sprint': True},
                             {'issue': 'outside', 'eligible': False, 'in_sprint': False}]}
        from copy import deepcopy
        for option, expected in [('--eligible-only', ['eligible']), ('--blocked-only', ['blocked']), ('--verbose', ['eligible', 'blocked', 'outside'])]:
            with self.subTest(option=option), patch('v2.planner.make_plan', side_effect=lambda *a: deepcopy(sample)):
                self.out = io.StringIO()
                self.assertEqual(self.invoke(['--project', '8', '--sprint', 'S1', option, '--json']), 0)
                result = json.loads(self.out.getvalue())
                self.assertEqual([x['issue'] for x in result['issues']], expected)
                self.assertEqual(result['total'], 3)
        self.out = io.StringIO()
        with patch('v2.planner.make_plan', return_value=deepcopy(sample)):
            self.assertEqual(self.invoke(['--project', '8', '--sprint', 'S1', '--verbose']), 0)
        self.assertIn('"issue": "blocked"', self.out.getvalue())

    def test_invalid_combinations(self):
        for args in ([], ['--list-sprints', '--sprint', 'S1'], ['--list-sprints', '--verbose'],
                     ['--sprint', 'S1', '--blocked-only', '--eligible-only']):
            with self.subTest(args=args):
                self.assertEqual(self.invoke(['--project', '8'] + args), 2)
        self.assertEqual(self.gh.calls, [])

    def test_query_errors_fail_closed(self):
        with patch.object(self.gh, 'graphql', side_effect=CommandError('sin acceso')):
            self.assertEqual(self.invoke(['--project', '8', '--list-sprints', '--json']), 1)
        self.assertIn('error', json.loads(self.out.getvalue()))

    def test_github_commands_are_queries(self):
        class CaptureRunner:
            def __init__(self): self.commands = []
            def run(self, args):
                self.commands.append(args)
                return '{"data": {}}' if 'graphql' in args else '{}'
        runner = CaptureRunner()
        github = GitHub(runner)
        github.api('repos/a/b')
        github.graphql('query Read { viewer { login } }')
        self.assertEqual(runner.commands[0][:4], ['gh', 'api', '--method', 'GET'])
        self.assertTrue(any(x.startswith('query=query ') for x in runner.commands[1]))
        with self.assertRaises(ValueError):
            github.graphql('mutation Write { x }')
        self.assertEqual(len(runner.commands), 2)

    def test_entry_points_do_not_generate_bytecode(self):
        source = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as d:
            target = Path(d) / 'factory'
            shutil.copytree(source / 'v2', target / 'v2', ignore=shutil.ignore_patterns('__pycache__', '*.pyc'))
            (target / 'bin').mkdir()
            for name in ('doctor', 'plan'):
                shutil.copyfile(source / 'bin' / name, target / 'bin' / name)
                subprocess.run([sys.executable, str(target / 'bin' / name), '--help'], check=True, capture_output=True)
            self.assertEqual(list(target.rglob('*.pyc')), [])


if __name__ == '__main__':
    unittest.main()
