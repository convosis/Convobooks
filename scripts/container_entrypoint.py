import os
import subprocess
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
SETTINGS_MODULE = 'config.settings'
POSTGRES_MIGRATION_LOCK = 1129270854


def prepare_runtime_environment():
    project_root = str(PROJECT_ROOT)
    configured_settings = os.environ.get('DJANGO_SETTINGS_MODULE')
    if configured_settings and configured_settings != SETTINGS_MODULE:
        raise RuntimeError(
            'DJANGO_SETTINGS_MODULE must be config.settings for this image; '
            f'got {configured_settings!r}.'
        )

    os.environ['DJANGO_SETTINGS_MODULE'] = SETTINGS_MODULE
    python_paths = os.environ.get('PYTHONPATH', '').split(os.pathsep)
    normalized_paths = {
        os.path.normcase(os.path.abspath(path))
        for path in python_paths
        if path
    }
    if os.path.normcase(project_root) not in normalized_paths:
        os.environ['PYTHONPATH'] = os.pathsep.join(
            [project_root, *[path for path in python_paths if path]]
        )
    if project_root not in sys.path:
        sys.path.insert(0, project_root)
    os.chdir(project_root)


def is_celery_worker_or_beat(command):
    arguments = [Path(argument).name.lower() for argument in command]
    return 'celery' in arguments and (
        'worker' in arguments or 'beat' in arguments
    )


def is_migration_command(command):
    arguments = [Path(argument).name.lower() for argument in command]
    return any(
        argument == 'manage.py'
        and index + 1 < len(arguments)
        and arguments[index + 1] == 'migrate'
        for index, argument in enumerate(arguments)
    )


def should_run_startup_migrations(command):
    configured = os.environ.get('RUN_MIGRATIONS')
    if configured is not None:
        normalized = configured.strip().lower()
        if normalized in {'1', 'true', 'yes'}:
            if is_celery_worker_or_beat(command):
                raise RuntimeError(
                    'Celery worker and Beat containers must not run startup '
                    'migrations; use an explicit manage.py migrate task.'
                )
            return True
        if normalized in {'0', 'false', 'no'}:
            return False
        raise RuntimeError('RUN_MIGRATIONS must be a boolean value.')
    return not is_celery_worker_or_beat(command)


def run_locked_migration(command):
    from django.db import connection

    locked = connection.vendor == 'postgresql'
    with connection.cursor() as cursor:
        if locked:
            cursor.execute('SELECT pg_advisory_lock(%s)', [POSTGRES_MIGRATION_LOCK])
        try:
            if command:
                result = subprocess.run(command, check=False, env=os.environ.copy())
            else:
                result = subprocess.run(
                    [sys.executable, 'manage.py', 'migrate', '--noinput'],
                    check=False,
                    env=os.environ.copy(),
                )
            if result.returncode:
                raise SystemExit(result.returncode)
        finally:
            if locked:
                cursor.execute(
                    'SELECT pg_advisory_unlock(%s)',
                    [POSTGRES_MIGRATION_LOCK],
                )
    connection.close()


def main():
    command = sys.argv[1:]
    if not command:
        raise SystemExit('Container command is required.')

    try:
        prepare_runtime_environment()
    except RuntimeError as error:
        print(f'Container configuration error: {error}', file=sys.stderr, flush=True)
        raise SystemExit(2) from error

    print(
        'Container startup: '
        f'command={Path(command[0]).name} '
        f'project_root={PROJECT_ROOT} '
        f'django_settings={SETTINGS_MODULE}',
        flush=True,
    )
    try:
        import django

        django.setup()
    except Exception:
        print(
            'Django initialization failed; traceback follows. '
            'Check that the image contains the project package and that '
            'DJANGO_SETTINGS_MODULE is correct.',
            file=sys.stderr,
            flush=True,
        )
        raise

    print('Django initialization completed.', flush=True)
    try:
        if is_migration_command(command):
            print('Running the requested database migration under the migration lock.', flush=True)
            run_locked_migration(command)
            return
        if should_run_startup_migrations(command):
            print('Running startup database migrations under the migration lock.', flush=True)
            run_locked_migration([])
        elif is_celery_worker_or_beat(command):
            print('Skipping startup migrations for this Celery service.', flush=True)
        else:
            print('Startup database migrations are disabled by RUN_MIGRATIONS.', flush=True)
    except RuntimeError as error:
        print(f'Container configuration error: {error}', file=sys.stderr, flush=True)
        raise SystemExit(2) from error

    if os.name == 'nt':
        try:
            result = subprocess.run(command, check=False, env=os.environ.copy())
        except OSError:
            print(
                f'Unable to start container command {Path(command[0]).name!r}.',
                file=sys.stderr,
                flush=True,
            )
            raise
        raise SystemExit(result.returncode)

    try:
        os.execvp(command[0], command)
    except OSError:
        print(
            f'Unable to start container command {Path(command[0]).name!r}.',
            file=sys.stderr,
            flush=True,
        )
        raise


if __name__ == '__main__':
    main()
