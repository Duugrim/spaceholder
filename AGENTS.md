# AGENTS.md

Руководство для контрибьютеров и AI-агентов, работающих с системой SpaceHolder для Foundry VTT.

> Источник истины по архитектуре в этом репозитории — код в `module/`. Этот документ обновлён на основе `WARP.md` и текущей структуры `module/**`.

# ВАЖНО!

Always think and reason in English. 
Even if the user asks a question in another language, execute all internal reasoning, steps, and tool calls strictly in English. 
Keep technical explanations concise and aligned with official documentation.

---

## Проект в двух словах

SpaceHolder — игровая система (Foundry VTT v14+) с ES-модулями. Точка входа — `module/spaceholder.mjs`. Система регистрирует кастомные Document-классы (Actor/Item), Application V2 листы, набор хуков/настроек и публикует вспомогательный API в `game.spaceholder`.

## Где что лежит (актуально по `module/`)

- **`module/spaceholder.mjs`** — инициализация системы (Hooks `init`/`ready`), регистрация документов/листов/хелперов, экспорт публичного API в `game.spaceholder`.
- **`module/documents/`**
  - `actor.mjs` — логика Actor (в т.ч. анатомия/здоровье).
  - `item.mjs` — логика Item (в т.ч. `roll()`).
  - `active-effect.mjs` — ActiveEffect системы (`CONFIG.ActiveEffect.documentClass`): единственное отличие от ванили — маленькая надпись над токеном при смене статуса, одновременные строки встают стопкой (`helpers/status-toast.mjs`).
- **`module/canvas/`**
  - `tag-plate.mjs` — общее для вещей экранного размера на холсте (имя токена, дуги прицеливания): `screenUnit()` — канвасные пиксели в экранном, `tagUnit()` — то же с настройкой размера плашек имён, `drawTagPlate()` — тёмная плашка имени с полоской цвета.
  - `token.mjs` — токен системы (`CONFIG.Token.objectClass`): рамка выбора — четыре угловые скобки цвета фракции, «приезжают» при выборе, у круглого токена (эллипс на сцене без сетки) — четыре дуги по контуру (`helpers/token-frame.mjs`); иконки эффектов — полоска над токеном с плашкой сопротивления, под курсором растёт до размера плашки имени (`helpers/token-effect-strip.mjs`); имя — плашка с полоской цвета фракции, размером по экрану (одинаковая на любом зуме), над полоской, длинное имя режется многоточием (`helpers/token-nametag.mjs`); стрелки цели — по серединам сторон, цвета пользователя (`targetArrows`); `installTokenLookHooks` перерисовывает токены при смене цвета фракции, `registerTokenLookSettings` — клиентская настройка размера плашек имён («Настройки игры», `spaceholder.nameTagScale`). См. `docs/code/reference/TOKEN_LOOK.md`. Тесты чистой части: `node module/helpers/token-frame.test.mjs`, `node module/helpers/token-nametag.test.mjs`.
- Типы актёров: `character`, `loot`, `faction`. Отдельного типа NPC нет: NPC — это тоже `character`.
- **`module/sheets/`**
  - `actor-sheet.mjs` — Application V2 лист актёра.
  - `item-sheet.mjs` — Application V2 лист предмета.
