import assert from 'node:assert/strict';
import test from 'node:test';
import { compileLayerCss, parseAnyColor, parseGradientCssToLayers } from '../src/core/gradientEngine.js';

test('accepts CSS hex lengths and rounds percentage channels to the nearest byte', () => {
  for (const invalid of ['#ab', '#12345', '#1234567']) assert.equal(parseAnyColor(invalid), null);
  for (const valid of ['#abc', '#abc8', '#aabbcc', '#aabbcc88']) {
    assert.equal(parseAnyColor(valid).hex, '#AABBCC');
  }
  assert.equal(parseAnyColor('rgb(50% 0% 100%)').hex, '#8000FF');
});

test('preserves repeating gradients and still exports layers saved before the repeating flag existed', () => {
  for (const kind of ['linear', 'radial', 'conic']) {
    const [layer] = parseGradientCssToLayers(`repeating-${kind}-gradient(#000 0%, #fff 15%)`);
    assert.ok(compileLayerCss(layer).startsWith(`repeating-${kind}-gradient(`));
    delete layer.repeating;
    assert.ok(compileLayerCss(layer).startsWith(`${kind}-gradient(`));
  }
});
