/**
 * Color helpers shared by the UI
 */

/**
 * Parses a #RRGGBB color
 * @param {string} hex - Color string
 * @param {number[]} [fallback] - RGB used when parsing fails
 * @returns {number[]} [r, g, b]
 */
export function hexToRgb(hex, fallback = [30, 30, 30]) {
  const match = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/iu.exec(hex || "");
  if (!match) {
    return fallback;
  }
  return match.slice(1, 4).map((part) => parseInt(part, 16));
}

/**
 * Builds a CSS rgba() value
 * @param {string} hex - #RRGGBB color
 * @param {number} alpha - Opacity between 0 and 1
 * @param {number[]} [fallback] - RGB used when parsing fails
 * @returns {string} CSS color
 */
export function rgba(hex, alpha, fallback) {
  const [r, g, b] = hexToRgb(hex, fallback);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Builds a box-shadow declaration from the shadow settings
 * @param {Gio.Settings} settings - Extension settings
 * @param {string} [prefix="shadow"] - "shadow" or "message-shadow"
 * @returns {string} CSS declaration
 */
export function shadowCss(settings, prefix = "shadow") {
  const color = rgba(
    settings.get_string(`${prefix}-color`),
    settings.get_double(`${prefix}-opacity`),
    [0, 0, 0]
  );
  const x = settings.get_double(`${prefix}-offset-x`);
  const y = settings.get_double(`${prefix}-offset-y`);
  const blur = settings.get_double(`${prefix}-blur`);
  return `box-shadow: ${x}px ${y}px ${blur}px ${color};`;
}
