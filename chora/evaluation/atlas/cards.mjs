import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export const labels = ['所需数据', '操作与核对', '提问示例', '使用限制'];

export function loadCards(path, imageDir) {
  const ids = new Set();
  const hashes = new Set();
  return readFileSync(path, 'utf8').trim().split(/\r?\n/).map((line, index) => {
    const fields = line.split('|').map(value => value.trim());
    const [id, title, description, ...details] = fields;
    if (fields.length < 7 || fields.length > 8 || fields.some(value => !value)
      || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(id) || ids.has(id)) {
      throw new Error(`文案第 ${index + 1} 行字段或组件标识无效`);
    }
    ids.add(id);
    const image = readFileSync(join(imageDir, `${id}.png`));
    if (image.length < 33 || image.subarray(0, 16).toString('hex') !== '89504e470d0a1a0a0000000d49484452') {
      throw new Error(`${id} 的截图缺少有效的 PNG 文件头`);
    }
    const hash = createHash('sha256').update(image).digest('hex');
    if (hashes.has(hash)) throw new Error(`${id} 的截图与前面的组件重复`);
    hashes.add(hash);
    return {
      id, title, description, details: details.slice(0, labels.length), source: details[labels.length],
      image, width: image.readUInt32BE(16), height: image.readUInt32BE(20),
    };
  });
}
