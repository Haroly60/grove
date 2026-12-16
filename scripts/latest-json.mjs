// CI: latest.json для встроенного обновления (tauri-plugin-updater) из собранных установщиков и подписей.
// node scripts/latest-json.mjs <папка артефактов> <тег релиза> <файл заметок>
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';

const [dir, tag, notesFile] = process.argv.slice(2);
const repo = process.env.GITHUB_REPOSITORY ?? 'Haroly60/grove';
const files = [];
const walk = (d) => readdirSync(d).forEach((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : files.push(join(d, n))));
walk(dir);
const pick = (re) => files.find((f) => re.test(basename(f)));
const platforms = {};
for (const [key, re] of [['windows-x86_64', /-setup\.exe$/], ['linux-x86_64', /\.AppImage$/]]) {
  const file = pick(re);
  const sig = file && files.find((f) => f === `${file}.sig`);
  if (!file || !sig) continue;
  platforms[key] = { signature: readFileSync(sig, 'utf8').trim(), url: `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(basename(file))}` };
}
if (!platforms['windows-x86_64']) {
  console.error('Нет установщика Windows с подписью (.exe.sig) — проверь секрет TAURI_SIGNING_PRIVATE_KEY.');
  process.exit(1);
}
const exe = basename(pick(/-setup\.exe$/));
const version = exe.match(/^Grove_(.+)_x64-setup\.exe$/)?.[1];
if (!version) {
  console.error(`Не понял версию из имени ${exe}`);
  process.exit(1);
}
const out = { version, notes: notesFile ? readFileSync(notesFile, 'utf8').trim() : '', pub_date: new Date().toISOString(), platforms };
writeFileSync(join(dir, 'latest.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ ...out, platforms: Object.keys(platforms) }));