- **`module/anatomy-manager.mjs`** — загрузка/валидация/кэш анатомий.
- **`module/helpers/`** — подсистемы и UI-инструменты:
  - Боёвка/прицеливание/визуализация:
    - `aiming-manager.mjs` — управление режимом прицеливания и выбором payload.
    - `shot-manager.mjs` — расчёт попаданий/коллизий/сегментов (крупный модуль).
    - `draw-manager.mjs` — отрисовка результатов выстрела/сегментов на PIXI; следы выстрелов затухают по возрасту.
    - `shot-trail.mjs` — запись выстрела (`ShotRecord`: рисуется стрелком сразу, остальным клиентам идёт по сокету, хранится внутри записи об атаке в чате), чтение следов из сообщений (`readShotRecords`), кривая затухания, настройка `shotTrailFadeSeconds`. Тест: `node module/helpers/shot-trail.test.mjs`.
    - `weapon/attack-log.mjs` — запись об атаке (всё, что выстрелено с начала стрельбы до выхода из прицеливания: выстрелы, попадания по токенам, сводка по целям). `actions/attack-journal-html.mjs` рисует её строкой журнала действий (под целью — по строке на попадание, раскрашенной исходом и с ОД выстрела: `weapon/hit-result.mjs` — `classifyBodyResult` пишет в попадание `body`, `hitLook` читает его с зоной дуги и качеством; тест `node module/helpers/weapon/hit-result.test.mjs`; смысл цветов — `docs/code/reference/ACTIONS_SYSTEM.md`), `actions/attack-report.mjs` пишет в чат (в бою — раскрываемая строка журнала + таблица боя, иначе отдельное сообщение). Тесты: `node module/helpers/weapon/attack-log.test.mjs`, `node module/helpers/actions/attack-journal-html.test.mjs`.
  - Зоны влияния:
    - `influence-manager.mjs` — расчёт/отрисовка зон влияния. Источников сам не ищет и сам не включается: источники отдаёт подключённый пакет (`setSourceProvider`), показывает и прячет зоны тоже пакет (`enable`/`disable`/`toggle`). Без пакета зон нет.
  - Модуль Azimuth (**вынесено из системы**: глобальная карта и 3D-рельеф, хронология, события, очки прогресса, тип «глобальный объект»; живёт в `Data/modules/azimuth`, свой репозиторий, работает и без SpaceHolder):
    - `azimuth-link.mjs` — половина связи со стороны системы (на `setup`, если модуль активен): подключает провайдера источников влияния и спрашивает у `game.azimuth`, какие журналы служебные; проверяет версию API (`EXPECTED_AZIMUTH_API_VERSION`) и предупреждает ГМа при несовпадении. Тест: `node module/helpers/azimuth-link.test.mjs` (если модуль лежит рядом — сквозная проверка обеих половин на настоящем коде).
  - Пользователи и фракции:
    - `user-factions.mjs` — привязка пользователей к фракциям (`flags.spaceholder.factions`, панель в настройках пользователя; читает видимость «по фракции» у лута item piles). Выбор активной фракции и блок фракции у хотбара — не в системе, а в модуле Azimuth: фракции системы нужны только для разграничения сторон в бою.
    - `faction-display.mjs` — UI-хелперы для фракций.
  - Подключение внешних пакетов:
    - `integration-registry.mjs` — точки расширения для модуля Azimuth: скрытые типы актёров, типы без указателя токена, разделы листа фракции, служебные журналы и маркеры операций `journal-check`; публикуются как `game.spaceholder.integration`, провайдера источников влияния принимает `influenceManager.setSourceProvider`. См. `docs/code/reference/AZIMUTH_INTEGRATION.md`. Тесты: `node module/helpers/integration-registry.test.mjs`, `influence-manager.test.mjs`, `journal-check-integration.test.mjs`, `integration-templates.test.mjs`, `azimuth-link.test.mjs`, `node module/documents/actor-create-dialog.test.mjs`.
  - Журналы:
    - `journal-check.mjs` — workflow статусов Journal (draft/proposed/approved/denied), bulk-действия. Служебные журналы пакетов (хронология, события) пропускает по реестру `integration-registry.mjs`.
  - Токены:
    - `token-pointer.mjs` — рендер/настройки указателя токена (`_paintPointer`; у Marker V2 кайма цвета фракции с внутренней стороны).
    - `token-rotator.mjs` — вращение токена, снап, хоткеи.
    - `combat/turn-pick-overlay.mjs` + `combat/turn-pick-ring.mjs` — кольцо выбора «кто ходит» на токенах (сегментов столько, сколько стартов в раунде; потраченные остаются серыми и прозрачными; концы скруглены; лежит под полоской эффектов; вид и правила — в `turn-pick-ring.mjs`, тест `node module/helpers/combat/turn-pick-ring.test.mjs`).
    - `aiming-arc-overlay.mjs` + `aiming-arc-style.mjs` — дуги прицеливания вокруг токена: полупрозрачные полосы зон край к краю, экранного размера (как плашка имени), внешняя зона плавно тает (тест `node module/helpers/aiming-arc-style.test.mjs`). См. `docs/code/reference/TOKEN_LOOK.md` («Боевые наложения»).
    - `token-quick-hud.mjs` + `templates/hud/token-quick-hud.hbs` + `_token-quick-hud.scss` — быстрый HUD выбранного токена (портрет, ОД, действия, предметы, атака). Три колонки: слева блок личности (сворачивается до портрета и имени), в центре над хотбаром — выбранные предметы (у каждого оружия своя кнопка «Атаковать», слева переключатель цели прицела; выбор общий с вкладкой «Обзор» листа, `hud-selection.mjs`), лоток карточек и действия, справа быстрый инвентарь (открывается корешком; дерево предметов из `listActorInventoryTree` в `item-container.mjs`, фильтр по типам, клик — меню предмета, булавка — `system.quickAccess`). Свёрнутость панелей и фильтр — клиентские настройки `tokenQuickHud.*`. В блоке личности: плашка сопротивления попаданию, полоса переключателей четырёх боевых статусов (`hud-statuses.mjs`; клик вешает/снимает через `actor.toggleStatusEffect`), иконки прочих эффектов (временные и со статусом); кнопка «Закончить ход» (`game.spaceholder.endCombatTurn`) — только у бойца, чей сейчас ход.
  - Прочее:
    - `effects.mjs` — управление ActiveEffect.
    - `status-effects.mjs` — статусы системы (`CONFIG.statusEffects`: «Боеготовность», «Движется», «В укрытии», «Скрыт за укрытием»), регистрируются на `init`; у записи два правила: `blockedBy` (что запрещает статус) и `endOn` (после чего он снимается). `actor.toggleStatusEffect(id)` вешает/снимает, `actor.statuses.has(id)` читает. Чистые правила + реестр; тест: `node module/helpers/status-effects.test.mjs`. Там же `hideCoreStatusesFromHud` (на `init`): убирает из палитры токен-HUD лишние ванильные статусы — список `HIDDEN_CORE_STATUS_IDS`.
    - `status-lifecycle.mjs` — статусы, которые система вешает и снимает сама: «Боеготовность» в начале хода (`spaceholder.combatTurnPicked`), «Движется» при движении в бою, снятие по `endOn` (движение/поворот токена, другое действие — `spaceholder.combatActionTaken` из `announceCombatAction`, новый раунд — `spaceholder.combatRoundStarted`, конец боя), запрет по `blockedBy`. Устройство эффектов Foundry 14 и как добавить статус — `docs/code/reference/EFFECTS.md`. Тест: `node module/helpers/status-lifecycle.test.mjs`.
    - `hud-statuses.mjs` — вид-модель переключателей состояний быстрого HUD (чистые функции: `buildStatusChips` — статусы системы с флагами «включён» / «запрещён» и числом сопротивления, `isShownAsChip`). Число на плашке считает `hitResistanceOfActor` из `shot-confidence.mjs` — то же, по которому судится выстрел. Тест: `node module/helpers/hud-statuses.test.mjs`.
    - `status-toast.mjs` — надпись над токеном при включении и снятии статуса (чистые правила: текст, место у края токена, стопка строк `ToastStack`); её рисует `SpaceHolderActiveEffect._displayScrollingStatus`. Тест: `node module/helpers/status-toast.test.mjs`.
    - `inventory-kinds.mjs` — типы предмета для списков инвентаря (лист, быстрый HUD; чистые функции): `itemKinds` по тегам (оружие / броня / боеприпасы / контейнер / прочее), собранный значок `buildItemGlyph` (партиал `templates/partials/sh-item-glyph.hbs`) вместо картинки, полоса фильтра `buildKindFilterStrip` (`sh-inventory-kind-strip.hbs`), видимость строк дерева при свёрнутых контейнерах и фильтре `inventoryRowVisibility` (в DOM без перерисовки — `applyInventoryRowVisibility`), высота строк листа (настройка клиента `inventoryRowDensity`). Тесты: `node module/helpers/inventory-kinds.test.mjs`, `node module/helpers/item-container.test.mjs`.
    - `settings-menus.mjs` (подменю настроек: зоны попадания — ГМ, поворот токена), `token-controls.mjs`, `journal-directory.mjs`, `journal-update-log-app.mjs` и др.
    - `skills/*` — дерево физических навыков, extras, `getSkillEffect` (пока не в формуле попадания).
    - `anatomy-groups.mjs` — группы, faces, ткань части (`partSilhouette` — силуэт в метрах; `partTissue`: оболочка, глубина, `organDepth`, удар родителю, кровоток), inners (органы: HP, `bleed`, тег `vital`, состояние `computeInnerState`), `getGroupAbility`, `computeDeathState` (мёртв / при смерти). Тест: `node module/helpers/anatomy-groups.test.mjs`.
    - `damage/body-traversal-resolver.mjs` — путь снаряда через часть тела: броня входящей стороны (щели `coverage`), ткань (часть получает поглощённое, остаток выходит — `exitApplications`), органы (бросок на каждый, полость, порог сотрясения; `DEFAULT_BODY_MODEL`), удар родителю. `damage/damage-resolver.mjs` — броня: v3, урон следует за энергией, поглощённое уходит дальше ударом (`conductance`), слои за ним его смягчают (`damping`). Тесты: `node module/helpers/damage/body-traversal-resolver.test.mjs`, `node module/helpers/damage/damage-resolver.test.mjs`.
    - `damage/bleeding.mjs` — кровотечение (статика): скорость по ранам, органам и культям, время до смерти, «смертельно» быстрее 5 мин; культя кровит и органами, оторванными с частью. Тест: `node module/helpers/damage/bleeding.test.mjs`.
    - `body-state.mjs` — состояние тела из ран (`applyBodyState`: HP частей с насыщением и запасом (`structure` части, `saturatedDamage`: не работает ниже 0, уничтожена ниже −запаса), потери, органы, кровотечение, мёртв/при смерти; его зовёт `actor._prepareBodyParts`) и исход попадания по семиступенчатой шкале (`classifyOutcome`; ею сверяет утилита баланса). Тест: `node module/helpers/body-state.test.mjs`.
    - `anatomy-relations.mjs` — связи частей и дерево `parent`: корень (`root` в пресете, `system.anatomy.rootRef`), `descendantsOf`, `computeLostParts` (уничтоженная часть теряется вместе с потомками; без `structure` — часть с HP 0), `rerootParents`. Тест: `node module/helpers/anatomy-relations.test.mjs`.
    - `actor-death.mjs` — статусы на токене по `system.health.dead`: «dead» (потерян корень или уничтожен `vital`-орган), «unconscious» при смерти (повреждён `vital`-орган или смертельное кровотечение); работает только на клиенте активного ГМа. Тест: `node module/helpers/actor-death.test.mjs`.
    - `hit-location.mjs` — куда попал выстрел (чистые функции): цель прицела стрелка (`AIM_TARGETS`: центр масс / голова / ноги / руки, флаг актёра `aimTarget`, переключатель в быстром HUD, ОД не стоит) и вес частей по силуэту (`silhouette`), стороне выстрела (`viewClock`), смещению луча (`lateral`) и сносу (`hitSpread`). Экспозиции частей больше нет — её заменил силуэт. Тест: `node module/helpers/hit-location.test.mjs`. См. `docs/code/reference/SHOOTING_SYSTEM.md` («Куда попало»).
    - `hit-part-picker.mjs` — окна «куда попали», только у одиночного выстрела одним снарядом (очередь, авто и дробь не спрашивают): крит режима с `pickPart` — стрелок выбирает любую живую часть цели; инструмент ГМа «Выбирать, куда попали» (кнопка в Token Controls, настройка клиента `aiming.pickHitPart`) — часть тела на каждое попадание.
    - `hit-quality.mjs` — качество попадания по центровости: зона полного попадания, «яблочко» (крит), равномерное падение множителя энергии к краю хитбокса, эффект крита режима (`critEffect`: `resolveModeCritEffect` в `weapon-model.mjs`). Множитель режет энергию снаряда (`applyEnergyScaleToApplications`), урон следует за энергией по закону брони (`damageRatioForEnergyRatio`); углового `armorScale` нет. Зона дуги сюда не входит. Тесты: `node module/helpers/hit-quality.test.mjs`, `node module/helpers/aiming-hit-quality.test.mjs`. См. `docs/code/reference/SHOOTING_SYSTEM.md` («Качество попадания»).
    - `hit-luck.mjs` — зоны дуги прицеливания (`normalizeLuckZone`), `clockToHitFace`, `walkProjectileCollisions` (ход снаряда по столкновениям со стенами и планом пробития; пролёт мимо токена — через хук `judgeToken`, его подключает `createShot`).
    - `shot-confidence.mjs` — уверенность выстрела против сопротивления попаданию цели (чистые функции): зона дуги → число (красная 1, оранжевая 2, жёлтая 3, зелёная 5, фиолетовая 6), сопротивление = максимум по состояниям цели — это статусы актёра (боеготовность 1, движется 2, в укрытии 3, скрыт за укрытием 5) + модификатор `system.hitResistanceMod` (эффекты); больше — попадание, равна — попадание впритык (штраф `hitHardPenalty`: луч считается ближе к краю хитбокса, `hit-quality.mjs`), меньше — снаряд пролетает мимо (`judgeShot`, `createTokenJudge` → `judgeToken`). Подключено в `ShotManager.createShot({ confidence })`; состояния берутся из `actor.statuses` (вешает и снимает `status-lifecycle.mjs`). Тест: `node module/helpers/shot-confidence.test.mjs`. См. `docs/code/reference/SHOOTING_SYSTEM.md` («Уверенность и сопротивление»).
    - `hitbox-scale.mjs` — масштаб хитбокса цели (`system.hitboxScale`, %), применяется в `ShotManager._targetHitRadius`.
    - `derived-stats.mjs` — формулы производных характеристик актёра (чистые функции: HP-множитель, подъём/перенос, скорости, прыжки, счёты, ОД, героизм и др.; `computeDerivedStats`). Вызывается из `SpaceHolderActor._prepareDerivedCharacterStats`. Шкала: 100 = средний человек; STR абсолютная, END/AGI относительные к виду. Тест: `node module/helpers/derived-stats.test.mjs`. См. `docs/code/reference/DERIVED_STATS.md`.
    - `ability-scale-migration.mjs` — одноразовая миграция мира на шкалу 100 и `dex` → `agi` (запускается на `ready` у ГМа). Тест: `node module/helpers/ability-scale-migration.test.mjs`.
    - `damage/penetration-track.mjs` + `penetration-shot.mjs` + `penetration-view-model.mjs` + `penetration-view-app.mjs` + `penetration-view-animation.mjs` + `penetration-overlay.mjs`, `weapon/shot-info.mjs` — визуализатор пробития: запись луча (слои стен, брони и ткани с энергией и уроном до и после, картинка и место цели; её собирает `AimingManager._collectRay`, лежит в `ShotEntry.tracks` лога атаки — то есть в сообщении чата, больше нигде), выстрел целиком (`penetration-shot.mjs`, `mergeShot`: записи лучей → блоки «стена / часть тела цели», линия на каждый снаряд дроби; взрыв — список целей), модель вида (блоки, ряды, поток энергии по линиям, превью), окно App V2 на выстрел с анимацией прохода и фактами о попадании и выстреле (`shot-info.mjs`), карточки поверх токенов — по одной на цель (сокет, настройка клиента `penetrationOverlay`); в журнале чата окно выстрела открывает нажатие на строку попадания (или промаха), отдельных кнопок и раскрывающегося списка выстрелов там нет. Тесты: `node module/helpers/damage/penetration-track.test.mjs`, `penetration-shot.test.mjs`, `penetration-view-model.test.mjs`, `penetration-overlay.test.mjs`, `node module/helpers/weapon/shot-info.test.mjs`. См. `docs/code/reference/PENETRATION_VIEW.md`.
    - `walls/*` — пробитие стен выстрелами: `wall-data.mjs` (флаги `flags.spaceholder.wall`, `isShotBlockingWall`), `wall-spans.mjs` (спаны материала вдоль луча, углы/толстые стены), `wall-penetration.mjs` (`planWallPasses`, правила брони v3), `wall-config.mjs` (конфиг стены + настройка). См. `docs/code/reference/WALL_PENETRATION.md`.
    - `gm-actions/*` — единый путь действий с правами ГМа (урон по чужим токенам, запись журнала раунда игроком не в его ход и др.): живой запрос ГМу, очередь в отсутствие ГМа, окно «Действия игроков в ваше отсутствие», заметка в чате. См. `docs/code/reference/GM_ACTIONS.md`.
    - `actions/combatant-lookup.mjs` — какой боец соответствует актёру или токену (`findCombatant`): отвязанный токен — только сам себе, копии одного актёра не путаются. Тест: `node module/helpers/actions/combatant-lookup.test.mjs`.
    - `item-piles-sh/loot-partner.mjs` — кто берёт лут (последний выбранный токен персонажа) и тексты отказов. Тест: `node module/helpers/item-piles-sh/loot-partner.test.mjs`. См. `docs/code/reference/ITEM_PILES_SH.md`.
    - `actions/ap-pool.mjs` (правила, чисто) + `actions/transaction-ledger.mjs` (`spendAp`, `resetApPool`, `describeApCounter`) — пул ОД: **в бою жёсткий лимит** (не хватает ОД — действие не происходит), **вне боя счётчик «потрачено с последнего боя»** (значение уходит в минус; перемещение вне боя тоже тратит ОД, его часть — `system.actionPoints.moved`); сброс при начале боя, входе в него и конце. `actions/combat-action-log.mjs` — запись действия в лог боя (таблица + журнал в чате). Тесты: `node module/helpers/actions/ap-pool.test.mjs`, `node module/helpers/actions/transaction-ledger.test.mjs`. См. `docs/code/reference/COMBAT_SYSTEM_V1.md` («AP rules»).
  - **`helpers/legacy/`** — старый/экспериментальный код (не расширять без причины).
