/**
 * Token Controls Helper
 * Добавляет пользовательские кнопки в панель Token Controls
 */
import { refreshAimingArcOverlays } from './aiming-arc-overlay.mjs';
import { HIT_PICKER_SETTING, isHitPickerOn, registerHitPickerSetting } from './hit-part-picker.mjs';

const MODULE_NS = 'spaceholder';
const AIMING_ARC_SETTING = 'aimingArc.showOnHover';

// OLD SYSTEM DISABLED 2025-10-28
// import { AimingDialog } from './old-aiming-dialog.mjs';

/**
 * Регистрирует пользовательские кнопки в Token Controls
 */
export function registerTokenControlButtons() {
  console.log('SpaceHolder | Registering custom Token Control buttons');
  game.settings.register(MODULE_NS, AIMING_ARC_SETTING, {
    name: 'SPACEHOLDER.TokenControls.AimingArcHoverTool.Title',
    hint: 'SPACEHOLDER.TokenControls.AimingArcHoverTool.Hint',
    scope: 'client',
    config: false,
    type: Boolean,
    default: false,
    onChange: () => {
      refreshAimingArcOverlays();
    },
  });
  registerHitPickerSetting();
}

/**
 * Устанавливает хуки для Token Controls
 */
export function installTokenControlsHooks() {
  // Хук для добавления пользовательских кнопок в Token Controls
  Hooks.on('getSceneControlButtons', (controls) => {
    try {
      const tokenControls = resolveTokenControlsGroup(controls);
      if (!tokenControls) {
        console.warn('SpaceHolder | Token controls group not found');
        return;
      }

      addCustomButtons(tokenControls);
    } catch (error) {
      console.error('SpaceHolder | Error in getSceneControlButtons hook:', error);
    }
  });
}

/**
 * Найти группу Token Controls в различных форматах Foundry.
 */
function resolveTokenControlsGroup(controls) {
  // В v11/v12 часто массив, в других окружениях может быть объект
  if (Array.isArray(controls)) {
    return controls.find((c) => c?.name === 'token' || c?.name === 'tokens') || null;
  }

  if (controls && typeof controls === 'object') {
    return controls.tokens || controls.token || null;
  }

  return null;
}

/**
 * Добавить пользовательские кнопки в Token Controls.
 */
function addCustomButtons(tokenControls) {
  if (!tokenControls) {
    console.error('SpaceHolder | tokenControls is null or undefined');
    return;
  }

  const addedAiming = upsertTool(tokenControls, {
    name: 'aiming-tool',
    title: game.i18n.localize('SPACEHOLDER.TokenControls.AimingTool.Title'),
    icon: 'fas fa-bullseye',
    onChange: (event, isActive) => handleAimingToolChange(resolveToolActive(event, isActive)),
    button: true,
    order: 10,
  });
  const addedAimingArcHover = upsertTool(tokenControls, {
    name: 'aiming-arc-hover',
    title: game.i18n.localize('SPACEHOLDER.TokenControls.AimingArcHoverTool.Title'),
    icon: 'fas fa-draw-polygon',
    toggle: true,
    active: isAimingArcHoverEnabled(),
    onChange: (event, isActive) => handleAimingArcHoverToolChange(resolveToolActive(event, isActive)),
    order: 11,
  });
  const addedArmorTester = game.user?.isGM ? upsertTool(tokenControls, {
    name: 'armor-penetration-tester',
    title: game.i18n.localize('SPACEHOLDER.ArmorTester.Tabs.Projectiles'),
    icon: 'fas fa-shield-halved',
    onChange: () => openArmorTester(),
    button: true,
    order: 12,
  }) : false;
  const addedHitPicker = game.user?.isGM ? upsertTool(tokenControls, {
    name: 'hit-part-picker',
    title: game.i18n.localize('SPACEHOLDER.TokenControls.HitPickerTool.Title'),
    icon: 'fas fa-person-rays',
    toggle: true,
    active: isHitPickerOn(),
    onChange: (event, isActive) => game.settings.set(MODULE_NS, HIT_PICKER_SETTING, resolveToolActive(event, isActive) === true),
    order: 12.5,
  }) : false;
  const addedSkipTime = game.user?.isGM ? upsertTool(tokenControls, {
    name: 'skip-personal-time',
    title: game.i18n.localize('SPACEHOLDER.TokenControls.SkipTime.Title'),
    icon: 'fas fa-hourglass-half',
    onChange: () => openSkipPersonalTime(),
    button: true,
    order: 13,
  }) : false;
  const addedHackMinigame = upsertTool(tokenControls, {
    name: 'hack-minigame',
    title: game.i18n.localize('SPACEHOLDER.TokenControls.HackMinigame.Title'),
    icon: 'fas fa-laptop-code',
    onChange: () => openHackMinigame(),
    button: true,
    order: 14,
  });
  const addedLockpickMinigame = upsertTool(tokenControls, {
    name: 'lockpick-minigame',
    title: game.i18n.localize('SPACEHOLDER.TokenControls.LockpickMinigame.Title'),
    icon: 'fas fa-key',
    onChange: () => openLockpickMinigame(),
    button: true,
    order: 15,
  });

  if (addedAiming || addedAimingArcHover || addedArmorTester || addedHitPicker || addedSkipTime || addedHackMinigame || addedLockpickMinigame) {
    console.log('SpaceHolder | Added custom Token Control buttons');
  }
}

