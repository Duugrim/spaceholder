---
doc-type: tooling
status: current
note: "Foundry v11+ LevelDB, @foundryvtt/foundryvtt-cli, npm-скрипты."
tags:
  - sh-code-doc/tooling
  - sh-code-doc/status/current
---

# Компендиумы системы (Foundry v11+): устройство и поддержка

Документ для контрибьютеров и агентов: как в SpaceHolder устроены встроенные паки предметов и как их безопасно менять.

## Как это устроено в Foundry

- С **v11** данные компендиума хранятся не в одном `.db` и не «просто россыпью `.json` в папке пака», а в **LevelDB**: каталог пака (`packs/<имя-пака>/`) содержит служебные файлы (`MANIFEST-*`, `*.ldb`, `LOG`, `CURRENT`, при открытом клиенте ещё `LOCK` и т.д.).
- Поля `packs` в **`system.json`** задают **`name`**, **`label`**, **`path`** (каталог относительно корня системы), **`type`** (например `Item`), **`system`** (`spaceholder` для наших Item-паков).
- **Отдельные JSON-файлы, положенные вручную в тот же каталог, что и LevelDB, движок не подхватывает как записи компендиума.** Они только засоряют репозиторий и вводят в заблуждение. Источник правды для git — каталог **`pack-src/`**.

## Структура в репозитории SpaceHolder

| Путь | Назначение |
|------|------------|
| `system.json` → `packs[]` | Объявление паков и путей к каталогам LevelDB. |
| `pack-src/<имя-пака>/` | **Исходники**: по одному JSON на документ (человекочитаемо, нормально диффается в git). |
| `packs/<имя-пака>/` | **Собранный** компендиум (LevelDB). То, что реально читает Foundry. |
| `scripts/compile-pack.mjs <имя>` | Сборка LevelDB из `pack-src/<имя>` через `@foundryvtt/foundryvtt-cli` (`compilePack`); `--in-place` — в `packs/<имя>`, без него — в `packs/<имя>-next`. |
| `packs/.gitattributes` | У каталогов паков бинарные артефакты LevelDB помечены как binary (см. статью Foundry про CRLF). |

Примеры паков:

- **`sh-test-items`** (`SpaceHolder Test Items`) — исходники в **`pack-src/sh-test-items/`**, тип `Item`.
- **`sh-test-actors`** (`SpaceHolder Test Actors`) — исходники в **`pack-src/sh-test-actors/`**, тип `Actor`. Содержит `Стрелок` (humanoid + стартовый каталог: АК, Глок, лазер, броня) и `Мишень` (одна часть `chest`). Актёры: `npm run generate:sh-test-actors` (после правок предметов или анатомии), затем пересобрать пак.
- **`sh-test-scenes`** (`SpaceHolder Test Scenes`) — тип **`Adventure`**: одна запись = сцена со своими актёрами, фракциями, журналом «что проверить» и папками; импорт приключения создаёт всё сразу с теми же id, поэтому токены сцены находят своих актёров. Исходники — `pack-src/sh-test-scenes/SH_Adventure_<сцена>_<id>.json` и папка `pack-src/sh-test-scenes/<сцена>/` (вложенные документы отдельными файлами; в записи приключения — пути к ним, это развёрнутый формат CLI). Генератор: `npm run generate:sh-test-scenes` (берёт предметы из `pack-src/sh-test-items` и анатомии из `data/anatomy`, пишет и задник `assets/scenes/<сцена>.svg`). Сейчас одна сцена — «Перестрелка в баре».
- **`sh-scenes`** (`SpaceHolder Scenes`, папка паков Campaign) — тип **`Adventure`**, сцены кампании, не тестовые. Сейчас одна запись — «Каргодроп: улочка» (папка сцен и две сцены: ночь и день). Исходники — `pack-src/sh-scenes/`, формат тот же, что у `sh-test-scenes`; общие документы и запись приключения — `scripts/lib/sh-scene-builder.mjs`.
- Актёров обоих паков собирает общий модуль **`scripts/lib/sh-actor-builder.mjs`**: части тела из пресета (как `AnatomyManager`, с `tissue` и органами), снаряжение из каталога (в руках, надето, заряжено в оружие: магазин — `attachedItemId`, патроны во внутренний магазин — `contentItemIds`, в патронник — `chamberItemId`).
- **Источник истины для предметов — `pack-src/sh-test-items`.** Числа баланса туда пишет утилита баланса («В компендиум…», см. `BALANCE_TOOL.md`) или руки. `generate:sh-catalog` устарел относительно исходников (после него пропадут миграции: слоты брони `upperTorso` + сторона, `effortShare`) — не запускать, пока его не обновят.

## Обязательные поля в JSON исходника (Item)

Ориентир — экспорт/unpack из Foundry или эталон в `pack-src/sh-test-items/*.json`.

- Стандартные поля документа: `_id`, `name`, `type`, `img`, `system`, `effects`, `folder`, `sort`, `ownership`, `flags`.
- **`_key`**: строка вида `"!items!<_id>"`. Без неё **foundryvtt-cli** при сборке пропускает файл.
- **`_stats`**: метаданные версий (как в данных Foundry). Для репозитория допустимо выравнивать `systemId` / `systemVersion` под текущий `system.json`, `lastModifiedBy: null` для записей без привязки к пользователю.

Схема `system` для типа `item` задаётся **`template.json`** и поведением **`SpaceHolderItem`** (`module/documents/item.mjs`).

## Двухэтапный рабочий процесс (обязательный для агентов)