- **`module/data/`** — данные системы (JSON): `data/payloads/*` (анатомии см. ниже; данные глобальной карты ушли в модуль Azimuth).
- **`data/anatomy/`** (в корне системы) — стандартные анатомии: `registry.json` и JSON-файлы шаблонов (тот же формат для всех). Путь в рантайме: `systems/spaceholder/data/anatomy/`.
- **`data/skills/`** — пресет дерева физических навыков (`physical-tree.json`; рантайм — `module/helpers/skills/physical-tree.mjs`).
- Анатомии, созданные в мире, хранятся **только в папке мира** как JSON-файлы: `worlds/<worldId>/spaceholder/anatomy/<id>.json` (тот же формат, что и в `data/anatomy/`). Загрузка по необходимости через `loadWorldPresets()` (FilePicker browse + fetch).

## Остальные ключевые папки проекта

- `templates/` — Handlebars-шаблоны UI (подгружаются заранее).
- `src/scss/` → `css/spaceholder.css` — стили (SCSS компилируется в CSS).
- `lang/en.json`, `lang/ru.json` — локализация.
- `docs/code/` — документация по коду (см. `docs/code/README.md` — структура папок). Кратко: **`docs/code/reference/`** — как устроена реализация (стрельба, анатомия, зоны влияния, item piles и т.д.); **`docs/code/guides/`** — гайды по UI/листам; **`docs/code/tooling/`** — внешние инструменты (compendium, npm). У каждого `.md` в `docs/code` в YAML frontmatter заданы `doc-type` и `status` (например `current`, `verify`, `legacy`) и теги `sh-code-doc/…` для навигации в Obsidian. **При доработках интерфейса** см. `docs/code/guides/UI_DESIGN_GUIDE.md` — правила дизайна. **Проблемы с листами App V2** (кнопки, вкладка, `ForcedDeletion`) — `docs/code/guides/APP_V2_SHEET_PATTERNS.md`. **Item piles на сцене** — `docs/code/reference/ITEM_PILES_SH.md`. **Карты и сцены** (работа с владельцем, стиль рисунка, уровни, стены, плитки, ошибки, которые уже делали) — `docs/code/reference/SCENE_MAPS.md`: прочитать перед любой работой с картой или сценой.
- `docs/Kanban/` — оперативный трекинг задач (Obsidian Kanban). Доска: `docs/Kanban/Tasks.md`. Не путать с `docs/code/` — там «как устроено», здесь «что делаем / проверяем».
- `tools/balance/` — утилита баланса (веб-интерфейс + локальный сервер на Node, вне Foundry): база случаев «оружие → часть тела → броня → исход», база предметов (черновики из компендиума) и калькулятор на настоящем резолвере. Запуск: `npm run balance`. Данные — `tools/balance/data/*.json` (в git). Сверка случаев с механикой — `tools/balance/lib/outcome.mjs` (все ветки места попадания × семейство оружия → худший/лучший исход). См. **`docs/code/tooling/BALANCE_TOOL.md`**; тесты: `npm run test:balance`.
- `pack-src/` — исходные JSON встроенных компендиумов (в git). Каталоги **`packs/<имя-пака>/`** — LevelDB, собираемые из `pack-src/`; не класть туда «ручные» JSON как единственный источник записей. Рабочий процесс: **`docs/code/tooling/COMPENDIUM_PACKS.md`**.
  - Паки: `sh-test-items` (предметы; источник истины — `pack-src/sh-test-items`, `generate:sh-catalog` устарел), `sh-test-actors` (`generate:sh-test-actors`), `sh-test-scenes` — **Adventure**: тестовые сцены с готовыми к бою актёрами, фракциями и журналом «что проверить» (`generate:sh-test-scenes`, задники `assets/scenes/*.svg`). Актёров собирает `scripts/lib/sh-actor-builder.mjs`. Сборка любого пака — `node scripts/compile-pack.mjs <имя> [--in-place]` (npm: `pack:<имя>`).
  - `sh-scenes` — **Adventure** со сценами кампании (не тестовыми, папка паков Campaign). Сейчас «Каргодроп: улочка»: ночь и день, улицы и крыши двумя уровнями сцены, всё подвижное отдельными плитками. Карта рисуется из кода: `scripts/generate-cargodrop-alley.mjs` (план, стены, сцены), кисти — `scripts/lib/map-art.mjs`, запекание в WebP — `scripts/lib/chrome-bake.mjs`, общие документы сцен — `scripts/lib/sh-scene-builder.mjs`. Вторая карта — «Каргодроп: площадка распиловки» (подступы к остову, клетка 10 м, и остов тремя уровнями: трюм, земля с палубой, верх): `scripts/generate-cargodrop-sawyard-region.mjs`, затем `scripts/generate-cargodrop-sawyard.mjs` (он же собирает сцены обеих), план — `scripts/lib/sawyard-plan.mjs`. Общее для карт (стены по рисунку, вещи плитками, папка кампании, перезапись своей карты в паке) — `scripts/lib/map-scene.mjs`. Команды: `npm run generate:cargodrop-alley`, `npm run generate:cargodrop-sawyard-region`, `npm run generate:cargodrop-sawyard`, `npm run pack:sh-scenes`. Новые рисовальщики ставить в конец `build()`: порядок вызовов задаёт случайный поток, иначе крыши перекатятся. Как устроено и как работать с картами — `docs/code/reference/SCENE_MAPS.md`.
  - **Все сцены:** фон чёрный, сетка выключена (gridless, 1 м по-прежнему 100 px). Это умолчание `sceneDoc` в `sh-scene-builder.mjs`.
  - Каталог материалов (записи типа `material`) живёт **только** в системном компендиуме (`pack-src/sh-test-items/SH_Material_*.json`). В коде нет встроенного fallback-каталога: `MaterialsManager` индексирует паки + мировые айтемы и возвращает «пустой» материал, если slug не найден. Тестовая фикстура для Node-смоков — `module/helpers/damage/__fixtures__/test-materials.mjs` (изолирована от пака, чтобы тюнинг значений в JSON не ломал ассерты).

