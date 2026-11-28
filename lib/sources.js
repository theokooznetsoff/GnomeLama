/**
 * Helpers for main loop sources (timeouts and idles).
 *
 * Every source added through these helpers is removed when its owner is
 * destroyed, so nothing keeps running after the extension is disabled.
 */
import GLib from "gi://GLib";

/**
 * Tracks the main loop sources created by one component.
 * Call clear() from the component's destroy().
 */
export class SourceTracker {
  constructor() {
    this._ids = new Set();
  }

  /**
   * Adds a timeout. The callback may return true to keep it running.
   * @param {number} ms - Interval in milliseconds
   * @param {Function} callback - Function to run
   * @returns {number} Source id
   */
  timeout(ms, callback) {
    const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () =>
      this._run(id, callback)
    );
    this._ids.add(id);
    return id;
  }

  /**
   * Adds an idle callback. The callback may return true to keep it running.
   * @param {Function} callback - Function to run
   * @returns {number} Source id
   */
  idle(callback) {
    const id = GLib.idle_add(GLib.PRIORITY_DEFAULT, () =>
      this._run(id, callback)
    );
    this._ids.add(id);
    return id;
  }

  /**
   * Removes a single source created by this tracker.
   * @param {number} id - Source id
   */
  remove(id) {
    if (id && this._ids.delete(id)) {
      GLib.Source.remove(id);
    }
  }

  /**
   * Removes every pending source.
   */
  clear() {
    for (const id of this._ids) {
      GLib.Source.remove(id);
    }
    this._ids.clear();
  }

  _run(id, callback) {
    if (callback() === true) {
      return GLib.SOURCE_CONTINUE;
    }
    this._ids.delete(id);
    return GLib.SOURCE_REMOVE;
  }
}

/**
 * Returns a SourceTracker that is cleared automatically when the actor is
 * destroyed. Used by widget factory functions that have no destroy() of
 * their own.
 * @param {Clutter.Actor} actor - Owner actor
 * @returns {SourceTracker} Tracker bound to the actor's lifetime
 */
export function trackerForActor(actor) {
  if (!actor._linuxCopilotSources) {
    const tracker = new SourceTracker();
    actor._linuxCopilotSources = tracker;
    actor.connect("destroy", () => {
      tracker.clear();
      delete actor._linuxCopilotSources;
    });
  }
  return actor._linuxCopilotSources;
}
