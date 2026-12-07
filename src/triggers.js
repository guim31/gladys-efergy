// -----------------------------------------------------------------------------
// Scene triggers (manifest `scene_triggers`, Gladys 5.1+).
//
// power_above_threshold: the power of the household crossed a level upwards.
// The scene filters only compare for equality, so the user picks a level in a
// fixed list, and the integration fires one event per level crossed, once:
// a level is armed again when the power drops 10 % below it. Unlike a device
// trigger "power above 3000 W", it does not fire again at every reading while
// the power stays high, and never on the first reading after a start.
//
// hub_offline: the hub stopped sending readings (no reading for 10 minutes,
// or Engage cannot reach it), once per outage, with the time of the last
// reading for the message.
// -----------------------------------------------------------------------------

export const POWER_TRIGGER = 'power_above_threshold';
export const OFFLINE_TRIGGER = 'hub_offline';

// Watts. The keys of the select: stable, a scene stores them.
export const POWER_LEVELS = [
  500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 12000,
];

const REARM_RATIO = 0.9;

/** Follows the power and tells which levels it just crossed upwards. */
export class ThresholdWatcher {
  constructor(levels = POWER_LEVELS) {
    this.levels = levels;
    /** Levels crossed and not re-armed yet; null before the first reading. */
    this.above = null;
  }

  /**
   * @param {number} power
   * @returns {number[]} the levels crossed by this reading
   */
  update(power) {
    if (typeof power !== 'number' || !Number.isFinite(power)) {
      return [];
    }
    if (this.above === null) {
      // First reading: the previous power is unknown, nothing was "crossed".
      this.above = new Set(this.levels.filter((level) => power >= level));
      return [];
    }
    const crossed = [];
    for (const level of this.levels) {
      if (this.above.has(level)) {
        if (power < level * REARM_RATIO) {
          this.above.delete(level);
        }
      } else if (power >= level) {
        this.above.add(level);
        crossed.push(level);
      }
    }
    return crossed;
  }

  reset() {
    this.above = null;
  }
}
