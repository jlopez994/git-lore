'use strict';
// node --test test/  · zed/lore.sh, launched exactly as zed/tasks.json does (git alias + ~/.config/zed-lore)
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zed-lore-'));
const home = path.join(tmp, 'home');
fs.mkdirSync(path.join(home, '.config', 'zed-lore'), { recursive: true });
fs.copyFileSync(path.join(__dirname, '..', 'zed', 'lore.sh'), path.join(home, '.config', 'zed-lore', 'lore.sh'));
fs.chmodSync(path.join(home, '.config', 'zed-lore', 'lore.sh'), 0o755);
const tareas = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'zed', 'tasks.json'), 'utf8'));
const alias = tareas[0].args[1];

const env = { ...process.env, HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Ana', GIT_AUTHOR_EMAIL: 'a@example.com',
  GIT_COMMITTER_NAME: 'Ana', GIT_COMMITTER_EMAIL: 'a@example.com' };
const en = (dir) => (...args) => cp.execFileSync('git', args, { cwd: dir, env, encoding: 'utf8' }).trim();
const servidor = path.join(tmp, 'servidor.git');
const otro = path.join(tmp, 'otro');
const repo = path.join(tmp, 'repo');
const gitO = en(otro);
const git = en(repo);
const escribir = (dir, f, t) => fs.writeFileSync(path.join(dir, f), t);

// like Zed: the task's args, with the variable already substituted, and the answers typed in the terminal
function lore(accion, objetivo, respuestas = '') {
  const r = cp.spawnSync('git', ['-c', alias, 'lore', accion, objetivo], { cwd: repo, env, input: respuestas, encoding: 'utf8' });
  return { ok: r.status === 0, salida: r.stdout + r.stderr };
}

en(tmp)('init', '-q', '--bare', '-b', 'main', servidor);
en(tmp)('clone', '-q', servidor, otro);
escribir(otro, 'a.txt', 'uno\ndos\ntres\n');
gitO('add', '.'); gitO('commit', '-qm', 'inicio'); gitO('push', '-q', 'origin', 'main');
gitO('switch', '-qc', 'feature'); escribir(otro, 'a.txt', 'UNO\ndos\ntres\n'); gitO('commit', '-qam', 'feature');
gitO('push', '-q', 'origin', 'feature');
gitO('switch', '-qc', 'deploy/prod', 'main'); escribir(otro, 'b.txt', 'b\n'); gitO('add', '.'); gitO('commit', '-qm', 'prod');
gitO('push', '-q', 'origin', 'deploy/prod');
en(tmp)('clone', '-q', servidor, repo);

test('every task points at an action the script knows', () => {
  // Zed may pass args unquoted: PowerShell would split one with spaces
  const acciones = fs.readFileSync(path.join(home, '.config', 'zed-lore', 'lore.sh'), 'utf8');
  for (const t of tareas) {
    assert.deepStrictEqual(t.tags, ['git-command']);
    for (const arg of t.args) { assert.doesNotMatch(arg, /\s/, `${t.label}: ${arg}`); }
    assert.match(acciones, new RegExp(`^  ${t.args[3]}\\)`, 'm'), t.label);
  }
});

test('checkout of a remote branch creates the local one tracking it, in short and full ref form', () => {
  assert.ok(lore('checkout', 'origin/feature').ok);
  assert.strictEqual(git('rev-parse', '--abbrev-ref', 'HEAD'), 'feature');
  assert.strictEqual(git('rev-parse', '--abbrev-ref', 'feature@{upstream}'), 'origin/feature');
  assert.ok(lore('checkout', 'refs/remotes/origin/deploy/prod').ok);
  assert.strictEqual(git('rev-parse', '--abbrev-ref', 'deploy/prod@{upstream}'), 'origin/deploy/prod');
  assert.ok(lore('checkout', 'main').ok);
  assert.strictEqual(git('rev-parse', '--abbrev-ref', 'HEAD'), 'main');
});

test('checkout of another remote\'s branch switches to the local one and fast-forwards it', () => {
  const upstream = path.join(tmp, 'upstream.git');
  en(tmp)('clone', '-q', '--bare', servidor, upstream);
  git('remote', 'add', 'upstream', upstream);
  git('fetch', '-q', 'upstream');
  const formador = path.join(tmp, 'formador');
  en(tmp)('clone', '-q', upstream, formador);
  const gitF = en(formador);
  escribir(formador, 'e.txt', 'e\n'); gitF('add', '.'); gitF('commit', '-qm', 'del formador'); gitF('push', '-q', 'origin', 'main');
  try {
    git('switch', '-q', 'feature');
    const r = lore('checkout', 'upstream/main');
    assert.ok(r.ok, r.salida);
    assert.strictEqual(git('rev-parse', '--abbrev-ref', 'HEAD'), 'main');
    assert.strictEqual(git('rev-parse', 'HEAD'), gitF('rev-parse', 'HEAD'));
    assert.strictEqual(git('rev-parse', '--abbrev-ref', 'main@{upstream}'), 'origin/main');
    escribir(repo, 'f.txt', 'mío\n'); git('add', '.'); git('commit', '-qm', 'mío');
    escribir(formador, 'g.txt', 'g\n'); gitF('add', '.'); gitF('commit', '-qm', 'otro del formador'); gitF('push', '-q', 'origin', 'main');
    const local = git('rev-parse', 'HEAD');
    const d = lore('checkout', 'upstream/main');
    assert.ok(d.ok, d.salida);
    assert.match(d.salida, /have diverged: left as is/);
    assert.strictEqual(git('rev-parse', 'HEAD'), local);
  } finally {
    git('switch', '-qf', 'main');
    git('reset', '-q', '--hard', 'origin/main');
    git('remote', 'remove', 'upstream');
  }
});

