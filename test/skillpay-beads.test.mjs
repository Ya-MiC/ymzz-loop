import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../skills/yanming-zhanzhen-album-beads/', import.meta.url));

describe('晏銘湛箴_畫冊_拼豆 SkillPay source', () => {
  it('contains an upload-root SKILL.md with a safe trigger description', () => {
    const skill = readFileSync(`${root}/SKILL.md`, 'utf8');
    assert.match(skill, /^---\nname: yanming-zhanzhen-album-beads\n/m);
    assert.match(skill, /description: "/);
    assert.match(skill, /CIEDE2000/);
    assert.match(skill, /不得上傳原圖/);
    assert.match(skill, /不得把本地用量統計描述為已扣費/);
  });

  it('preserves all 291 licensed MARD records and 221 classic colors', () => {
    const csv = readFileSync(`${root}/scripts/mard.csv`, 'utf8').trim();
    const rows = csv.split(/\r?\n/);
    assert.equal(rows.length, 291);
    assert.equal(new Set(rows.map((row) => row.split(',')[0])).size, 291);
    const classic = rows.filter((row) => /^[ABCDEFGHM]\d+,/.test(row));
    assert.equal(classic.length, 221);
    assert.equal(createHash('sha256').update(readFileSync(`${root}/scripts/mard.csv`)).digest('hex'), '108a0118bc209e4a74fbfc2433c20a3b8ac6e8b91be0bbd412a1636ee05fb12b');
    assert.equal(existsSync(`${root}/scripts/MARD-LICENSE.txt`), true);
  });

  it('ships local conversion, transparent-cell handling, exports and usage metering', () => {
    const converter = readFileSync(`${root}/scripts/convert.py`, 'utf8');
    for (const token of ['delta_e_2000', 'materials.csv', 'coordinates.csv', 'pattern.png', 'pattern.svg', 'preview.png', 'usage.json', 'not_connected']) {
      assert.ok(converter.includes(token), token);
    }
    assert.ok(!converter.includes('BEGIN PRIVATE KEY'));
  });
});