## Команды разработки

```bash
npm install
npm run build   # SCSS → css/spaceholder.css
npm run watch   # авто-пересборка SCSS
```

Важно: после правок в `src/scss/` нужно прогнать `npm run build` или `npm run watch`, чтобы обновился `css/spaceholder.css`.

Компендиумы (после правок в `pack-src/`): закрыть Foundry, затем `npm run pack:sh-test-items` / `pack:sh-test-actors` / `pack:sh-test-scenes` (см. `docs/code/tooling/COMPENDIUM_PACKS.md`).

### File Search: Avoid Glob/Grep, prefer rg

The `Glob` and `Grep` tools are broken in this workspace — they hang indefinitely and must not be used.
For text search, prefer `rg` (ripgrep).
**Use Shell commands for file/directory discovery:**

- **Find files by name/pattern:**
  `cmd /c "dir /S /B E:\FoundryVTT\Data\systems\spaceholder<subfolder>*.ext"`

Add `| cmd /c "findstr pattern"` to filter results.

- **List directory contents:**
  `cmd /c "dir E:\FoundryVTT\Data\systems\spaceholder<subfolder>"`

- **Search text in files (preferred):**
  `rg -n --glob "*.mjs" "pattern" E:\FoundryVTT\Data\systems\spaceholder<subfolder>`

