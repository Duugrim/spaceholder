import { ToastStack, buildStatusToast } from '../helpers/status-toast.mjs';

/** Lines of status text already floating off each token, so that simultaneous ones stack. */
const toastStack = new ToastStack();

/**
 * ActiveEffect of the system. The only difference from Foundry's own: the text that floats off a token when
 * a status comes on or goes off is small and stacked (`helpers/status-toast.mjs`).
 * @extends {foundry.documents.ActiveEffect}
 */
export class SpaceHolderActiveEffect extends foundry.documents.ActiveEffect {
  /**
   * Same trigger as the stock method (an effect that carries statuses or changes, a visible token), the
   * respect for the «scrolling status text» client setting stays inside `createScrollingText`.
   * @override
   * @param {boolean} enabled the effect is on now
   */
  _displayScrollingStatus(enabled) {
    if (!(this.statuses.size || this.system.changes.length)) return;
    const actor = this.target;
    if (typeof actor?.getActiveTokens !== 'function') return;
    const anchors = CONST.TEXT_ANCHOR_POINTS;
    for (const token of actor.getActiveTokens(true)) {
      if (!token.visible || token.document.isSecret) continue;
      const line = toastStack.claim(`${token.id}:${enabled ? 'on' : 'off'}`);
      const { origin, content, options } = buildStatusToast({
        enabled,
        name: this.name,
        center: token.center,
        height: token.h,
        above: Math.max(0, -(token.nameTag?.visible ? token.nameTag.y : (token._nameTagStripTop ?? 0))),
        line,
        uiScale: canvas.dimensions.uiScale,
        anchors,
      });
      canvas.interface.createScrollingText(origin, content, options);
    }
  }
}
