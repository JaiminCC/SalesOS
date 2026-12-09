import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const compose = readFileSync(resolve(root, 'infra/docker-compose.prod.yml'), 'utf8');
const acceptance = readFileSync(resolve(root, 'infra/docker-compose.acceptance.yml'), 'utf8');
const errors = [];
function unpublished(file, text) {
  const services = text.split(new RegExp(`\\n(?= {2}[a-z]+:)`));
  for (const name of ['postgres', 'redis']) {
    const block = services.find((part) => part.startsWith(`  ${name}:`));
    if (!block) errors.push(`${file} ${name} service missing`);
    else if (/^\s+ports:/m.test(block)) errors.push(`${file} ${name} publishes a port`);
  }
}
unpublished('prod', compose);
unpublished('acceptance', acceptance);
if (!/127\.0\.0\.1:18080:80/.test(acceptance)) errors.push('acceptance ingress is not loopback-only');
if (!compose.includes('healthcheck:')) errors.push('healthcheck missing');
if (!compose.includes('mem_limit:')) errors.push('memory limit missing');
if (!compose.includes('caddy:2.8.4-alpine')) errors.push('proxy image is not pinned');
if (!compose.includes('user: "node"')) errors.push('application user is not node');
for (const file of ['infra/Dockerfile.api', 'infra/Dockerfile.worker', 'infra/Dockerfile.web', 'infra/Caddyfile', 'infra/Caddyfile.local']) {
  const text = readFileSync(resolve(root, file), 'utf8');
  if (/password\s*=\s*['"][^'"]+['"]/i.test(text)) errors.push(`${file} contains a password literal`);
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('PASS deployment configuration: database and redis stay unpublished, images are pinned, containers run as node');
