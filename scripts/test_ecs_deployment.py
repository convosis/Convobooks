import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch


PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENTRYPOINT = PROJECT_ROOT / 'scripts' / 'container_entrypoint.py'
sys.path.insert(0, str(PROJECT_ROOT / 'scripts'))
from container_entrypoint import should_run_startup_migrations


class ContainerEntrypointTests(unittest.TestCase):
    def setUp(self):
        self.working_directory = tempfile.TemporaryDirectory()
        self.environment = os.environ.copy()
        self.environment.pop('DJANGO_SETTINGS_MODULE', None)
        self.environment['DJANGO_DEBUG'] = '1'
        self.environment['DATABASE_URL'] = (
            'postgresql://test:test@127.0.0.1:1/test'
        )
        self.environment['PYTHONPATH'] = self.working_directory.name
        self.environment['RUN_MIGRATIONS'] = '0'

    def tearDown(self):
        self.working_directory.cleanup()

    def run_entrypoint(self, command, **environment):
        env = self.environment.copy()
        env.update(environment)
        return subprocess.run(
            [sys.executable, str(ENTRYPOINT), *command],
            cwd=self.working_directory.name,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )

    def test_imports_project_from_non_project_working_directory(self):
        result = self.run_entrypoint([
            sys.executable,
            'manage.py',
            'check',
        ])

        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Django initialization completed.', result.stdout)
        self.assertIn('Startup database migrations are disabled', result.stdout)
        self.assertIn('System check identified no issues', result.stdout)

    def test_celery_worker_and_beat_skip_default_startup_migrations(self):
        with patch.dict(os.environ):
            os.environ.pop('RUN_MIGRATIONS', None)
            self.assertFalse(should_run_startup_migrations([
                'celery', '-A', 'config.celery:app', 'worker',
            ]))
            self.assertFalse(should_run_startup_migrations([
                'celery', '-A', 'config.celery:app', 'beat',
            ]))
            self.assertTrue(should_run_startup_migrations([
                'gunicorn', 'config.wsgi:application',
            ]))

    def test_explicit_migration_setting_overrides_service_default(self):
        with patch.dict(os.environ, {'RUN_MIGRATIONS': 'true'}):
            with self.assertRaisesRegex(RuntimeError, 'must not run startup migrations'):
                should_run_startup_migrations([
                    'celery', '-A', 'config.celery:app', 'worker',
                ])
            self.assertTrue(should_run_startup_migrations([
                'gunicorn', 'config.wsgi:application',
            ]))
        with patch.dict(os.environ, {'RUN_MIGRATIONS': 'false'}):
            self.assertFalse(should_run_startup_migrations([
                'gunicorn', 'config.wsgi:application',
            ]))

    def test_rejects_stale_django_settings_override(self):
        result = self.run_entrypoint(
            [sys.executable, '-c', 'print("should not execute")'],
            DJANGO_SETTINGS_MODULE='missing.settings',
        )

        self.assertEqual(result.returncode, 2)
        self.assertIn('DJANGO_SETTINGS_MODULE must be config.settings', result.stderr)
        self.assertNotIn('should not execute', result.stdout)

    def test_child_command_failure_propagates_exit_code(self):
        result = self.run_entrypoint([
            sys.executable,
            'manage.py',
            'not-a-real-management-command',
        ])

        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Unknown command', result.stderr)


class MigrationFlagTests(unittest.TestCase):
    def test_rejects_invalid_migration_setting(self):
        with patch.dict(os.environ, {'RUN_MIGRATIONS': 'sometimes'}):
            with self.assertRaisesRegex(RuntimeError, 'RUN_MIGRATIONS'):
                should_run_startup_migrations([
                    'gunicorn', 'config.wsgi:application',
                ])


if __name__ == '__main__':
    unittest.main()