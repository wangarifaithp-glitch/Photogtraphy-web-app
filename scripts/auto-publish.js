const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const pendingPaths = new Set();
let debounceTimer;
let publishing = false;

function runGit(args) {
  const result = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    const output = (result.stderr || result.stdout || '').trim();
    throw new Error(output || `git ${args[0]} failed with exit code ${result.status}`);
  }

  return result.stdout.trim();
}

function isIgnored(relativePath) {
  const result = spawnSync('git', ['check-ignore', '-q', '--', relativePath], {
    cwd: root,
    stdio: 'ignore'
  });

  if (result.error) {
    throw result.error;
  }
  if (result.status === 0) {
    return true;
  }
  if (result.status === 1) {
    return false;
  }

  throw new Error(`git check-ignore failed with exit code ${result.status}`);
}

function isGitMetadata(relativePath) {
  const firstPathPart = relativePath.split(/[\\/]/, 1)[0];
  return firstPathPart === '.git';
}

function schedulePublish(relativePath) {
  const normalizedPath = path.normalize(relativePath);
  if (!normalizedPath || normalizedPath === '.' || isGitMetadata(normalizedPath) || isIgnored(normalizedPath)) {
    return;
  }

  pendingPaths.add(normalizedPath);
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(publishChanges, 2000);
}

function publishChanges() {
  if (publishing || pendingPaths.size === 0) {
    return;
  }

  publishing = true;
  const changedPaths = Array.from(pendingPaths);
  pendingPaths.clear();

  try {
    runGit(['add', '-A', '--', ...changedPaths]);
    runGit([
      'commit',
      '--only',
      '-m',
      `auto: publish ${new Date().toISOString()}`,
      '--',
      ...changedPaths
    ]);
    runGit(['push', 'origin', 'HEAD']);
    console.log(`Published ${changedPaths.length} changed path(s) to GitHub.`);
  } catch (error) {
    console.error(`Automatic publishing failed: ${error.message}`);
    console.error('The changes are still in your working tree or local commit; resolve the issue and make another edit to retry.');
  } finally {
    publishing = false;
    if (pendingPaths.size > 0) {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(publishChanges, 2000);
    }
  }
}

try {
  fs.watch(root, { recursive: true }, (_eventType, filename) => {
    if (filename) {
      schedulePublish(filename.toString());
    }
  });
  console.log('Watching for changes. Saves are committed and pushed after two seconds of inactivity. Press Ctrl+C to stop.');
} catch (error) {
  console.error(`Could not watch the project files: ${error.message}`);
  process.exitCode = 1;
}