- **Fallback search text in files (if needed):**
  `cmd /c "findstr /S /I /N /M "pattern" E:\FoundryVTT\Data\systems\spaceholder<subfolder>*.mjs"`

- **Read a known file:** use the `Read` tool directly with the full path — never use Glob to locate files whose path can be inferred from AGENTS.md or the conversation context.
  **Never use:**

- `Glob` — hangs indefinitely

- `Grep` — hangs indefinitely

## Инициализация и публичный API

### Инициализация

В `module/spaceholder.mjs` система в основном делает:

- `Hooks.once('init')`:
  - настраивает `CONFIG.SPACEHOLDER` и базовые вещи (инициатива и т.п.);
  - регистрирует documentClass для Actor/Item;
  - регистрирует Application V2 листы;
  - регистрирует Handlebars helpers;
  - отключает legacyTransferral для ActiveEffect;
  - прелоадит шаблоны.
- `Hooks.once('ready')`:
  - инициализирует менеджеры (например `AnatomyManager`);
  - подключает дополнительные хуки (например hotbar drop → item macro).

### Публичный API (`game.spaceholder`)

Система публикует часть функций/менеджеров в `game.spaceholder` (см. `module/spaceholder.mjs`). Наиболее используемое:

- Документы:
  - `game.spaceholder.SpaceHolderActor`
  - `game.spaceholder.SpaceHolderItem`
