#!/usr/bin/env node

/**
 * BuggyBooks k6 Cross-Platform Test Runner
 *
 * Automatically detects k6 in system PATH or performance/bin/, or downloads the standalone
 * binary without requiring admin permissions or package managers.
 */

const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const isWindows = process.platform === 'win32';
const rootDir = fs.existsSync(path.resolve(__dirname, '..', 'package.json'))
  ? path.resolve(__dirname, '..')
  : __dirname;
const binDir = path.resolve(rootDir, 'bin');
const localBinary = path.join(binDir, isWindows ? 'k6.exe' : 'k6');

function isCommandAvailable(cmd) {
  try {
    const res = spawnSync(cmd, ['version'], { stdio: 'ignore' });
    return res.status === 0;
  } catch {
    return false;
  }
}

function ensureDirectoryExists(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/** curl is `curl.exe` on Windows (to skip the PowerShell alias) and plain `curl` elsewhere. */
function curlCommand(platform = process.platform) {
  return platform === 'win32' ? 'curl.exe' : 'curl';
}

/**
 * The Linux tarball holds k6-<version>-linux-amd64/k6. Strip that top folder so the binary
 * lands at bin/k6, where resolveK6Executable() looks for it.
 */
function tarExtractArgs(archivePath, targetDir) {
  return ['-xzf', archivePath, '-C', targetDir, '--strip-components=1'];
}

function extractZip(zipPath, targetDir) {
  if (isWindows) {
    const psCmd = `Expand-Archive -Path "${zipPath}" -DestinationPath "${targetDir}" -Force; Get-ChildItem -Path "${targetDir}" -Recurse -Filter "k6.exe" | Select-Object -First 1 | ForEach-Object { Copy-Item $_.FullName -Destination "${localBinary}" -Force }`;
    spawnSync('powershell', ['-NoProfile', '-Command', psCmd], { stdio: 'inherit' });
  } else {
    spawnSync('tar', tarExtractArgs(zipPath, targetDir), { stdio: 'inherit' });
  }
}

function resolveK6Executable() {
  if (isCommandAvailable('k6')) {
    return 'k6';
  }

  if (fs.existsSync(localBinary)) {
    return localBinary;
  }

  console.log('⚡ k6 not found in PATH. Provisioning portable k6 binary into performance/bin/...');
  ensureDirectoryExists(binDir);

  const version = 'v2.2.0';
  const zipPath = path.join(binDir, 'k6.zip');

  if (!fs.existsSync(zipPath)) {
    const downloadUrl = isWindows
      ? `https://github.com/grafana/k6/releases/download/${version}/k6-${version}-windows-amd64.zip`
      : `https://github.com/grafana/k6/releases/download/${version}/k6-${version}-linux-amd64.tar.gz`;

    console.log(`📥 Downloading k6 binary via curl: ${downloadUrl}`);
    const curlRes = spawnSync(curlCommand(), ['-L', '-o', zipPath, downloadUrl], {
      stdio: 'inherit'
    });
    if (curlRes.status !== 0) {
      throw new Error(`Failed to download k6 archive via curl: status ${curlRes.status}`);
    }
  }

  console.log(`📦 Extracting k6 archive...`);
  extractZip(zipPath, binDir);

  if (fs.existsSync(localBinary)) {
    if (!isWindows) {
      fs.chmodSync(localBinary, '755');
    }
    console.log(`✅ k6 binary provisioned successfully at ${localBinary}`);
    return localBinary;
  }

  throw new Error('Could not locate extracted k6 executable in ' + binDir);
}

/**
 * Environment for the k6 child process. Turns on the k6 web dashboard export
 * (Sprint 11.1, US-AF-1115) so every run leaves reports/k6-dashboard-<scenario>.html.
 * The dashboard's HTTP server stays off (port -1); set K6_WEB_DASHBOARD=false to skip it.
 */
function buildK6Env(k6Args, env = process.env, baseDir = rootDir) {
  const childEnv = Object.assign({}, env);
  if (k6Args[0] !== 'run' || String(env.K6_WEB_DASHBOARD).toLowerCase() === 'false') {
    return childEnv;
  }
  const script = k6Args.slice(1).find((arg) => arg.endsWith('.js'));
  if (!script) return childEnv;
  const scenario = path.basename(script, '.js');
  childEnv.K6_WEB_DASHBOARD = 'true';
  if (!env.K6_WEB_DASHBOARD_PORT) childEnv.K6_WEB_DASHBOARD_PORT = '-1';
  // The default 10s aggregation period skips the report for a 10s smoke run.
  if (!env.K6_WEB_DASHBOARD_PERIOD) childEnv.K6_WEB_DASHBOARD_PERIOD = '2s';
  if (!env.K6_WEB_DASHBOARD_EXPORT) {
    childEnv.K6_WEB_DASHBOARD_EXPORT = path.join(
      baseDir,
      'reports',
      `k6-dashboard-${scenario}.html`
    );
  }
  ensureDirectoryExists(path.dirname(path.resolve(baseDir, childEnv.K6_WEB_DASHBOARD_EXPORT)));
  return childEnv;
}

function main() {
  const args = process.argv.slice(2);
  let k6Executable;

  try {
    k6Executable = resolveK6Executable();
  } catch (err) {
    console.error('⚠️  Failed to resolve k6 binary:', err.message);
    process.exit(1);
  }

  const isDirectCmd =
    args.length > 0 && ['version', '--version', '-v', '--help', '-h'].includes(args[0]);
  const k6Args = isDirectCmd || (args.length > 0 && args[0] === 'run') ? args : ['run', ...args];

  console.log(`🚀 Executing: ${k6Executable} ${k6Args.join(' ')}`);
  const child = spawn(k6Executable, k6Args, {
    stdio: 'inherit',
    shell: false,
    env: buildK6Env(k6Args)
  });

  child.on('exit', (code) => {
    process.exit(code || 0);
  });
}

if (require.main === module) {
  main();
}

module.exports = { buildK6Env, curlCommand, tarExtractArgs };
