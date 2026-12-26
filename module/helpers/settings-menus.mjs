// Settings menus (submenus) for SpaceHolder (Application V2)

import { HIT_QUALITY_SETTING_KEYS } from './hit-quality.mjs';

const MODULE_NS = 'spaceholder';

class V2Base extends foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2) {
  static DEFAULT_OPTIONS = {
    ...super.DEFAULT_OPTIONS,
    tag: 'form',
    classes: ['spaceholder', 'settings-form'],
    position: { width: 480, height: 'auto' },
    form: {
      handler: null, // to be set by subclasses
      submitOnChange: false,
      closeOnSubmit: true,
    },
  };

  static async _applySettings(map) {
    for (const [key, value] of Object.entries(map)) {
      await game.settings.set(MODULE_NS, key, value);
    }
  }
}

export class TokenPointerSettingsApp extends V2Base {
  static DEFAULT_OPTIONS = {
    id: 'spaceholder-tokenpointer-settings',
    window: { title: 'SPACEHOLDER.TokenPointer.Settings.Title' },
    form: { handler: TokenPointerSettingsApp.onSubmit, submitOnChange: false, closeOnSubmit: true },
  };

  static PARTS = {
    form: { template: 'systems/spaceholder/templates/settings/tokenpointer.hbs' },
  };

  static async onSubmit(event, form, formData) {
    const data = formData.object; // flattened object
    const map = {};
    map['tokenpointer.color'] = String(data['tokenpointer.color']);
    map['tokenpointer.distance'] = Number(data['tokenpointer.distance']);
    map['tokenpointer.scale'] = Number(data['tokenpointer.scale']);
    map['tokenpointer.mode'] = Number(data['tokenpointer.mode']);
    map['tokenpointer.combatOnly'] = !!data['tokenpointer.combatOnly'];
    map['tokenpointer.hideOnDead'] = !!data['tokenpointer.hideOnDead'];
    map['tokenpointer.lockToGrid'] = !!data['tokenpointer.lockToGrid'];
    map['tokenpointer.flipHorizontal'] = !!data['tokenpointer.flipHorizontal'];
    map['tokenpointer.underToken'] = !!data['tokenpointer.underToken'];
    map['tokenpointer.pointerType'] = String(data['tokenpointer.pointerType']);
    await V2Base._applySettings(map);
  }

  async _prepareContext() {
    return {
      color: (game.settings.get(MODULE_NS, 'tokenpointer.color')?.css) ?? '#000000',
      distance: game.settings.get(MODULE_NS, 'tokenpointer.distance'),
      scale: game.settings.get(MODULE_NS, 'tokenpointer.scale'),
      mode: game.settings.get(MODULE_NS, 'tokenpointer.mode'),
      combatOnly: game.settings.get(MODULE_NS, 'tokenpointer.combatOnly'),
      hideOnDead: game.settings.get(MODULE_NS, 'tokenpointer.hideOnDead'),
      lockToGrid: game.settings.get(MODULE_NS, 'tokenpointer.lockToGrid'),
      flipHorizontal: game.settings.get(MODULE_NS, 'tokenpointer.flipHorizontal'),
      underToken: game.settings.get(MODULE_NS, 'tokenpointer.underToken'),
      pointerType: game.settings.get(MODULE_NS, 'tokenpointer.pointerType'),
    };
  }
}

export class TokenRotatorSettingsApp extends V2Base {
  static DEFAULT_OPTIONS = {
    id: 'spaceholder-tokenrotator-settings',
    window: { title: 'SPACEHOLDER.TokenRotator.Settings.Title' },
    form: { handler: TokenRotatorSettingsApp.onSubmit, submitOnChange: false, closeOnSubmit: true },
  };

  static PARTS = {
    form: { template: 'systems/spaceholder/templates/settings/tokenrotator.hbs' },
  };

  static async onSubmit(event, form, formData) {
    const data = formData.object;
    const map = {};
    map['tokenrotator.altSnapByDefault'] = !!data['tokenrotator.altSnapByDefault'];
    map['tokenrotator.smoothRotation'] = !!data['tokenrotator.smoothRotation'];
    map['tokenrotator.fastPreview'] = !!data['tokenrotator.fastPreview'];
    map['tokenrotator.rotationUpdateFrequency'] = Number(data['tokenrotator.rotationUpdateFrequency']);
    await V2Base._applySettings(map);
  }

  async _prepareContext() {
    return {
      altSnapByDefault: game.settings.get(MODULE_NS, 'tokenrotator.altSnapByDefault'),
      smoothRotation: game.settings.get(MODULE_NS, 'tokenrotator.smoothRotation'),
      fastPreview: game.settings.get(MODULE_NS, 'tokenrotator.fastPreview'),
      rotationUpdateFrequency: game.settings.get(MODULE_NS, 'tokenrotator.rotationUpdateFrequency'),
    };
  }
}

/** The GM's zones of a hit: how the place on the hitbox turns into the energy of the shot. */
export class HitQualitySettingsApp extends V2Base {
  static DEFAULT_OPTIONS = {
    id: 'spaceholder-hit-quality-settings',
    window: { title: 'SPACEHOLDER.Settings.HitQuality.Menu.Name' },
    form: { handler: HitQualitySettingsApp.onSubmit, submitOnChange: false, closeOnSubmit: true },
  };

  static PARTS = {
    form: { template: 'systems/spaceholder/templates/settings/hit-quality.hbs' },
  };

  static async onSubmit(event, form, formData) {
    const map = {};
    for (const [field, key] of Object.entries(HIT_QUALITY_SETTING_KEYS)) map[key] = Number(formData.object[field]);
    await V2Base._applySettings(map);
  }

  async _prepareContext() {
    const fields = Object.entries(HIT_QUALITY_SETTING_KEYS).map(([field, key]) => {
      const setting = game.settings.settings.get(`${MODULE_NS}.${key}`);
      return {
        field,
        name: setting.name,
        hint: setting.hint,
        min: setting.range.min,
        max: setting.range.max,
        value: game.settings.get(MODULE_NS, key),
      };
    });
    return { fields };
  }
}

export function registerSpaceholderSettingsMenus() {
  // Submenus under system settings
  game.settings.registerMenu(MODULE_NS, 'hit-quality-menu', {
    name: 'SPACEHOLDER.Settings.HitQuality.Menu.Name',
    label: 'SPACEHOLDER.Settings.HitQuality.Menu.Label',
    hint: 'SPACEHOLDER.Settings.HitQuality.Menu.Hint',
    icon: 'fa-solid fa-bullseye',
    type: HitQualitySettingsApp,
    restricted: true,
  });
  game.settings.registerMenu(MODULE_NS, 'tokenpointer-menu', {
    name: 'SPACEHOLDER.TokenPointer.Settings.Title',
    label: 'SPACEHOLDER.TokenPointer.Settings.MenuLabel',
    hint: 'SPACEHOLDER.TokenPointer.Settings.MenuHint',
    icon: 'fa-solid fa-location-arrow',
    type: TokenPointerSettingsApp,
    restricted: true,
  });
  game.settings.registerMenu(MODULE_NS, 'tokenrotator-menu', {
    name: 'SPACEHOLDER.TokenRotator.Settings.Title',
    label: 'SPACEHOLDER.TokenRotator.Settings.MenuLabel',
    hint: 'SPACEHOLDER.TokenRotator.Settings.MenuHint',
    icon: 'fa-solid fa-rotate',
    type: TokenRotatorSettingsApp,
    restricted: false,
  });
}