- Макросы:
  - `game.spaceholder.rollItemMacro(itemUuid)`
- Фракции пользователей:
  - `game.spaceholder.getUserFactionUuids(user)`
  - `game.spaceholder.getUsersForFaction(factionUuid)`
  - `game.spaceholder.normalizeUuid(raw)`
  - Вложенное хранилище предметов:
    - `game.spaceholder.nestedItemStorage.addItemToNestedStorage({ containerItem, item, quantity?, consumeSource?, parentPath? })`
    - `game.spaceholder.nestedItemStorage.extractNestedItemToActor({ containerItem, path, quantity? })`
    - `game.spaceholder.nestedItemStorage.getNestedStorage(itemLike)`
    - `game.spaceholder.nestedItemStorage.resolveAndConsumeRangedAmmoForShot({ actor, weaponItem })`
  - Миграция характеристик:
    - `await game.spaceholder.migrateAbilityScale({ force? })` — перевод актёров/предметов/эффектов на шкалу 100 (по умолчанию один раз на мир; повтор безопасен).
  - Часы токена (бывшее личное время: от ОД больше не идут, двигаются только этими вызовами; см. `docs/code/reference/PERSONAL_TIME.md`):
    - `game.spaceholder.apToSeconds(actor, ap)`, `secondsToAp(actor, seconds)`
    - `await game.spaceholder.advancePersonalTime(actor, seconds, meta?)`
    - `game.spaceholder.getPersonalTimeTotal(actor)`
    - `await game.spaceholder.openSkipPersonalTimeDialog()` (GM)
    - `game.spaceholder.REFERENCE_TURN_SECONDS` (= 10)
    - Миниигра взлома (локально, без привязки к навыкам/миру):
    - `await game.spaceholder.openHackMinigame()` — диалог генерации → Application V2
    - `await game.spaceholder.openLockpickMinigame()` — диалог генерации → Application V2 (взлом замков)
    - Доступ к инстансам/подсистемам (если экспортируются):
    - `game.spaceholder.tokenpointer`, `drawManager`, `shotManager`, `influenceManager` (`enable`/`disable`/`toggle`, `enabled`)
- Действия и атака:
  - `game.spaceholder.collectActorActions(actor, ctx?)`, `executeActorAction(actor, action, ctx?)`
  - `await game.spaceholder.runActorAction(actorUuid, actionId)` — выполнить действие по id (макросы хотбара)
  - `await game.spaceholder.runItemAttack(itemUuid, { lineId?, modeId? })` — атака предметом по UUID (макросы хотбара «Атака»; без `lineId`+`modeId` — активные линия/режим, оружие не в руках берётся цепочкой)
  - `item.canAttack` / `await item.attack({ token, lineId?, modeId? })` (`SpaceHolderItem`) — атака предметом активными (или заданными) линией/режимом
  - Математика пробития: `game.spaceholder.openPenetrationView(shotId, { messageId? })` — окно выстрела — одно на выстрел, всё в нём (дробь — линии в потоке, взрыв — список целей): слои, поток энергии, анимация, превью и факты о попадании (ид — `shot_…` любого луча выстрела, он же `id` записи следа; данные берутся из лога атаки в чате); `game.spaceholder.findPenetrationTrack(shotId)` — запись пробития луча или `null`; `game.spaceholder.penetrationOverlay.showShot(track, { broadcast? })` — карточки поверх токенов (`track` — `mergeShot().track`)
  - Прицеливание: `game.spaceholder.aimingManager.isAimingActor(actor)`, `stopAiming()`, `syncWeaponV3Attack({ weaponItem, lineId, modeId })` (смена режима или линии долетает до идущего прицеливания, зовёт её `switchWeaponMode`); хук `spaceholder.aimingChanged` (`{ aiming, token }`) при старте/конце прицеливания — на него подписан быстрый HUD (кнопка «Атаковать» ↔ «Отмена»)
- Действия с правами ГМа (`docs/code/reference/GM_ACTIONS.md`):
  - `await game.spaceholder.gmActions.request(type, payload, { label?, chatMessageId? })` → `{ status: 'done', id, result }` | `{ status: 'queued', id }`
  - `game.spaceholder.gmActions.register(type, { category?, handler, validate? })` — на каждом клиенте
  - `game.spaceholder.gmActions.listQueue()`, `openQueue()` (ГМ)
- Подключение внешних пакетов (`docs/code/reference/AZIMUTH_INTEGRATION.md`):
  - `game.spaceholder.integration.apiVersion` (2); `CONFIG.SPACEHOLDER.hiddenActorTypes`, `CONFIG.SPACEHOLDER.tokenPointerOffTypes` — `Set` типов актёров (те же объекты лежат в `integration`)
  - `integration.registerFactionSheetSection({ id, render, activate? })`
  - `integration.registerServiceJournalPredicate({ id, test })`, `integration.registerJournalOperationMarker(key)`, `integration.getJournalPageStatus(page)`
  - `integration.setInfluenceSourceProvider(provider | null)`, `integration.requestInfluenceRedraw({ reason?, delayMs? })`
