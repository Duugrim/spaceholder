/**
 * Define a set of template paths to pre-load
 * Pre-loaded templates are compiled and cached for fast access when rendering
 */
export const preloadHandlebarsTemplates = async function () {
  return foundry.applications.handlebars.loadTemplates([
    // Actor partials.
    'systems/spaceholder/templates/actor/parts/actor-features.hbs',
    'systems/spaceholder/templates/actor/parts/actor-items.hbs',
    'systems/spaceholder/templates/actor/parts/actor-loot-items.hbs',
    'systems/spaceholder/templates/actor/parts/actor-spells.hbs',
    'systems/spaceholder/templates/actor/parts/actor-health.hbs',
    'systems/spaceholder/templates/actor/parts/actor-injuries.hbs',
    'systems/spaceholder/templates/actor/parts/injury/injury-description.hbs',
    'systems/spaceholder/templates/actor/parts/actor-inventory.hbs',
    'systems/spaceholder/templates/actor/parts/actor-effects.hbs',
    'systems/spaceholder/templates/actor/parts/actor-actions.hbs',
    'systems/spaceholder/templates/actor/parts/actor-free-action-dialog.hbs',
    'systems/spaceholder/templates/actor/parts/actor-held-items.hbs',
    'systems/spaceholder/templates/actor/parts/actor-item-action-chips.hbs',
    'systems/spaceholder/templates/actor/parts/actor-aiming-arc.hbs',
    'systems/spaceholder/templates/actor/parts/actor-abilities-dialog.hbs',
    'systems/spaceholder/templates/actor/parts/actor-stats-derived-physical-body.hbs',
    'systems/spaceholder/templates/actor/parts/actor-stats-derived-coordination-mental-resources.hbs',
    'systems/spaceholder/templates/actor/parts/actor-skills.hbs',
    'systems/spaceholder/templates/actor/parts/actor-skills-node.hbs',
    'systems/spaceholder/templates/actor/parts/actor-skills-level.hbs',
    'systems/spaceholder/templates/actor/parts/actor-skills-inspect.hbs',
    'systems/spaceholder/templates/actor/parts/actor-character-header.hbs',
    'systems/spaceholder/templates/partials/sh-tab-banner.hbs',
    'systems/spaceholder/templates/partials/sh-tag-row.hbs',
    'systems/spaceholder/templates/partials/sh-item-glyph.hbs',
    'systems/spaceholder/templates/partials/sh-charge-gauge.hbs',
    'systems/spaceholder/templates/partials/sh-inventory-kind-strip.hbs',
    // Item partials
    'systems/spaceholder/templates/item/parts/item-sheet-header.hbs',
    'systems/spaceholder/templates/item/parts/item-description-prosemirror.hbs',
    'systems/spaceholder/templates/item/parts/item-effects.hbs',
    'systems/spaceholder/templates/item/parts/item-actions.hbs',
    'systems/spaceholder/templates/item/parts/item-action-dialog.hbs',
    'systems/spaceholder/templates/item/parts/item-weapon-v3-tab.hbs',
    'systems/spaceholder/templates/item/parts/item-weapon-v3-dialog.hbs',
    'systems/spaceholder/templates/item/parts/item-weapon-v3-edit-ergonomics.hbs',
    'systems/spaceholder/templates/item/parts/item-weapon-v3-edit-line.hbs',
    'systems/spaceholder/templates/item/parts/item-weapon-v3-edit-blocks.hbs',
    'systems/spaceholder/templates/item/parts/item-weapon-v3-edit-modes.hbs',
    'systems/spaceholder/templates/item/parts/item-weapon-v3-damage.hbs',
    'systems/spaceholder/templates/item/parts/item-ammo-v3-tab.hbs',
    'systems/spaceholder/templates/item/parts/item-container.hbs',
    'systems/spaceholder/templates/item/parts/item-container-footer.hbs',
    'systems/spaceholder/templates/item/parts/item-material-attributes.hbs',
    // Damage tools
    'systems/spaceholder/templates/damage/armor-penetration-tester-app.hbs',
    'systems/spaceholder/templates/damage/penetration-view.hbs',
    'systems/spaceholder/templates/damage/penetration-overlay-card.hbs',
    'systems/spaceholder/templates/damage/parts/penetration-group.hbs',
    'systems/spaceholder/templates/damage/parts/penetration-flow.hbs',
    // Minigames
    'systems/spaceholder/templates/minigames/hack-minigame-app.hbs',
    'systems/spaceholder/templates/minigames/lockpick-minigame-app.hbs',
    // HUD
    'systems/spaceholder/templates/hud/token-quick-hud.hbs',
    'systems/spaceholder/templates/hud/token-inspect.hbs',
    // GM actions
    'systems/spaceholder/templates/gm-actions/queue-dialog.hbs',
  ]);
};