test('origin/HEAD resolves to the branch it points at', () => {
  const r = lore('checkout', 'origin/HEAD');
  assert.ok(r.ok, r.salida);
  assert.strictEqual(git('symbolic-ref', 'refs/remotes/origin/HEAD'), 'refs/remotes/origin/main');
  assert.strictEqual(git('rev-parse', '--abbrev-ref', 'HEAD'), 'main');
});

test('checkout blocked by local changes stashes them, switches and applies them again', () => {
  escribir(repo, 'a.txt', 'uno\ndos\nTRES\n');
  assert.ok(!lore('checkout', 'feature', 'n\n').ok);
  assert.strictEqual(git('rev-parse', '--abbrev-ref', 'HEAD'), 'main');
  const r = lore('checkout', 'feature', 'y\n');
  assert.ok(r.ok, r.salida);
  assert.strictEqual(git('rev-parse', '--abbrev-ref', 'HEAD'), 'feature');
  assert.strictEqual(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8'), 'UNO\ndos\nTRES\n');
  assert.strictEqual(git('stash', 'list'), '');
  git('checkout', '-q', '--', 'a.txt');
  git('switch', '-q', 'main');
});

test('fetch into a local branch fast-forwards it without switching', () => {
  gitO('switch', '-q', 'feature'); escribir(otro, 'c.txt', 'c\n'); gitO('add', '.'); gitO('commit', '-qm', 'más'); gitO('push', '-q', 'origin', 'feature');
  const r = lore('fetch', 'feature');
  assert.ok(r.ok, r.salida);
  assert.strictEqual(git('rev-parse', 'feature'), gitO('rev-parse', 'HEAD'));
  assert.strictEqual(git('rev-parse', '--abbrev-ref', 'HEAD'), 'main');
  assert.match(lore('fetch', 'main').salida, /current branch: use Pull/);
});

test('delete refuses origin/HEAD instead of deleting the default branch on the server', () => {
  const r = lore('borrar', 'origin/HEAD', 'y\n');
  assert.ok(!r.ok);
  assert.match(r.salida, /is a pointer to origin\/main, not a branch/);
  assert.ok(en(tmp)('--git-dir', servidor, 'rev-parse', '--verify', 'refs/heads/main'));
});

test('merge takes the branch, not a tag with the same name', () => {
  git('switch', '-qc', 'base', 'main');
  git('tag', 'feature', 'main');
  assert.ok(lore('merge', 'refs/heads/feature').ok);
  assert.strictEqual(git('rev-parse', 'HEAD'), git('rev-parse', 'refs/heads/feature'));
  git('tag', '-d', 'feature');
  git('switch', '-q', 'main');
  git('branch', '-qD', 'base');
});

test('delete keeps an unmerged branch unless confirmed', () => {
  git('branch', 'suelta', 'feature');
  assert.ok(!lore('borrar', 'suelta', 'n\n').ok);
  assert.ok(git('branch', '--list', 'suelta'));
  assert.ok(lore('borrar', 'suelta', 'y\n').ok);
  git('branch', '-q', 'publicada', 'origin/feature'); git('branch', '-q', '-u', 'origin/main', 'publicada');
  git('switch', '-qc', 'fusion', 'feature');
  assert.ok(lore('borrar', 'publicada', 'y\n').ok, 'merged into HEAD but not into its upstream still offers -D');
  git('switch', '-q', 'main'); git('branch', '-qD', 'fusion');
  assert.strictEqual(git('branch', '--list', 'suelta'), '');
});

test('new branch at a commit, and reset with its undo hint', () => {
  const inicio = git('rev-parse', 'main');
  assert.ok(lore('rama', inicio, 'otra\n').ok);
  assert.strictEqual(git('rev-parse', '--abbrev-ref', 'HEAD'), 'otra');
  escribir(repo, 'd.txt', 'd\n'); git('add', '.'); git('commit', '-qm', 'd');
  const r = lore('reset', inicio, 's\n');
  assert.ok(r.ok, r.salida);
  assert.strictEqual(git('rev-parse', 'HEAD'), inicio);
  assert.match(r.salida, /To undo it: git reset --soft [0-9a-f]+/);
  assert.strictEqual(git('diff', '--cached', '--name-only'), 'd.txt');
});
