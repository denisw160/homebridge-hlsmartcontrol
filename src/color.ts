/**
 * Values of the four LED channels of the lamp, each in [0..100].
 */
export interface Channels {
  white: number;
  blue: number;
  green: number;
  red: number;
}

/**
 * Color as used by HomeKit: hue in [0..360], saturation and brightness (value) in [0..100].
 */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

export const CHANNELS_OFF: Channels = { white: 0, blue: 0, green: 0, red: 0 };
export const CHANNELS_FULL: Channels = { white: 100, blue: 100, green: 100, red: 100 };

/**
 * Is at least one LED channel on?
 */
export function isOn(channels: Channels): boolean {
  return channels.white + channels.blue + channels.green + channels.red > 0;
}

/**
 * Compare the values of all channels.
 */
export function equalChannels(a: Channels, b: Channels): boolean {
  return a.white === b.white && a.blue === b.blue && a.green === b.green && a.red === b.red;
}

/**
 * Converts the LED channels to the HomeKit color. The white LED is treated as an equal part of red, green and blue.
 */
export function channelsToHsv(channels: Channels): Hsv {
  const r = Math.min(100, channels.red + channels.white);
  const g = Math.min(100, channels.green + channels.white);
  const b = Math.min(100, channels.blue + channels.white);
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);

  let h = 0;
  if (delta > 0) {
    if (max === r) {
      h = (g - b) / delta;
    } else if (max === g) {
      h = 2 + (b - r) / delta;
    } else {
      h = 4 + (r - g) / delta;
    }
    h = (h * 60 + 360) % 360;
  }

  return {
    h: Math.round(h),
    s: max === 0 ? 0 : Math.round(delta / max * 100),
    v: Math.round(max),
  };
}

/**
 * Converts the HomeKit color to the LED channels. Only the colored LEDs are used, white is always off.
 */
export function hsvToChannels(hsv: Hsv): Channels {
  const s = hsv.s / 100;
  const channel = (n: number): number => {
    const k = (n + hsv.h / 60) % 6;
    return Math.round(hsv.v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return { white: 0, blue: channel(1), green: channel(3), red: channel(5) };
}
