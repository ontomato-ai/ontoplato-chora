import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { labels, loadCards } from './cards.mjs';

const css = `
@page { size: 800px 1080px; margin: 0 }
* { box-sizing: border-box }
body { margin: 0; color: #143648; font: 18px/1.54 "PingFang SC", "Noto Sans CJK SC", sans-serif }
section { width: 800px; height: 1080px; padding: 40px 48px; break-after: page; position: relative }
section:last-child { break-after: auto }
header, footer { display: flex; justify-content: space-between; font-size: 15px; color: #046b68 }
header { border-bottom: 2px solid #16877e; padding-bottom: 13px; gap: 16px }
header span { white-space: nowrap }
h1 { font-size: 33px; margin: 19px 0 4px }
small { font-size: 17px; color: #47697c; margin-left: 14px; font-weight: 400 }
p { margin: 0 }
figure { margin: 18px 0 12px; background: #f0f5f7; height: 352px; display: grid; place-items: center; border-radius: 12px }
img { max-width: 692px; max-height: 342px }
aside { overflow-wrap: anywhere; font-size: 13px; color: #476777 }
dl { margin: 0 }
dl div { margin-top: 11px; display: grid; grid-template-columns: 105px 1fr; border-top: 1px solid #dae7e7; padding: 12px 4px 0 }
dt { color: #086c67; font-weight: bold }
dd { margin: 0; overflow-wrap: anywhere }
dl div:nth-child(3) { padding: 13px 8px; background: #e2f5ed; border: 0; border-radius: 8px }
footer { position: absolute; bottom: 30px; left: 48px; width: 704px; color: #506775; font-size: 13px }
`;

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function renderHtml(cards, title) {
  const heading = escapeHtml(title);
  const sections = cards.map((card, index) => `
<section>
  <header><b>${heading}</b><span>${index + 1} / ${cards.length}</span></header>
  <h1>${escapeHtml(card.title)}<small>${card.id}</small></h1>
  <p>${escapeHtml(card.description)}</p>
  <figure><img alt="${escapeHtml(card.title)}" src="data:image/png;base64,${card.image.toString('base64')}"></figure>
  ${card.source ? `<aside>${escapeHtml(card.source)}</aside>` : ''}
  <dl>${card.details.map((value, i) => `<div><dt>${labels[i]}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
  <footer><span>问句用于表达需求，具体配置以页面入口和数据权限为准。</span><span>CHORA / ${index + 1}</span></footer>
</section>`);
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>${heading}</title><style>${css}</style><body>${sections.join('\n')}</body></html>`;
}

function renderIndex(cards, title) {
  return `# ${title}\n\n${cards.map((card, i) => [
    `## 图 ${i + 1} ${card.title} (${card.id})`,
    card.description,
    card.details.map((value, j) => `- **${labels[j]}** ${value}`).join('\n'),
    card.source,
  ].filter(Boolean).join('\n\n')).join('\n\n')}\n`;
}

async function build(cardsPath, images, output, title = '地理 Chora 组件图册') {
  const cards = loadCards(cardsPath, images);
  const html = renderHtml(cards, title);
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ offline: true });
    await page.setContent(html);
    const invalid = await page.locator('section').evaluateAll(sections => sections.flatMap(section => {
      const image = section.querySelector('img');
      const content = section.querySelector('dl').getBoundingClientRect();
      const footer = section.querySelector('footer').getBoundingClientRect();
      return image.naturalWidth && content.bottom <= footer.top ? [] : [section.querySelector('small').textContent];
    }));
    if (invalid.length) throw new Error(`截图无法解码或内容超出页面：${invalid.join(', ')}`);
    const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true });
    await mkdir(output);
    await Promise.all([
      writeFile(join(output, 'atlas.html'), html),
      writeFile(join(output, 'atlas.pdf'), pdf),
      writeFile(join(output, 'index.md'), renderIndex(cards, title)),
    ]);
  } finally {
    await browser.close();
  }
  console.log(`已生成 ${cards.length} 张组件卡片`);
}

const args = process.argv.slice(2);
if (args.length < 3 || args.length > 4) {
  console.error('用法：node build.mjs 文案文件 截图目录 新输出目录 [图册标题]');
  process.exitCode = 1;
} else {
  try { await build(...args); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
