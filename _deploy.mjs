import fs from 'node:fs';
import path from 'node:path';

const TOKEN = process.env.GITHUB_TOKEN;
const OWNER = process.env.GH_OWNER;
const REPO = process.env.GH_REPO;
const ROOT = process.env.SRC_DIR;

if (!TOKEN || !OWNER || !REPO || !ROOT) {
  console.error('missing env');
  process.exit(1);
}

const API = 'https://api.github.com';
const headers = {
  authorization: `Bearer ${TOKEN}`,
  'user-agent': 'dsh-deploy',
  accept: 'application/vnd.github+json',
  'content-type': 'application/json',
};

async function api(pathname, init = {}) {
  const res = await fetch(API + pathname, { ...init, headers: { ...headers, ...(init.headers || {}) } });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`${init.method || 'GET'} ${pathname} -> ${res.status} ${t.slice(0, 300)}`);
  }
  return res.json();
}

const SKIP = new Set(['node_modules', '.git', '启动手势圣诞树.bat', '启动圣诞树.bat']);

function walk(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const abs = path.join(dir, e.name);
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(abs, r));
    else out.push({ abs, rel: r });
  }
  return out;
}

const files = walk(ROOT);
console.log(`files: ${files.length}`);

const tree = [];
for (const f of files) {
  const buf = fs.readFileSync(f.abs);
  const blob = await api(`/repos/${OWNER}/${REPO}/git/blobs`, {
    method: 'POST',
    body: JSON.stringify({ content: buf.toString('base64'), encoding: 'base64' }),
  });
  tree.push({ path: f.rel, mode: '100644', type: 'blob', sha: blob.sha });
  console.log(`  blob ${f.rel} (${(buf.length / 1024).toFixed(0)} KB)`);
}

const newTree = await api(`/repos/${OWNER}/${REPO}/git/trees`, {
  method: 'POST',
  body: JSON.stringify({ tree }),
});
const ref = await api(`/repos/${OWNER}/${REPO}/git/ref/heads/main`);
const commit = await api(`/repos/${OWNER}/${REPO}/git/commits`, {
  method: 'POST',
  body: JSON.stringify({ message: 'Deploy: gesture interactive Christmas tree V2.0', tree: newTree.sha, parents: [ref.object.sha] }),
});
await api(`/repos/${OWNER}/${REPO}/git/refs/heads/main`, {
  method: 'PATCH',
  body: JSON.stringify({ sha: commit.sha, force: true }),
});
console.log('commit:', commit.sha);
