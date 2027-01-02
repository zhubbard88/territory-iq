import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const port = process.env.PORT || '8080';
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
const standaloneDir = path.resolve('.next/standalone');
const standaloneServer = path.join(standaloneDir, 'server.js');

console.log(`TerritoryIQ listening on http://localhost:${port}`);

const child = existsSync(standaloneServer)
  ? spawn(process.execPath, [standaloneServer], {
      cwd: standaloneDir,
      stdio: 'inherit',
      env: { ...process.env, PORT: port, HOSTNAME: host },
    })
  : spawn(
      process.execPath,
      ['./node_modules/next/dist/bin/next', 'start', '-H', host, '-p', port],
      { stdio: 'inherit', env: process.env }
    );

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