- Навыки (структура; в aiming/shot не подключено):
  - `game.spaceholder.getSkillEffect(actor, nodeId)` — взвешенное среднее 0–10 по цепочке от корня (нули не схлопываются)
  - `game.spaceholder.getSkillLevel(actor, nodeId)` — уровень узла пресета или extra (0–10)
  - `game.spaceholder.getSkillPath(nodeId)` — предки пресет-узла от корня
- Анатомия / группы:
  - `game.spaceholder.getGroupAbility(actor, groupId)` — sum currentHp / sum maxHp (0–1)
  - `game.spaceholder.getAnatomyGroups(actor)`, `getGroupsByType(actor, type)`, `getPartGroups(actor, slotRef)`

Если добавляете новый публичный метод, считайте это как изменение внешнего API: документируйте в этом файле и старайтесь держать сигнатуру стабильной.

## Иконки (Iconic)

Выбор и правка SVG-иконок (портрет, токен, иконка предмета) — отдельный модуль **Iconic** (`Data/modules/iconic`, свой репозиторий). В системе кода иконок нет: ни связи с модулем, ни кнопок на листах. Iconic открывается из меню окна «⋮» листа, кнопки заголовка (листы Application V1) и контекстного меню каталогов Акторы/Предметы; сам находит цвет фракции по `system.fColor` и `system.gFaction`.

- Запечённый результат лежит в папке мира `worlds/<мир>/iconic/generated`. Старые файлы `worlds/<мир>/spaceholder/icon-library/generated` остаются обычными картинками, Iconic открывает их на правку (метка `spaceholder-bake` читается).
- Выбор иконки маркера в редакторе событий таймлайна — обычный выбор файла Foundry (таймлайн переезжает в Azimuth, у него своя связь с Iconic).
- Не возвращать в систему редактор иконок, формы фона, запекание и кнопки вызова Iconic: новое делается в модуле.

## Стиль кода и соглашения

### Сохраняем модульность

При добавлении новых фич, расширении старого функционала и даже при исправлении багов — **пытаемся расширить старый код, а не плодить специфический новый**. Исключение — если задача явно про рефакторинг, изменение структуры или подобное.

Пример:
Допустим, есть метод `drawRedCircle()`, который рисует красный круг на указанных координатах. Когда понадобится зелёный круг:

- **НЕ ДЕЛАЕМ** новый метод `drawGreenCircle()`, дублирующий логику `drawRedCircle()` с мелкими специфичными отличиями.
- **ДОРАБАТЫВАЕМ** `drawRedCircle()` до общего `drawCircle()`, в который передаётся нужный `color` (и при необходимости другие параметры).

Проще говоря: прежде чем писать новую функцию/метод/класс рядом с существующим — посмотри, нельзя ли обобщить существующий и переиспользовать его.

### JavaScript / ES Modules

- ES6+ синтаксис (import/export).
- Классы: `PascalCase`, функции/переменные: `camelCase`.
- Константы: `UPPER_SNAKE_CASE`.
- Избегайте магических значений — выносите в именованные константы.
- Для публичных функций/классов: JSDoc.

### UI/шаблоны

- Handlebars: `.hbs` в `templates/`.
- Любой новый UI-текст — через i18n:
  - добавляйте ключи в `lang/en.json` и `lang/ru.json`.

### SCSS/CSS

- Правим `src/scss/`, результат — `css/spaceholder.css`.
- Префиксуйте классы `spaceholder-*`.
- Стараемся не использовать `!important`

## Kanban (`docs/Kanban/`)

Доска `Tasks.md` — колонки и их смысл:

- **Backlog** — идеи и «надо когда-нибудь»; отсортирован по классу (S сверху).
- **Soon** — следующие в очереди.
- **Work** — в работе сейчас (включая код, который ждёт ручной проверки владельцем).
- **Done** — закрыто.

**Классификация** — буква важности (S, A, B, C) и пробел в начале названия карточки, например `S` (файл `S Имя.md`, на доске `- [ ] [[S Имя]]`, у карточек без файла — `- [ ] B Имя`). Размер задачи не указываем. Классификация хранится **только в названии** — больше нигде не дублируется, чтобы менять её в одном месте: переименуй карточку и обнови все `[[ссылки]]` на неё. Нужна карточкам Backlog/Soon; в Work/Done её нет (при переносе в Work префикс можно оставить).

- **S** — критически важно: без этого нельзя нормально играть (ядро боя, травмы, баланс, баги, ломающие сессию).
- **A** — важная часть НРИ в Foundry, но технически играть можно и без неё (модификаторы, эффекты, журнал боя и т.п.).
- **B** — обычные задачи.
- **C** — прикольная штука, которую хорошо бы иметь, но фактическая ценность крайне относительна.

Новая карточка получает классификацию сразу; если она неочевидна — предложи и спроси владельца. Префикс `NR ` (карточки после перерыва) больше не ставим: в Backlog он заменён классификацией, в Done остался у уже закрытых.

Необязательные пометки — `flags: [design, split, merge]` во frontmatter файла карточки: `design` — дизайн не решён, сначала решить; `split` — стоит разбить на карточки; `merge` — стоит слить с другой. Это заметки, не часть классификации.

**Задачи на доске — два формата:**

- **Только заголовок** — строка без wiki-link, например `- [ ] Починить X`. Отдельного файла нет; **в строке карточки — только заголовок**, без дополнительного текста.
- **Со ссылкой** — `- [ ] [[имя]]`, содержимое в одноимённом `.md` рядом с доской.

**Формат карточек на доске:**

- Строка карточки — **только** чекбокс и заголовок (или `[[wiki-link]]`). **Не дописывать** под карточкой текст, шаги проверки, комментарии.
- Заголовки колонок (`## Backlog`, `## Work`, …) — **только** названия колонок, без пояснений.
- Любой текст сверх заголовка карточки — в отдельном `.md` и ссылка `- [ ] [[имя]]` на доске.

**Когда нужен отдельный файл (`[[имя]]`):**

- Задача **не помещается в одну строку** — нужны детали, контекст, ссылки, несколько шагов реализации или шаги ручной проверки.
- Если задача **короткая и однозначная** (например «Поменять цвет текста в баннере на красный») — wiki-файл **не нужен**: и что сделать, и что проверить, уже понятно из названия.