/**
 * Добавить инструмент в tokenControls.tools (object или array) без дублей.
 */
function upsertTool(tokenControls, tool) {
  if (!tokenControls.tools) {
    // Предпочитаем объект-формат (как в нашем global-map-ui)
    tokenControls.tools = {};
  }

  const tools = tokenControls.tools;

  if (Array.isArray(tools)) {
    const exists = tools.some((t) => t?.name === tool.name);
    if (exists) return false;
    tools.push(tool);
    return true;
  }

  if (typeof tools === 'object') {
    if (tools[tool.name]) return false;
    tools[tool.name] = tool;
    return true;
  }

  console.error('SpaceHolder | tokenControls.tools has unsupported type:', tools);
  return false;
}

/**
 * Обработчик изменения состояния кнопки прицеливания
 */
function handleAimingToolChange(isActive) {
  console.log('SpaceHolder | Aiming Tool changed! Active:', isActive);
  
  if (isActive) {
    // Кнопка активирована - показываем диалог
    showAimingDialog();
  }
  // При деактивации ничего не делаем
}

function handleAimingArcHoverToolChange(isActive) {
  const next = !!isActive;
  game.settings.set(MODULE_NS, AIMING_ARC_SETTING, next).catch((err) => {
    console.error('SpaceHolder | Failed to update aiming arc hover setting:', err);
    ui.notifications?.error?.(game.i18n.localize('SPACEHOLDER.TokenControls.Messages.ToggleAimingArcHoverFailed'));
  });
}

function isAimingArcHoverEnabled() {
  try {
    return !!game.settings.get(MODULE_NS, AIMING_ARC_SETTING);
  } catch (_) {
    return false;
  }
}

function resolveToolActive(eventMaybe, activeMaybe) {
  if (typeof activeMaybe === 'boolean') return activeMaybe;
  if (typeof eventMaybe === 'boolean') return eventMaybe;
  return false;
}

/**
 * Показать диалог настройки прицеливания
 */
function showAimingDialog() {
  const controlled = canvas.tokens.controlled;

  if (controlled.length === 0) {
    ui.notifications.warn(game.i18n.localize('SPACEHOLDER.TokenControls.Messages.SelectToken'));
    deactivateAimingTool();
    return;
  }

  if (controlled.length > 1) {
    ui.notifications.warn(game.i18n.localize('SPACEHOLDER.TokenControls.Messages.SelectOneToken'));
    deactivateAimingTool();
    return;
  }

  const token = controlled[0];

  // Ленивая загрузка менеджера прицеливания
  import('./aiming-manager.mjs')
    .then(({ AimingManager }) => {
      const manager = game.spaceholder?.aimingManager || new AimingManager();
      if (game.spaceholder && !game.spaceholder.aimingManager) {
        game.spaceholder.aimingManager = manager;
      }
      manager.showAimingDialog(token).finally(() => {
        // Не держим ссылку, менеджер сам повесит события при старте
        deactivateAimingTool();
      });
    })
    .catch((err) => {
      console.error('SpaceHolder | Failed to load AimingManager:', err);
      ui.notifications.error(game.i18n.localize('SPACEHOLDER.TokenControls.Messages.LoadError'));
      deactivateAimingTool();
    });
}

function openArmorTester() {
  import('./damage/armor-penetration-tester-app.mjs')
    .then(({ openArmorPenetrationTesterApp }) => {
      openArmorPenetrationTesterApp();
    })
    .catch((err) => {
      console.error('SpaceHolder | Failed to load Armor Penetration Tester:', err);
      ui.notifications?.error?.(game.i18n.localize('SPACEHOLDER.ArmorTester.Messages.OpenFailed'));
    });
}

function openSkipPersonalTime() {
  import('./actions/personal-time.mjs')
    .then(({ openSkipPersonalTimeDialog }) => openSkipPersonalTimeDialog())
    .catch((err) => {
      console.error('SpaceHolder | Failed to open Skip Time dialog:', err);
      ui.notifications?.error?.(game.i18n.localize('SPACEHOLDER.TokenControls.SkipTime.OpenFailed'));
    });
}

function openHackMinigame() {
  import('./minigames/hack/hack-generate-dialog.mjs')
    .then(({ openHackGenerateDialog }) => openHackGenerateDialog())
    .catch((err) => {
      console.error('SpaceHolder | Failed to open hack minigame:', err);
      ui.notifications?.error?.(game.i18n.localize('SPACEHOLDER.HackMinigame.Messages.OpenFailed'));
    });
}

function openLockpickMinigame() {
  import('./minigames/lockpick/lockpick-generate-dialog.mjs')
    .then(({ openLockpickGenerateDialog }) => openLockpickGenerateDialog())
    .catch((err) => {
      console.error('SpaceHolder | Failed to open lockpick minigame:', err);
      ui.notifications?.error?.(game.i18n.localize('SPACEHOLDER.LockpickMinigame.Messages.OpenFailed'));
    });
}

/**
 * Деактивировать кнопку прицеливания
 */
function deactivateAimingTool() {
  // Получаем ссылку на систему управления сценой
  const sceneControls = ui.controls;
  if (sceneControls && typeof sceneControls.activate === 'function') {
    // Переключаемся на стандартную группу с инструментом выбора
    sceneControls.activate({ control: 'tokens', tool: 'select' });
  }
}
