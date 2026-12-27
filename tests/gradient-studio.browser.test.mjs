import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { after, before, describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const requestedLibrary = process.env.GRADIENT_STUDIO_PLAYWRIGHT;
let chromium;
try {
  ({ chromium } = require(requestedLibrary || 'playwright-core'));
} catch (error) {
  if (requestedLibrary || error.code !== 'MODULE_NOT_FOUND') throw error;
}
const executablePath = process.env.GRADIENT_STUDIO_CHROMIUM || chromium?.executablePath();
const skip = !chromium || (!process.env.GRADIENT_STUDIO_CHROMIUM && !existsSync(executablePath))
  ? '需要 playwright-core 和 Chromium。浏览器测试配置见 README。'
  : false;
const url = new URL('../gradient-studio.html', import.meta.url).href;
const css = 'linear-gradient(115deg, #182cff 0%, #974bff 19%, #fa4285 42%, #ff6b33 82%, #ffd992 100%)';
const store = 'ugcs_saved_schemes_v1';

describe('Gradient Studio · 离线工作台', { skip }, () => {
  let browser;
  before(async () => {
    browser = await chromium.launch({ headless: true, executablePath });
  });
  after(async () => browser?.close());

  async function open(t, viewport = { width: 1440, height: 900 }, hasTouch = false) {
    const context = await browser.newContext({ viewport, hasTouch, offline: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => {
      if (/^https?:/.test(req.url())) errors.push('外部请求 ' + req.url());
    });
    t.after(async () => {
      await context.close();
      assert.deepEqual(errors, []);
    });
    page.setDefaultTimeout(4000);
    // Capture the exact copy payload without reading or changing the system clipboard.
    await page.addInitScript(() => {
      document.execCommand = command => {
        if (command !== 'copy') return false;
        window.copied = document.activeElement.value;
        return true;
      };
      Object.defineProperty(navigator, 'clipboard', {
        value: { async writeText(text) { window.copied = text; } }
      });
    });
    await page.goto(url);
    return page;
  }

  async function importText(page, text = css) {
    await page.click('#openImportBtn');
    await page.fill('#importTextarea', text);
    await page.click('#confirmImportBtn');
    assert.equal(await page.isVisible('#importModal'), false, await page.textContent('#importErrorMsg'));
  }

  async function download(page, selector) {
    const event = page.waitForEvent('download');
    await page.click(selector);
    const result = await event;
    const stream = await result.createReadStream();
    const bytes = [];
    for await (const chunk of stream) bytes.push(chunk);
    return { filename: result.suggestedFilename(), text: Buffer.concat(bytes).toString('utf8') };
  }

  async function dragStop(page, index, fraction) {
    const thumb = await page.locator(`[data-thumb-idx="${index}"]`).boundingBox();
    const rail = await page.locator('#stopTrackRail').boundingBox();
    await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2);
    await page.mouse.down();
    await page.mouse.move(rail.x + rail.width * fraction, rail.y + rail.height / 2, { steps: 16 });
    assert.equal(await page.textContent('.is-dragging .stop-thumb-label'), Math.round(fraction * 100) + '%');
    assert.equal(await page.inputValue('#activeStopPosInput'), String(Math.round(fraction * 100)));
    await page.mouse.up();
  }

  it('首屏可直接调色。预览、引导和空白画板均可主动进入并返回', async t => {
    const page = await open(t);
    await page.waitForTimeout(400); // A previous release opened the tour after 260 ms.
    assert.equal(await page.isVisible('#onboardingOverlay'), false);
    assert.equal(await page.locator('.layer-card').count(), 4);
    assert.equal(await page.locator('[data-quick-preset]').count(), 6);
    assert.equal(await page.isVisible('#colorPlane'), true);
    assert.equal(await page.isVisible('#geometryGuides'), false);
    assert.equal(await page.locator('#rightPanelInspector .pane-scroll').evaluate(el => el.scrollHeight <= el.clientHeight), true);
    const box = await page.locator('#sandboxHost').boundingBox();
    await page.click('#previewBtn');
    assert.ok((await page.locator('#sandboxHost').boundingBox()).width > box.width);
    assert.equal(await page.isVisible('.studio-header'), false);
    await page.keyboard.press('Escape');
    assert.deepEqual(await page.locator('#sandboxHost').boundingBox(), box);
    await page.click('#openTourBtn');
    for (let i = 0; i < 6; i++) await page.click('#tourNextBtn');
    assert.equal(await page.isVisible('#onboardingOverlay'), false);
    await page.click('#newBlankCanvasBtn');
    assert.equal(await page.locator('.layer-card').count(), 0);
    await page.click('#undoBtn');
    assert.equal(await page.locator('.layer-card').count(), 4);
    assert.equal(await page.textContent('#headerPresetName'), '暮光海岸');
  });

  it('真实拖动 42% → 68%。实时读数、复制内容、键盘微调、撤销和重做一致', async t => {
    const page = await open(t);
    await importText(page);
    await page.click('#zoomFitBtn');
    assert.equal(await page.textContent('[data-thumb-idx="2"] .stop-thumb-label'), '42%');
    await dragStop(page, 2, .68);
    assert.equal(await page.textContent('.compact-stop-row.is-selected .stop-row-pos'), '68%');
    await page.click('#quickCopyCssBtn');
    const copied = await page.evaluate(() => window.copied);
    assert.match(copied, /#fa4285 68%/i);
    assert.doesNotMatch(copied, /#fa4285 42%/i);
    const toast = await page.locator('#toastPill').boundingBox();
    assert.ok(toast.y + toast.height < (await page.locator('#stopTrackRail').boundingBox()).y);
    await page.keyboard.press('Control+z');
    assert.equal(await page.inputValue('#activeStopPosInput'), '42');
    await page.keyboard.press('Control+Shift+z');
    assert.equal(await page.inputValue('#activeStopPosInput'), '68');
    await page.focus('[data-thumb-idx="2"]');
    await page.keyboard.press('Shift+ArrowRight');
    assert.equal(await page.inputValue('#activeStopPosInput'), '73');
    await dragStop(page, 2, .91);
    assert.equal(await page.textContent('[data-stop-idx="3"] .stop-row-color'), '#FA4285');
    await page.click('#resetPresetBtn');
    assert.equal(await page.inputValue('#activeStopPosInput'), '42');
    await importText(page, copied);
    assert.equal(await page.inputValue('#activeStopPosInput'), '68');
  });

  it('图层的顺序、命名、单层预览、显隐、复制与删除', async t => {
    const page = await open(t);
    await page.click('#newBlankCanvasBtn');
    for (const type of ['Linear', 'Radial', 'Conic']) {
      await page.click('#addLayerBtn');
      await page.click(`#add${type}LayerBtn`);
    }
    assert.equal(await page.locator('.layer-card').count(), 3);
    await page.click('[data-action="rename"]');
    await page.fill('#layerNameInput', '柔光 & 倒影');
    await page.keyboard.press('Enter');
    await page.click('[data-action="down"]');
    assert.equal(await page.textContent('.layer-card[data-layer-idx="1"] .layer-name-text'), '柔光 & 倒影');
    await page.click('[data-action="solo"]');
    assert.equal(await page.locator('.layer-card.is-solo').count(), 1);
    await page.click('[data-action="solo"]');
    await page.click('.layer-card.is-selected [data-action="toggle"]');
    assert.equal(await page.locator('.layer-card.is-disabled').count(), 1);
    await page.click('.layer-card.is-selected [data-action="toggle"]');
    await page.click('[data-action="dup"]');
    assert.equal(await page.locator('.layer-card').count(), 4);
    await page.click('[data-action="del"]');
    assert.equal(await page.locator('.layer-card').count(), 3);
    await page.click('#undoBtn');
    assert.equal(await page.locator('.layer-card').count(), 4);
  });

  it('颜色面板、色相、不透明度、色标增删和分屏定格都作用于选中颜色', async t => {
    const page = await open(t);
    await importText(page);
    await page.click('#splitCompareBtn');
    await page.click('#pinBaselineBtn');
    const initial = await page.locator('#mirrorBgLayer').evaluate(el => el.style.backgroundImage);
    await page.click('#colorPlane', { position: { x: 80, y: 60 } });
    await page.focus('#hueSlider');
    await page.keyboard.press('Home');
    await page.fill('#activeStopAlphaInput', '42');
    await page.locator('#activeStopAlphaInput').blur();
    assert.notEqual(await page.locator('#sandboxBgLayer').evaluate(el => el.style.backgroundImage), initial);
    assert.equal(await page.locator('#mirrorBgLayer').evaluate(el => el.style.backgroundImage), initial);
    await page.fill('#activeStopPaste', '#ABBCCD');
    await page.keyboard.press('Enter');
    assert.equal(await page.textContent('.is-selected .stop-row-color'), '#ABBCCD');
    assert.equal(await page.textContent('.is-selected .stop-row-alpha'), '42%');
    await page.focus('#splitDragHandle');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.locator('#sandboxHost').evaluate(el => el.style.getPropertyValue('--split-pos')), '49%');
    await page.click('#restoreBaselineBtn');
    assert.equal(await page.locator('#sandboxBgLayer').evaluate(el => el.style.backgroundImage), initial);
    await page.click('#addStopBtn');
    assert.equal(await page.inputValue('#activeStopPosInput'), '62');
    await page.click('#reverseStopsBtn');
    assert.equal(await page.inputValue('#activeStopPosInput'), '38');
    await page.click('#distributeStopsBtn');
    assert.equal(await page.inputValue('#activeStopPosInput'), '40');
    await page.focus('.stop-thumb.is-selected');
    await page.keyboard.press('Delete');
    assert.equal(await page.locator('.stop-thumb').count(), 5);
  });

  it('方案写入 v1 本地存储，刷新后可加载、重命名及备份恢复', async t => {
    const page = await open(t);
    await importText(page);
    await dragStop(page, 2, .68);
    await page.keyboard.press('Control+s');
    await page.fill('#saveSchemeNameInput', '暮色测试');
    await page.click('#confirmSaveSchemeBtn');
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), store);
    assert.equal(saved[0].payload.layers[0].stops[2].position, 68);
    await page.reload();
    await page.click('#openPresetGalleryBtn');
    await page.click('[data-scheme-rename]');
    await page.fill('#inlineRenameInput', '已重命名');
    await page.keyboard.press('Enter');
    const backup = await download(page, '#galleryExportSchemesBtn');
    assert.equal(JSON.parse(backup.text).schemes[0].name, '已重命名');
    await page.click('[data-scheme-delete]');
    await page.click('[data-scheme-delete]');
    assert.equal(await page.locator('[data-saved-load]').count(), 0);
    await page.setInputFiles('#importSchemesFileInput', {
      name: backup.filename, mimeType: 'application/json', buffer: Buffer.from(backup.text)
    });
    await page.click('[data-saved-load]');
    assert.equal(await page.textContent('#headerPresetName'), '已重命名');
    assert.equal(await page.inputValue('#activeStopPosInput'), '68');
  });

  it('五种导出内容与下载、复制逐字一致。HTML、CSS 和 JSON 可重导入', async t => {
    const page = await open(t);
    await importText(page);
    await dragStop(page, 2, .68);
    await page.click('#openExportBtn');
    const outputs = {};
    for (const [name, ext] of Object.entries({ css: 'css', html: 'html', agent: 'md', framework: 'txt', json: 'json' })) {
      await page.click(`[data-export-tab="${name}"]`);
      if (name === 'html') await page.click('[data-html-mode="document"]');
      outputs[name] = await page.inputValue('#handoffCodeOutput');
      assert.ok(outputs[name].length > 80);
      assert.equal(await page.textContent('#codeColors'), outputs[name]);
      await page.click('#copyHandoffBtn');
      assert.equal(await page.evaluate(() => window.copied), outputs[name]);
      const file = await download(page, '#downloadHandoffBtn');
      assert.ok(file.filename.endsWith('.' + ext));
      assert.equal(file.text, outputs[name]);
    }
    assert.equal(JSON.parse(outputs.json).studioState.layers[0].stops[2].position, 68);
    for (const text of [outputs.css, outputs.html, outputs.json]) {
      await page.click('#newBlankCanvasBtn');
      await importText(page, text);
      assert.equal(await page.textContent('[data-thumb-idx="2"] .stop-thumb-label'), '68%');
    }
  });

  it('逐个打开内置配方，保留六种原有应用场景与多层渐变', async t => {
    const page = await open(t);
    await page.click('#openPresetGalleryBtn');
    const presets = await page.locator('[data-preset-pick]').evaluateAll(items => items.map(el => el.dataset.presetPick));
    assert.ok(presets.includes('panel-4layer-cqw') && presets.includes('smart-icon-linear'));
    const carriers = new Set();
    for (const id of presets.filter(id => id !== 'blank-canvas')) {
      await page.click(`[data-preset-pick="${id}"]`);
      assert.ok(await page.locator('.layer-card').count() > 0);
      carriers.add(await page.locator('.carrier-card.is-active').getAttribute('data-carrier'));
      assert.ok(await page.locator('#sandboxHost').isVisible());
      await page.click('#openPresetGalleryBtn');
    }
    assert.equal(carriers.size, 6);
  });

  it('旧版 v1 方案可直接读取。存储写入失败时，原方案和当前画布保持不变', async t => {
    const page = await open(t);
    // Reduced from a scheme saved with the previous standalone HTML.
    const colors = ['#182cff', '#974bff', '#fa4285', '#ff6b33', '#ffd992'];
    const legacy = JSON.stringify([{
      id: 'scheme-legacy', name: '海岸 · 68%',
      payload: {
        tokenName: '--custom-gradient-bg', carrier: 'surface', width: 360, height: 220, radius: 12,
        baseColor: '#FFFFFF', baseEnabled: true, baseAlpha: 1, bgOpacity: 1,
        refCanvas: { enabled: false, width: 420, height: 784 }, activeLayerIndex: 0, activeStopIndex: 2,
        layers: [{
          id: 'layer-legacy', name: '图层 1', type: 'linear', angle: 115, enabled: true, colorSpace: '',
          radiusX: { value: 60, unit: 'px' }, radiusY: { value: 60, unit: '%' },
          centerX: { value: 50, unit: '%' }, centerY: { value: 50, unit: '%' },
          stops: colors.map((sourceColor, i) => ({
            color: sourceColor.toUpperCase(), originalColor: sourceColor.toUpperCase(), sourceColor,
            alpha: 1, originalAlpha: 1, position: [0, 19, 68, 82, 100][i]
          }))
        }]
      }
    }]);
    await page.evaluate(([key, text]) => localStorage.setItem(key, text), [store, legacy]);
    await page.reload();
    await page.click('#openPresetGalleryBtn');
    await page.focus('[data-saved-load]');
    await page.keyboard.press('Enter');
    assert.equal(await page.inputValue('#hostWidthInput'), '360');
    assert.equal(await page.inputValue('#activeStopPosInput'), '68');
    await page.click('#quickCopyCssBtn');
    assert.match(await page.evaluate(() => window.copied), /#fa4285 68%/i);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), store), legacy);

    await page.evaluate(() => {
      Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
    });
    await page.click('#openSaveSchemeBtn');
    await page.click('#saveModeOverwriteBtn');
    await page.fill('#saveSchemeNameInput', '测试覆盖');
    await page.click('#confirmSaveSchemeBtn');
    assert.match(await page.textContent('#saveSchemeErrorMsg'), /无法写入/);
    await page.keyboard.press('Escape');
    await page.click('#openPresetGalleryBtn');
    assert.equal(await page.textContent('[data-saved-load] .preset-card-name'), '海岸 · 68%');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), store), legacy);
  });

  it('错误的 CSS、HTML 和配置不会覆盖画布。键盘可在弹窗内循环并返回入口', async t => {
    const page = await open(t);
    const copy = async () => {
      await page.click('#quickCopyCssBtn');
      return page.evaluate(() => window.copied);
    };
    const initial = await copy();
    const focus = () => page.evaluate(() => document.activeElement.id);
    await page.click('#openImportBtn');
    assert.equal(await focus(), 'importTextarea');
    await page.focus('#confirmImportBtn');
    await page.keyboard.press('Tab');
    assert.equal(await focus(), 'closeImportBtn');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await focus(), 'confirmImportBtn');
    for (const raw of [
      'linear-gradient(invalid)',
      '<div data-size="32x48" data-carrier="icon-mask" style="background-color: red"></div>',
      '{"studioState":{"width":18,"layers":[{"stops":[]}]}}',
      '{"studioState":{"carrier":"unknown","layers":[]}}'
    ]) {
      await page.fill('#importTextarea', raw);
      await page.click('#confirmImportBtn');
      assert.ok(await page.isVisible('#importModal'));
      assert.ok(await page.textContent('#importErrorMsg'));
    }
    await page.keyboard.press('Escape');
    assert.equal(await focus(), 'openImportBtn');
    assert.equal(await copy(), initial);
    assert.equal(await page.inputValue('#hostWidthInput'), '1200');
    assert.ok(await page.isDisabled('#undoBtn'));
    await page.click('#openPresetGalleryBtn');
    await page.click('#gallerySaveCurrentBtn');
    await page.keyboard.press('Escape');
    assert.equal(await focus(), 'gallerySaveCurrentBtn');
    await page.keyboard.press('Escape');
    assert.equal(await focus(), 'openPresetGalleryBtn');
    await page.click('#openImportBtn');
    await page.fill('#importTextarea', css);
    await page.keyboard.press('Control+Enter');
    assert.equal(await page.inputValue('#activeStopPosInput'), '42');
  });

  it('画外圆心的半径手柄可以拖动，切换圆形后仍生成有效渐变', async t => {
    const page = await open(t);
    await page.keyboard.press('g');
    await page.click('[data-layer-idx="0"] .layer-card-main');
    const handle = page.locator('[data-guide-kind="radius-y"]');
    const box = await handle.boundingBox();
    const y = box.y + box.height / 2, x = box.x + box.width / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 40, { steps: 6 });
    await page.mouse.up();
    assert.ok(Number(await page.inputValue('#geoRyInput')) < 116);
    await page.click('#undoBtn');
    assert.equal(await page.inputValue('#geoRyInput'), '116');
    await page.selectOption('#layerTypeSelect', 'radial-circle');
    assert.equal(await page.inputValue('#unitRx'), 'px');
    const compiled = await page.locator('#sandboxBgLayer').evaluate(el => el.style.backgroundImage);
    assert.match(compiled, /^radial-gradient\((?:circle )?1284px at 5% 136%/);
    assert.ok(await page.evaluate(value => CSS.supports('background-image', value), compiled));
    await page.selectOption('#unitRx', 'cqw');
    assert.equal(await page.inputValue('#geoRxInput'), '107');
  });

  it('修改尺寸、恢复导入时尺寸和撤销使用同一份基准', async t => {
    const page = await open(t);
    await importText(page, `<div style="width: 400px; height: 220px; background-image: ${css}"></div>`);
    await page.click('[data-left-tab="canvas"]');
    await page.fill('#hostWidthInput', '555');
    await page.locator('#hostWidthInput').blur();
    await page.fill('#hostHeightInput', '0');
    await page.locator('#hostHeightInput').blur();
    assert.equal(await page.inputValue('#hostHeightInput'), '16');
    await page.click('#resetSizeBtn');
    assert.equal(await page.inputValue('#hostWidthInput'), '400');
    assert.equal(await page.inputValue('#hostHeightInput'), '220');
    await page.click('#undoBtn');
    assert.equal(await page.inputValue('#hostWidthInput'), '555');
    assert.equal(await page.inputValue('#hostHeightInput'), '16');
  });

  it('粘贴 SVG 可以预览图标蒙版，HTML 导出包含本地内嵌的图标', async t => {
    const page = await open(t);
    await page.click('[data-left-tab="canvas"]');
    await page.click('[data-carrier="icon-mask"]');
    await page.click('#carrierPasteSvgBtn');
    await page.fill('#svgPasteTextarea', '无效图标');
    await page.click('#confirmSvgPasteBtn');
    assert.ok(await page.textContent('#svgPasteErrorMsg'));
    await page.fill('#svgPasteTextarea', '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6"/></svg>');
    await page.click('#confirmSvgPasteBtn');
    assert.equal(await page.isVisible('#svgPasteModal'), false);
    await page.click('#openExportBtn');
    await page.click('[data-export-tab="html"]');
    const html = await page.inputValue('#handoffCodeOutput');
    assert.match(html, /data:image\/svg\+xml/);
    assert.match(html, /%3Ccircle/i);
  });

  it('模拟手机触摸拖动和面板切换，平板到宽屏无横向裁切', async t => {
    const page = await open(t, { width: 390, height: 844 }, true);
    await importText(page);
    const rail = await page.locator('#stopTrackRail').boundingBox();
    const client = await page.context().newCDPSession(page);
    for (const [type, position] of [['touchStart', .42], ['touchMove', .58], ['touchMove', .68], ['touchEnd', null]]) {
      const touchPoints = position === null ? [] : [{ x: rail.x + position * rail.width, y: rail.y + rail.height / 2 }];
      await client.send('Input.dispatchTouchEvent', { type, touchPoints });
    }
    await page.waitForFunction(() => document.querySelector('#activeStopPosInput').value === '68');
    for (const [panel, selector] of Object.entries({
      layers: '#addLayerBtn', canvas: '#carrierGrid', geometry: '#layerTypeSelect',
      export: '#handoffCodeOutput', inspector: '#activeStopPaste'
    })) {
      await page.tap(`.mobile-tabs [data-panel="${panel}"]`);
      assert.ok(await page.isVisible(selector));
    }
    await page.reload();
    for (const [width, height] of [[1280, 720], [1366, 768], [1440, 820], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      const overflow = await page.evaluate(() => ['#leftPanelLayers', '#rightPanelInspector'].map(id => {
        const el = document.querySelector(id + ' .pane-scroll');
        return el.scrollHeight - el.clientHeight;
      }));
      assert.deepEqual(overflow, [0, 0], width + ' × ' + height);
    }
    for (const width of [320, 375, 430, 720, 721, 820, 1021, 1190, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const clipped = await page.evaluate(() => [...document.querySelectorAll(
        '.studio-header,.stage-floating-bar,.stage-viewport,.stop-bar-dock,.mobile-tabs,.pane-scroll'
      )].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className));
      assert.deepEqual(clipped, [], 'viewport width ' + width);
    }
  });
});