**Взять задачу в работу (Backlog/Soon → Work):**

- Владелец **отмечает чекбокс** задачи (`[x]`) как сигнал «взять в работу».
- Агент ищет отмеченные пункты поиском по `[x]` в `docs/Kanban/Tasks.md` (не читать всю доску целиком, если задач много).
- Переносит карточку в колонку **Work** и **снимает отметку** (`[ ]`).

**Правила для агентов:**

- Пиши в wiki-файлы задач свободно, но **кратко** — пара строк, не абзацы ради одной мысли.
- Колонки **Check нет**: не переносить карточку в Done самому. Когда код готов — оставить в **Work** и дописать **в конец карточки** (её wiki-файла) раздел `## Проверить руками`: шаги, актор/предмет, ожидаемое поведение. Общей заметки с проверками (вроде «Тесты») нет — проверки живут в своей карточке. В Done карточку двигает владелец.
  - Для **самодостаточных** коротких задач без wiki-файла проверка должна быть понятна из **названия** карточки.
  - Если шаги проверки (или любые детали) **не помещаются в название** — создай `docs/Kanban/<имя>.md`, перепиши карточку как `- [ ] [[имя]]` и запиши детали в файл.
- Долгоживущую доку по реализации — в `docs/code/`, не в Kanban.

## Листы Application V2 (шпаргалка)

При задачах и багах, связанных с листами документов (Item/Actor) в Application V2:

- **Сначала сверяться с `docs/code/guides/APP_V2_SHEET_PATTERNS.md`**: там описаны проверенные решения (кнопки, сохранение вкладки, удаление ключей в документе).
- Если после дебага проблемы вида «кнопка должна нажиматься, а не нажимается», «вкладка сбрасывается», «удаление не сохраняется» и т.п. найдено решение, которого **нет** в этой доке — **предложить пользователю добавить его в `docs/code/guides/APP_V2_SHEET_PATTERNS.md`**, чтобы нарабатывать шпаргалку под специфику проекта.

## Паттерны проекта, на которые стоит ориентироваться

- **Большие подсистемы живут в `module/helpers/*`**, а вход в них — из `module/spaceholder.mjs`.
- **Флаги (`flags.spaceholder.*`) активно используются** для хранения состояния (фракции, токен-указатель, journal-check и т.п.).
- **Глобальная карта, хронология, события, очки прогресса** — в модуле Azimuth (`Data/modules/azimuth`, свой репозиторий и свои тесты `npm test`), в системе их кода нет. Связь двусторонняя: система открывает реестры (`integration-registry.mjs`) и спрашивает модуль о том, что ему принадлежит; модуль наполняет реестры тем, что относится к интерфейсу системы. Подробно — `docs/code/reference/AZIMUTH_INTEGRATION.md`.
- **`helpers/legacy/*`**: не расширяйте и не рефакторьте по пути, если задача не про это.

## Наследие исходного форка (низкий приоритет)

Не удаляем из репозитория, но **не дорабатываем и не «причёсываем» без отдельной просьбы** — внутри возможен нетронутый мусор или случайно затронутый хлам от форка.

- **Типы Item `feature` и `spell`** — записи в `template.json`, листы/шаблоны под эти типы. Активная разработка под них не ведётся, пока явно не попросят.

## Тестирование и проверка изменений

- В репозитории нет единого тест-раннера. Возможны точечные Node-скрипты (`test-*.js` в корне) или ручная проверка в Foundry.
- Изменения UI, хуков и механики агент проверяет сам в живом Foundry (см. ниже). Владельцу остаются вопросы вкуса и то, что агент проверить не смог.
- **Ручные проверки пишем в конце карточки задачи** (раздел `## Проверить руками` в `docs/Kanban/<карточка>.md`, пункты — чекбоксы `- [ ]`; общего списка нет) **и пишем понятными:** что именно сделать (на каком токене, вкладке, какую кнопку нажать) и что должно получиться. Перед тем как записать или выдать пользователю список проверок, сверить его с кодом: пункт должен быть актуален. Непонятный или устаревший пункт — переписать или убрать.
- **Обратная совместимость по умолчанию не нужна** (проект в разработке): не делаем миграций, алиасов и «регресс»-проверок, если об этом не просили. Если кажется, что совместимость может понадобиться, — спросить, нужна ли она.
- В системе **нет бросков характеристик** (`d20 + мод`): не добавлять и не тестировать.

### Живая проверка в Foundry (делает агент)

- **Вход:** `http://localhost:30000`, встроенный браузер. Пользователь `Gamemaster`, **пароля нет**. Мир для проверок — **Dev1**. Если сервер не отвечает, попросить владельца его запустить.
- **Второй клиент (игрок):** вкладка на `http://127.0.0.1:30000`, пользователь `User1`. Другой адрес нужен, чтобы сессии не смешались. Фоновая вкладка тормозит анимацию: перед проверкой вывести её вперёд.
- **Готовая сцена:** «Полигон (проверка)» в Dev1, на ней бойцы с разным оружием.
- **Что перезагружать:** после правок JS, шаблонов, стилей и `lang/` — F5; после `template.json` и `system.json` — перезапуск сервера; паки собираются при закрытом Foundry.
- **Миры на этом ПК — тестовые, Dev1 и любой другой.** Их содержимое не важно: копии не нужны, менять, ломать и удалять можно без спроса.
- **Ценно то, что лежит в компендиумах** (`pack-src/` и генераторы в `scripts/`): оттуда карты, предметы и актёры импортируются в любой мир. Предмет, актёр или карта, которых в компендиумах нет, созданы ради тестов и ценности не представляют, если владелец отдельно не сказал обратного.

## Коммиты и релизы

- Сообщения коммитов — короткие, описательные, обычно на английском (исторически).
- Не делайте push автоматически.
- Релизы делаются через `release.ps1` (обновляет `system.json`, формирует ассеты и т.д.).

---

**Совместимость:** Foundry VTT v14+