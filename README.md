# ConvosisBooks

A financial operating system and accounting web application built with Django, featuring glassmorphism design aesthetics and ConvoBooks-style item management.

## Stack migration foundation

The backend targets Python 3.12 and Django 5.2 LTS. The existing Django-served
JavaScript application and its API routes remain active while the React 19 and
DRF migrations proceed incrementally. A minimal React entry point is built to
`/static/books/react/`; existing screens are not replaced by this foundation.

The container stack uses PostgreSQL 17, Redis, Celery, Gunicorn, and Nginx:

1. Copy `.env.example` to `.env` and replace its local-only values.
2. Run `docker compose up --build`.
3. Open `http://localhost/`. The React foundation is available at
   `/static/books/react/index.html`.

The existing Render deployment remains unchanged. The Docker Compose stack is
the initial deployment path for the requested Nginx/PostgreSQL/Redis services.

## Django and ECS container startup

The Django package is `config`; container images use
`DJANGO_SETTINGS_MODULE=config.settings` and `PYTHONPATH=/app`. The container
entrypoint resolves the project root from its own location, so ECS
`workingDirectory` overrides cannot hide the project package. A conflicting
`DJANGO_SETTINGS_MODULE` fails with a clear startup error.

The entrypoint initializes Django before launching the service. Web containers
retain the advisory-lock-protected startup migration by default. Celery worker
and Beat commands skip startup migrations; `RUN_MIGRATIONS` can explicitly
enable or disable web startup migration (`1`/`0`). An explicit
`python manage.py migrate --noinput` command runs once under the same advisory
lock. Docker Compose uses a one-shot `migrate` service before web and worker.

Use these container commands in ECS task definitions:

```text
Web:    gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers 2 --threads 2 --timeout 120 --graceful-timeout 30 --keep-alive 5 --access-logfile - --error-logfile -
Worker: celery -A config.celery:app worker --loglevel=info
Beat:   celery -A config.celery:app beat --loglevel=info
```

Beat is only needed when the deployment has a configured schedule. For a
controlled one-off migration, run an ECS task from the newly registered worker
task-definition revision and override its container command to
`python manage.py migrate --noinput`; wait for that task to exit successfully
before updating the web service. The build outputs digest-pinned image
definitions for the existing `web` and `worker` container names.

Set `DJANGO_DEBUG=0`, `DJANGO_SETTINGS_MODULE=config.settings`,
`DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, and
`DJANGO_CSRF_TRUSTED_ORIGINS` on ECS. Supply PostgreSQL through `DATABASE_URL`
(or the supported `POSTGRES_*` variables) and Redis through `REDIS_URL`;
`CELERY_BROKER_URL` and `CELERY_RESULT_BACKEND` may override the Redis
defaults. Keep secret values in the ECS secret store, not task-definition
plaintext environment fields. The image health check uses `/health/`.

# Convobooks


