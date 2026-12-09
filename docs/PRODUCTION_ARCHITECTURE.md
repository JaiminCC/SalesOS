# Production architecture

The production Compose file is `infra/docker-compose.prod.yml`. PostgreSQL and Redis have no published ports. Redis requires `REDIS_PASSWORD`. API, worker, and web images are built from `infra/Dockerfile.api`, `infra/Dockerfile.worker`, and `infra/Dockerfile.web` as user `node`, with memory limits and health checks. Caddy 2.8.4 terminates TLS for `$SALESOS_PUBLIC_HOST`, redirects HTTP to HTTPS, and sets HSTS, `nosniff`, `no-referrer`, and `DENY` framing.

`node scripts/validate-deployment.mjs` checks that database and Redis stay unpublished. This run did not build the images and did not start the stack. That is a configuration check, not a production boot.
