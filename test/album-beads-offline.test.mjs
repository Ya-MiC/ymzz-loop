import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const htmlPath = fileURLToPath(new URL('../skills/yanming-zhanzhen-album-beads/tools/album-beads.html', import.meta.url));
const html = readFileSync(htmlPath, 'utf8');

function loadCore() {
  const match = html.match(/<script id="core">([\s\S]*?)<\/script>/);
  assert.ok(match, 'offline tool must expose a pure core script');
  return new Function(`${match[1]}\nreturn AB;`)();
}

describe('離線 HTML 版核心色學', () => {
  it('內嵌 291 色與 221 經典色', () => {
    const AB = loadCore();
    const all = AB.parseMard(AB.MARD_CSV);
    assert.equal(all.length, 291);
    assert.equal(new Set(all.map((c) => c.code)).size, 291);
    assert.equal(all.filter((c) => AB.CLASSIC_SERIES.has(c.series)).length, 221);
  });

  it('CIEDE2000 與 Sharma 2005 參考組一致', () => {
    const AB = loadCore();
    const value = AB.deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485]);
    assert.ok(Math.abs(value - 2.0425) < 0.0001, `got ${value}`);
  });

  it('已知色能匹配到正確 MARD 色號', () => {
    const AB = loadCore();
    const palette = AB.parseMard(AB.MARD_CSV);
    const cases = [
      [[216, 1, 39], 'F5'],
      [[0, 189, 53], 'B5'],
      [[1, 172, 235], 'C5'],
      [[0, 0, 0], 'H7'],
      [[255, 255, 255], 'H2'],
    ];
    for (const [rgb, code] of cases) {
      const hit = AB.nearest(rgb, palette);
      assert.equal(hit.color.code, code, `${rgb} -> ${hit.color.code}`);
      assert.ok(hit.delta < 0.5);
    }
  });

  it('網格映射保留透明空格並統計顆數', () => {
    const AB = loadCore();
    const palette = AB.parseMard(AB.MARD_CSV);
    const pixels = [
      { rgb: [216, 1, 39] }, { rgb: [0, 189, 53] }, { rgb: [1, 172, 235] }, { rgb: [0, 0, 0] },
      { rgb: [216, 1, 39] }, { rgb: [0, 189, 53] }, { rgb: [1, 172, 235] }, null,
    ];
    const cells = AB.buildCells(pixels, palette, 0);
    assert.equal(cells.length, 8);
    assert.equal(cells.filter(Boolean).length, 7);
    assert.equal(cells[7], null);
    assert.equal(cells[0].color.code, 'F5');
  });

  it('限制最大色數時結果不超過上限', () => {
    const AB = loadCore();
    const palette = AB.parseMard(AB.MARD_CSV);
    const pixels = [];
    for (let i = 0; i < 40; i += 1) {
      pixels.push({ rgb: [(i * 37) % 256, (i * 91) % 256, (i * 53) % 256] });
    }
    const cells = AB.buildCells(pixels, palette, 3);
    const used = new Set(cells.filter(Boolean).map((c) => c.color.code));
    assert.ok(used.size <= 3, `used ${used.size}`);
  });
});

describe('離線 HTML 版交付契約', () => {
  it('不引用任何外部網路資源或憑證', () => {
    const withoutSvgNamespace = html.replaceAll('xmlns="http://www.w3.org/2000/svg"', '');
    assert.ok(!/https?:\/\//.test(withoutSvgNamespace), 'must not reference remote resources');
    assert.ok(!/<script[^>]+src=/i.test(html));
    assert.ok(!/<link[^>]+href=/i.test(html));
    assert.ok(!/fetch\(|XMLHttpRequest|importScripts|WebSocket/.test(html));
    assert.ok(!/api[_-]?key|secret|private[_-]?key/i.test(html));
  });

  it('提供七種交付檔案的下載按鈕', () => {
    for (const id of ['dlPattern', 'dlSvg', 'dlPreview', 'dlMaterials', 'dlCoords', 'dlUsage', 'dlReport']) {
      assert.ok(html.includes(`id="${id}"`), id);
    }
    assert.ok(html.includes('machine_pay'));
    assert.ok(html.includes('not_connected'));
  });
});
