# Contabo deployment

The target host is a self-hosted Ubuntu VPS. `infra/docker-compose.prod.yml` is the deployment definition. It was not applied to a Contabo server. DNS, TLS certificates, host firewall rules, and the production secret file require authorization before any start.

Local images `salesos-api:sprint141`, `salesos-worker:sprint141`, and `salesos-web:sprint141` were built and booted only in the isolated project `salesos-sprint141`. Public TLS is unverified. The local probe used HTTP on `127.0.0.1:18080` after internal HTTPS failed. That local proxy is not the production Caddyfile.

Do not publish PostgreSQL or Redis. Do not use the local drill password, the acceptance secrets, or the CI fixture keys on that host. Do not treat the local fixture restore as an off-host backup.
