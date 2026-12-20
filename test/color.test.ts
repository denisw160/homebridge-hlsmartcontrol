import { describe, expect, it } from 'vitest';
import { channelsToHsv, hsvToChannels } from '../src/color';

describe('color conversion', () => {
  // [h, s, v], [white, blue, green, red]
  it.each([
    [[0, 100, 100], [0, 0, 0, 100]],
    [[60, 100, 100], [0, 0, 100, 100]],
    [[120, 100, 100], [0, 0, 100, 0]],
    [[240, 100, 50], [0, 50, 0, 0]],
    [[300, 100, 100], [0, 100, 0, 100]],
    [[0, 50, 100], [0, 50, 50, 100]],
    [[0, 0, 100], [0, 100, 100, 100]],
    [[0, 0, 0], [0, 0, 0, 0]],
  ])('converts HSV %j to channels %j and back', ([h, s, v], [white, blue, green, red]) => {
    expect(hsvToChannels({ h, s, v })).toEqual({ white, blue, green, red });
    expect(channelsToHsv({ white, blue, green, red })).toEqual({ h, s, v });
  });

  it('treats hue 360 like 0', () => {
    expect(hsvToChannels({ h: 360, s: 100, v: 100 })).toEqual({ white: 0, blue: 0, green: 0, red: 100 });
  });

  it('shows the white LED as white light', () => {
    expect(channelsToHsv({ white: 70, blue: 0, green: 0, red: 0 })).toEqual({ h: 0, s: 0, v: 70 });
  });
});
