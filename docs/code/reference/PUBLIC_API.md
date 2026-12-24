---
doc-type: reference
status: current
tags:
  - sh-code-doc/reference
  - sh-code-doc/status/current
---

# Публичный API (`game.spaceholder`)

Методы и менеджеры, которые система публикует для макросов и внешних пакетов.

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
  - `game.spaceholder.getTags(doc)` — id действующих тегов актёра или предмета; `hasTag(doc, tag)` — «это X?» (`TAGS.md`)
  - `game.spaceholder.getSkillEffect(actor, nodeId)` — взвешенное среднее 0–10 по цепочке от корня (нули не схлопываются)
  - `game.spaceholder.getSkillLevel(actor, nodeId)` — уровень узла пресета или extra (0–10)
  - `game.spaceholder.getSkillPath(nodeId)` — предки пресет-узла от корня
- Анатомия / группы:
  - `game.spaceholder.getGroupAbility(actor, groupId)` — sum currentHp / sum maxHp (0–1)
  - `game.spaceholder.getAnatomyGroups(actor)`, `getGroupsByType(actor, type)`, `getPartGroups(actor, slotRef)`

Новый публичный метод — изменение внешнего API: запишите его здесь и держите сигнатуру стабильной.
