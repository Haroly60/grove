# Прогресс

Обновлено: 2026-12-15.

## Текущий этап
M0 🟡: код готов, тесты/линт/сборка фронта проходят. Не проверено: окно Tauri на Ubuntu (нет dev-пакетов WebKitGTK, нужен sudo) и на Windows; CI не запускался (нет GitHub-репозитория).

## Сделано (M0)
- Каркас: Vite 8 + React 19 + TS + Tailwind v4 + Zustand; `src-tauri/` (Tauri 2, rusqlite bundled).
- БД: `src-tauri/src/db.rs` — команды `db_select`, `db_batch` (пакет = одна транзакция, одно соединение, WAL). Вся логика в TS: `src/db/migrations.ts` (версии в `schema_version`), `src/db/grove.ts` (create/change/remove пишут запись + op на каждое поле одной транзакцией; часы продолжают с MAX(hlc) из oplog).
- Ядро: `src/core/hlc.ts`, `ids.ts` (UUIDv7, device id 12 hex), `oplog.ts` (белый список полей ENTITIES — только отсюда имена в SQL), `tree.ts` (раскладка дерева, чистая), `day.ts` (день до 4:00).
- Первый запуск сеет 4 направления (Сон, Работа, Здоровье, Близкие) с фиксированными id; флаг `meta.seeded`.
- UI: навигация 220/64 px, сцена с деревом (правила/дела — тестовые данные `src/ui/demo.ts`), пустая правая панель, страницы-заглушки. Тема: prefers-color-scheme + в Tauri `window.theme()` → `data-theme`.
- Тесты: vitest 34 (HLC, op-log/атомарность на node:sqlite, раскладка 0–12 направлений × 1/8 правил, день). Rust: `db::tests::batch_is_atomic`.
- CI: `.github/workflows/ci.yml` — lint+vitest на ubuntu-22.04, cargo test + `tauri build` на windows-latest и ubuntu-22.04.
- Скриншоты: `npm run shots` → `shots/` (Chromium без Tauri, база не трогается).

## Не доделано / ждёт владельца
- Ubuntu: `sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev` → `npx tauri dev`, проверить окно, тему (niri, Yaru-purple-dark), запись в oplog.
- GitHub-репозиторий для CI не создан (спросить, приватный ли).
- Иконка приложения — временная (`app-icon.svg`).
- Вопрос по DESIGN: `surface-2` (#F3F4F0) на `panel` (#F2F3EE) — выбранный пункт меню почти не виден в светлой теме (в preview было #E9EBE4).
- Зум к ветке, клик по плоду/пучку — M5 (сейчас только приглушение при наведении).

## Следующий шаг
Проверка окна на обеих ОС → M1 (Входящие, хоткей, сферы, правила).

## Известные проблемы / грабли
- Команды: `npm run dev` (браузер, без базы), `npx tauri dev` (окно), `npm test`, `npm run lint`, `npm run shots`.
- Тесты БД используют `node:sqlite` (Node ≥ 22) — в приложении не участвует.
- Подписи веток в SVG масштабируются вместе с деревом: при 900 px ≈ 12 px. Пересмотреть в M5.
- Из Hearth: на Windows весь файловый ввод-вывод только с явным UTF-8; `git config core.fileMode false` на Windows; SQLite `lower()/LIKE` складывают только ASCII — кириллицу сравнивать в TS; ошибки не глотать через `void` — показывать.
