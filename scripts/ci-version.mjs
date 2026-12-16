// CI: версия сборки и подпись обновлений (SPEC §16.4).
// main → «<версия из tauri.conf>-dev.<номер запуска>» (тестовый канал); тег vX.Y.Z → проверка, что тег = версии.
// Нет ключа подписи (форк, PR) — сборка без файлов обновления.
import { readFileSync, writeFileSync } from 'node:fs';

const path = 'src-tauri/tauri.conf.json';
const conf = JSON.parse(readFileSync(path, 'utf8'));
const ref = process.env.GITHUB_REF ?? '';
if (ref.startsWith('refs/tags/v')) {
  const tag = ref.slice('refs/tags/v'.length);
  if (tag !== conf.version) {
    console.error(`Тег v${tag} не совпадает с версией в tauri.conf.json (${conf.version}). Поправь версию и поставь тег заново.`);
    process.exit(1);
  }
} else if (ref === 'refs/heads/main') {
  conf.version = `${conf.version}-dev.${process.env.GITHUB_RUN_NUMBER ?? '0'}`;
}
if (!process.env.TAURI_SIGNING_PRIVATE_KEY) conf.bundle.createUpdaterArtifacts = false;
writeFileSync(path, JSON.stringify(conf, null, 2) + '\n');
console.log(`версия ${conf.version}, файлы обновления: ${conf.bundle.createUpdaterArtifacts}`);
