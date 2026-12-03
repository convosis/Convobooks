import os
import subprocess
import sys

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

POSTGRES_MIGRATION_LOCK = 1129270854


def main():
    import django

    django.setup()

    from django.db import connection

    command = sys.argv[1:]
    if not command:
        raise SystemExit('Container command is required.')

    locked = connection.vendor == 'postgresql'
    with connection.cursor() as cursor:
        if locked:
            cursor.execute('SELECT pg_advisory_lock(%s)', [POSTGRES_MIGRATION_LOCK])
        try:
            subprocess.run(
                [sys.executable, 'manage.py', 'migrate', '--noinput'],
                check=True,
                env=os.environ.copy(),
            )
        finally:
            if locked:
                cursor.execute(
                    'SELECT pg_advisory_unlock(%s)',
                    [POSTGRES_MIGRATION_LOCK],
                )

    connection.close()
    os.execvp(command[0], command)


if __name__ == '__main__':
    main()