Цель: не ломать LevelDB и не упираться в **LOCK**, пока Foundry держит пак открытым.

### Этап 1 — правки только в исходниках (агент / разработчик)

1. Менять или добавлять записи **только** в **`pack-src/<имя-пака>/*.json`**.
2. У новых предметов задать уникальный `_id`, **`_key`**: `"!items!" + _id`, заполнить `system` по шаблону системы.
3. Закоммитить изменения в `pack-src/`, скрипты и при необходимости `system.json` — **без** попытки пересобрать пак в среде, где это невозможно.

### Этап 2 — сборка пака (пользователь-разработчик локально)

1. **Полностью закрыть Foundry VTT** (иначе на каталоге пака остаётся LOCK, сборка может завершиться ошибкой или дать неконсистентную базу).
2. В корне системы выполнить:
   ```bash
   npm run pack:sh-test-items
   ```
   Это пересобирает **`packs/sh-test-items`** из **`pack-src/sh-test-items`** на месте (`--in-place` в `scripts/compile-sh-test-items.mjs`).

**Инструкция для пользователя в чате/PR (копипаст):**  
«Закрой Foundry, в папке системы выполни `npm run pack:sh-test-items`, затем снова открой мир и проверь компендиум.»

Агент не заменяет этот шаг «магией», если нет гарантии, что Foundry закрыт и LOCK снят.

## Команды npm (справочно)

| Команда | Когда использовать |
|---------|-------------------|
| `npm run pack:sh-test-items` | Основная сборка в **`packs/sh-test-items`**. **Foundry должен быть закрыт.** |
| `npm run pack:sh-test-items:next` | Сборка в **`packs/sh-test-items-next`** (обход LOCK на основном каталоге, пока клиент открыт). Потом вручную: закрыть Foundry, заменить каталог пака или перенести содержимое. |
| `npm run unpack:sh-test-items` | Выгрузить текущий LevelDB из **`packs/sh-test-items`** в **`pack-src/sh-test-items`** (с `-c` очищает цель). **Предпочтительно при закрытом Foundry.** Удобно подтянуть правки, сделанные в UI компендиума, обратно в исходники. |
| `npm run generate:sh-catalog` | **Устарел, не запускать** (см. выше): перегенерирует весь `pack-src/sh-test-items/*.json` и **стирает** предыдущие JSON, теряя поздние правки. |
| `npm run generate:sh-test-actors` | Перегенерировать `pack-src/sh-test-actors/*.json` из `data/anatomy/humanoid.json` и текущего каталога предметов. Перед `pack:sh-test-actors`. |
| `npm run generate:sh-test-scenes` | Перегенерировать `pack-src/sh-test-scenes/**` и задники `assets/scenes/*.svg`. Перед `pack:sh-test-scenes`. |
| `npm run pack:sh-test-scenes` | Основная сборка в **`packs/sh-test-scenes`**. **Foundry должен быть закрыт.** |
| `npm run pack:sh-test-scenes:next` | Сборка в **`packs/sh-test-scenes-next`** (обход LOCK). |
| `npm run generate:cargodrop-alley` | Перерисовать карту и пересобрать её сцены: `assets/scenes/cargodrop-alley/*.svg` (исходники), `*.webp` и `props/*.webp` (их грузят сцены; нужен Chrome, путь — `CHROME_PATH`), `pack-src/sh-scenes/**`. Перед `pack:sh-scenes`. |
| `npm run pack:sh-scenes` | Сборка в **`packs/sh-scenes`**. **Foundry должен быть закрыт.** |
| `npm run pack:sh-test-actors` | Основная сборка в **`packs/sh-test-actors`**. **Foundry должен быть закрыт.** |
| `npm run pack:sh-test-actors:next` | Сборка в **`packs/sh-test-actors-next`** (обход LOCK на основном каталоге, пока клиент открыт). |
| `npm run unpack:sh-test-actors` | Выгрузить текущий LevelDB из **`packs/sh-test-actors`** в **`pack-src/sh-test-actors`** (с `-c` очищает цель). |

Зависимость: **`@foundryvtt/foundryvtt-cli`** (devDependency), см. официальный CLI и статью Foundry про LevelDB-паки.

## Сцена из нарисованной карты

Как рисовать карту и собирать из неё сцену (уровни, стены, плитки, регионы, запекание) — `docs/code/reference/SCENE_MAPS.md`.

## Добавление нового пака предметов (чеклист)

1. Добавить блок в **`system.json`** → `packs` (`name`, `label`, `path`, `type`, `system`).
2. Создать **`pack-src/<name>/`** с JSON-файлами.
3. Добавить строки в **`package.json`**: `node scripts/compile-pack.mjs <name> --in-place` (и без `--in-place` — сборка в `-next`).
4. Собрать пак командой после закрытия Foundry.
5. При необходимости расширить **`packFolders`** в `system.json`.

## Частые проблемы

- **В компендиуме пусто, хотя JSON лежит рядом с паком** — JSON не является источником для Foundry; нужна пересборка LevelDB из `pack-src/`.
- **`The pack is currently in use by Foundry VTT`** — открыт клиент; закрыть Foundry или собрать во временный каталог (`pack:sh-test-items:next`).
- **Путаница с git и LevelDB** — не менять line endings у бинарных файлов пака; исходники держать в **`pack-src/`**.

## Ссылки

- [Version 11 Content Packaging Changes (Foundry)](https://foundryvtt.com/article/v11-leveldb-packs/)
- [foundryvtt-cli](https://github.com/foundryvtt/foundryvtt-cli)
