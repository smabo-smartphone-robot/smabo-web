import { describe, expect, it } from 'vitest';
import { guideUrl } from './guideUrl';

describe('guideUrl', () => {
  it('opens the English guide at /guides/', () => {
    expect(guideUrl('arm', 'en')).toBe('https://smabo-smartphone-robot.github.io/guides/arm/');
  });
  it('opens the Japanese guide at /ja/guides/', () => {
    expect(guideUrl('arm', 'ja')).toBe('https://smabo-smartphone-robot.github.io/ja/guides/arm/');
  });
});
