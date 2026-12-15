#!/usr/bin/env node
/**
 * Tiny TCP forwarder for in-cluster Playwright shards (Sprint 12.3, US-AF-1232).
 *
 * The suite's DOCKER mode expects BuggyBooks on localhost:5173 (frontend) and localhost:4000
 * (API), and the published frontend image calls the API at localhost:4000 from the browser.
 * Running this next to the tests forwards both ports to the shard's own BuggyBooks release,
 * so the tests run unchanged and every shard has an isolated backend, like the DOCKER nightly.
 *
 *   node port-proxy.js 4000=buggybooks-0-backend:4000 5173=buggybooks-0-frontend:80
 */
const net = require('net');

const routes = process.argv.slice(2).map((spec) => {
  const match = /^(\d+)=([A-Za-z0-9.-]+):(\d+)$/.exec(spec);
  if (!match) {
    console.error(`Bad route "${spec}". Use <localPort>=<host>:<port>.`);
    process.exit(2);
  }
  return { listen: Number(match[1]), host: match[2], port: Number(match[3]) };
});

if (routes.length === 0) {
  console.error('Usage: port-proxy.js <localPort>=<host>:<port> [...]');
  process.exit(2);
}

for (const route of routes) {
  net
    .createServer((client) => {
      const upstream = net.connect(route.port, route.host);
      client.pipe(upstream).pipe(client);
      const close = () => {
        client.destroy();
        upstream.destroy();
      };
      client.on('error', close);
      upstream.on('error', close);
    })
    .listen(route.listen, '127.0.0.1', () => {
      console.log(`Forwarding 127.0.0.1:${route.listen} -> ${route.host}:${route.port}`);
    });
}

process.on('SIGTERM', () => process.exit(0));
