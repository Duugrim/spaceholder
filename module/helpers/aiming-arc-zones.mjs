/**
 * Zones of the aiming arc of an actor: its own arcs, the ergonomics of the weapon, the steps of aiming. One answer
 * for the shot (`aiming-manager.mjs`) and for the picture around the token (`aiming-arc-overlay.mjs`).
 */

import { applyErgonomicsToArcs } from './weapon/weapon-model.mjs';
import { aimStepsOf, narrowArcs } from './aim-steps.mjs';
import { hipZones } from './hip-fire.mjs';

/**
 * @param {Actor|null|undefined} actor
 * @param {object|null} [ergo] normalized ergonomics of the weapon, with the modifiers of its mode;
 *   `hipFire`: a shot from the hip
 * @returns {{ zones: number[], visiblePerSideDeg: number, allowedPerSideDeg: number, deadZoneDeg: number }} `zones`:
 *   degrees of each zone on one shoulder, the purple one first; `allowedPerSideDeg`: how far the aim line may go
 */
export function resolveAimingArcZones(actor, ergo = null) {
  const cfg = globalThis.CONFIG?.SPACEHOLDER?.aimingArc ?? {};
  const standardZoneCount = Math.max(1, Number(cfg.standardZoneCount) || 4);
  const defaults = Array.isArray(cfg.defaultZoneWeights) ? cfg.defaultZoneWeights : [5, 15, 25, 30];
  const aimingArc = actor?.system?.aimingArc ?? {};
  const legacyZones = Array.isArray(aimingArc.zoneHalfDegrees) ? aimingArc.zoneHalfDegrees : [];
  const rawWeights = Array.isArray(aimingArc.zoneWeights) ? aimingArc.zoneWeights : [];
  const purpleRaw = Number(aimingArc.purpleZoneDeg);
  const defaultPurple = Math.max(0, Number(cfg.defaultPurpleZoneDeg) || 0);
  const legacyPurple = Number(legacyZones[0]);
  const purpleZoneDeg = Number.isFinite(purpleRaw)
    ? Math.max(0, purpleRaw)
    : (Number.isFinite(legacyPurple) ? Math.max(0, legacyPurple) : defaultPurple);
  const totalArcRaw = Number(aimingArc.totalArcDeg);
  const defaultTotalArc = Math.max(0, Number(cfg.defaultTotalArcDeg) || 90);
  const totalArcFromLegacy = legacyZones.slice(1).reduce((sum, val) => sum + Math.max(0, Number(val) || 0), 0);
  const totalArcDeg = Number.isFinite(totalArcRaw)
    ? Math.max(0, totalArcRaw)
    : (totalArcFromLegacy > 0 ? totalArcFromLegacy : defaultTotalArc);
  const weights = [];
  const weightOffset = rawWeights.length >= standardZoneCount + 1 ? 1 : 0;
  for (let i = 0; i < standardZoneCount; i += 1) {
    const n = Number(rawWeights[i + weightOffset] ?? legacyZones[i + 1] ?? defaults[i] ?? 0);
    weights.push(Number.isFinite(n) ? Math.max(0, n) : 0);
  }
  const deadRaw = Number(aimingArc.deadZoneDeg);
  const deadZoneDeg = Number.isFinite(deadRaw)
    ? Math.max(0, deadRaw)
    : Math.max(0, Number(cfg.defaultDeadZoneDeg) || 0);

  const arcs = narrowArcs(
    applyErgonomicsToArcs({ purpleZoneDeg, totalArcDeg, weights, deadZoneDeg }, ergo),
    aimStepsOf(actor),
  );

  const weightSum = arcs.weights.reduce((sum, w) => sum + w, 0);
  const standardZones = [];
  for (let i = 0; i < standardZoneCount; i += 1) {
    const zone = weightSum > 0 ? (arcs.totalArcDeg * (arcs.weights[i] ?? 0)) / weightSum : 0;
    standardZones.push(Math.max(0, Number(zone) || 0));
  }
  const usualZones = [arcs.purpleZoneDeg, ...standardZones];
  const zones = ergo?.hipFire ? hipZones(usualZones) : usualZones;
  const visiblePerSideDeg = Math.max(0, 180 - arcs.deadZoneDeg);
  const zoneSum = zones.reduce((sum, z) => sum + Math.max(0, Number(z) || 0), 0);
  const allowedPerSideDeg = Math.min(visiblePerSideDeg, zoneSum > 0 ? zoneSum : visiblePerSideDeg);
  return { zones, visiblePerSideDeg, allowedPerSideDeg, deadZoneDeg: arcs.deadZoneDeg };
}
