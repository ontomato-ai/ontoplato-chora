import { execFileSync } from 'node:child_process';
import { loadCards, labels } from './cards.mjs';

const compact = text => text.replace(/\s/g, '');
const poppler = (program, args) => execFileSync(program, args, {
  encoding: 'utf8', timeout: 60_000, maxBuffer: 16 * 1024 * 1024,
});

function checkVolume(pdf, cards, offset) {
  const pages = poppler('pdftotext', ['-layout', pdf, '-']).trimEnd().split('\f');
  const images = poppler('pdfimages', ['-list', pdf]).trimEnd().split('\n').slice(2)
    .map(row => row.trim().split(/\s+/)).filter(row => row[2] === 'image');
  if (offset + pages.length > cards.length || pages.length !== images.length) {
    throw new Error(`${pdf} 的页数或内嵌截图数与文案不符`);
  }
  for (const [index, page] of pages.entries()) {
    const card = cards[offset + index];
    const values = [card.id, card.title, card.description, ...labels, ...card.details, card.source];
    const text = compact(page);
    if (values.some(value => value && !text.includes(compact(value)))) {
      throw new Error(`${pdf} 第 ${index + 1} 页缺少 ${card.id} 的文案或组件标识`);
    }
    const [pageNumber, , , width, height] = images[index].map(Number);
    if (pageNumber !== index + 1 || width !== card.width || height !== card.height) {
      throw new Error(`${pdf} 第 ${index + 1} 页的截图页码或尺寸与 ${card.id} 不符`);
    }
  }
  return pages.length;
}

function check(cardsPath, imageDir, pdfs) {
  const cards = loadCards(cardsPath, imageDir);
  let checked = 0;
  for (const pdf of pdfs) checked += checkVolume(pdf, cards, checked);
  if (checked !== cards.length) throw new Error(`文案包含 ${cards.length} 张卡片，PDF 共核验 ${checked} 页`);
  console.log(`核验通过，${pdfs.length} 册 PDF、${checked} 页文案和截图尺寸`);
}

const [cardsPath, imageDir, ...pdfs] = process.argv.slice(2);
if (!pdfs.length) {
  console.error('用法：node check.mjs 文案文件 截图目录 PDF [更多 PDF，按页顺序]');
  process.exitCode = 1;
} else {
  try { check(cardsPath, imageDir, pdfs); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
