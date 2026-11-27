// Rebuild the original Wisal vector identity and its print / screen exports.
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const readFont = require('next/dist/compiled/@next/font/dist/fontkit').default;

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'public', 'brand');
const colors = { ink: '#123F4E', teal: '#218F89', mint: '#8BE2CB', paper: '#F3F8F7', white: '#FFFFFF' };
// A custom Arabic waw. Its enclosing stroke joins two unequal circular forms:
// a hollow loop and a solid node, representing connected care.
const waw = 'M67 10C82 10 94 22 94 37V57C94 81 73 101 47 101H37C17 101 3 88 3 69H22C22 77 28 82 38 82H47C62 82 75 71 75 57V56C72 59 68 60 63 60C48 60 37 49 37 35C37 21 50 10 67 10ZM66 27C60 27 55 31 55 36C55 42 60 46 66 46C72 46 77 41 77 36C77 31 73 27 66 27Z';
const mark = (body = colors.ink, node = colors.teal) => `<path fill="${body}" fill-rule="evenodd" d="${waw}"/><circle cx="17" cy="45" r="10" fill="${node}"/>`;
const svg = (width, height, body, label = 'وصال') => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}">${body}</svg>`;

function outline(font, text) {
  const run = font.layout(text);
  let x = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const paths = run.glyphs.map((glyph, index) => {
    const position = run.positions[index];
    const atX = x + position.xOffset, atY = position.yOffset;
    const b = glyph.bbox;
    minX = Math.min(minX, atX + b.minX); maxX = Math.max(maxX, atX + b.maxX);
    minY = Math.min(minY, atY + b.minY); maxY = Math.max(maxY, atY + b.maxY);
    x += position.xAdvance;
    return `<path transform="translate(${atX} ${atY})" d="${glyph.path.toSVG()}"/>`;
  }).join('');
  return { width: maxX - minX, height: maxY - minY,
    paths: `<g transform="translate(${-minX} ${maxY}) scale(1 -1)">${paths}</g>` };
}

async function main() {
  await fs.mkdir(out, { recursive: true });
  const bold = readFont(await fs.readFile(path.join(root, 'public/fonts/ibm-plex-arabic-bold.ttf')));
  const regular = readFont(await fs.readFile(path.join(root, 'public/fonts/ibm-plex-arabic-regular.ttf')));
  const name = outline(bold, 'وصال');
  const text = (value, x, y, size, fill = colors.ink) => {
    const item = outline(regular, value); const scale = size / regular.unitsPerEm;
    return `<g transform="translate(${x} ${y}) scale(${scale})" fill="${fill}">${item.paths}</g>`;
  };
  const nameWidth = 234, nameHeight = name.height * nameWidth / name.width;
  const word = (fill) => `<g fill="${fill}" transform="translate(4 4) scale(${nameWidth / name.width})">${name.paths}</g>`;
  const wordHeight = Math.ceil(nameHeight + 8);
  const lockup = (body, node) => `<g transform="translate(352 19) scale(1.25)">${mark(body, node)}</g><g transform="translate(22 34) scale(1.2)">${word(body)}</g>`;
  const app = `<rect width="128" height="128" rx="32" fill="${colors.ink}"/><g transform="translate(18 13) scale(.94)">${mark(colors.white, colors.mint)}</g>`;
  const files = {
    'wisal-symbol.svg': svg(104, 112, `<g transform="translate(3 0)">${mark()}</g>`),
    'wisal-symbol-light.svg': svg(104, 112, `<g transform="translate(3 0)">${mark(colors.white, colors.mint)}</g>`),
    'wisal-wordmark.svg': svg(242, wordHeight, word(colors.ink)),
    'wisal-wordmark-light.svg': svg(242, wordHeight, word(colors.white)),
    'wisal-logo.svg': svg(500, 170, lockup(colors.ink, colors.teal)),
    'wisal-logo-light.svg': svg(500, 170, lockup(colors.white, colors.mint)),
    'wisal-logo-mono.svg': svg(500, 170, lockup(colors.ink, colors.ink)),
    'wisal-icon.svg': svg(128, 128, app),
  };
  for (const [file, contents] of Object.entries(files)) await fs.writeFile(path.join(out, file), contents);
  for (const [input, output, width] of [
    ['wisal-logo.svg', 'wisal-logo-transparent.png', 3000],
    ['wisal-logo-light.svg', 'wisal-logo-white-transparent.png', 3000],
    ['wisal-symbol.svg', 'wisal-symbol-transparent.png', 1600],
    ['wisal-icon.svg', 'wisal-avatar.png', 1080],
  ]) await sharp(Buffer.from(files[input]), { density: 600 }).resize({ width }).png().toFile(path.join(out, output));

  const frames = await Promise.all([16, 24, 32, 48, 64, 128, 256].map(size => sharp(Buffer.from(files['wisal-icon.svg'])).resize(size, size).png().toBuffer()));
  const header = Buffer.alloc(6 + frames.length * 16);
  header.writeUInt16LE(1, 2); header.writeUInt16LE(frames.length, 4);
  let offset = header.length;
  frames.forEach((frame, index) => {
    const size = [16, 24, 32, 48, 64, 128, 256][index], at = 6 + index * 16;
    header[at] = header[at + 1] = size === 256 ? 0 : size;
    header.writeUInt16LE(1, at + 4); header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(frame.length, at + 8); header.writeUInt32LE(offset, at + 12); offset += frame.length;
  });
  await fs.writeFile(path.join(root, 'public/wisal.ico'), Buffer.concat([header, ...frames]));
  await fs.writeFile(path.join(root, 'src/app/icon.svg'), files['wisal-icon.svg']);

  const board = svg(1600, 1160, `
    <rect width="1600" height="1160" fill="${colors.paper}"/>
    <text x="92" y="92" font-family="Arial,sans-serif" letter-spacing="6" font-size="17" fill="${colors.teal}">WISAL / BRAND IDENTITY</text>
    ${text('وصلة للرعاية.', 1090, 65, 56)}
    <g transform="translate(400 170) scale(1.65)">${lockup(colors.ink, colors.teal)}</g>
    ${text('الطبيب والمريض. على وصال.', 615, 450, 30, '#52747D')}
    <rect x="80" y="555" width="700" height="350" rx="24" fill="${colors.ink}"/>
    <g transform="translate(140 635) scale(1.15)">${lockup(colors.white, colors.mint)}</g>
    <rect x="810" y="555" width="340" height="350" rx="24" fill="white"/>
    <g transform="translate(870 620) scale(1.7)">${mark()}</g>
    <rect x="1180" y="555" width="340" height="350" rx="24" fill="#DDEDE8"/>
    <g transform="translate(1255 625) scale(1.5)">${app}</g>
    ${Object.values(colors).slice(0,3).map((color, index) => `<rect x="${80 + index * 235}" y="975" width="210" height="60" rx="12" fill="${color}"/><text x="${88 + index * 235}" y="1065" font-family="Arial,sans-serif" font-size="19" fill="${colors.ink}">${color}</text>`).join('')}
    ${text('حرف و. ووصلة بين طرفين.', 1010, 985, 30)}
    ${text('هوية عربية. واضحة بأي حجم.', 1000, 1035, 25, '#52747D')}
  `, 'هوية وصال');
  await fs.writeFile(path.join(out, 'wisal-brand-board.svg'), board);
  await sharp(Buffer.from(board)).png().toFile(path.join(out, 'wisal-brand-board.png'));
  await fs.writeFile(path.join(out, 'README.txt'), `وصال — ملفات الهوية\n\nالرمز مرسوم خصيصًا بصيغة SVG؛ مستوحى من حرف الواو مع حلقة ونقطة متصلتين بصريًا بمعنى الرعاية والتواصل.\n\nللإعلانات: wisal-logo-transparent.png وwisal-logo-white-transparent.png بعرض 3000px وخلفية شفافة.\nللطباعة والتكبير: wisal-logo.svg وwisal-logo-mono.svg.\nللخلفية الداكنة: wisal-logo-light.svg.\nلصورة الحساب: wisal-avatar.png بدقة 1080x1080.\nالرمز منفردًا: wisal-symbol.svg.\nالخط العربي حُوّل إلى مسارات، فلا يلزم تثبيت خط لفتح الشعار.\n\nالألوان: كحلي ${colors.ink}، تركواز ${colors.teal}، نعناعي ${colors.mint}.\nمساحة الأمان: ربع عرض الرمز حول الشعار. لا تمدّد أبعاده ولا تضف ظلالًا. استخدم النسخة أحادية اللون عند الطباعة بلون واحد.\n\nإعادة التصدير: node scripts/build-brand-assets.cjs\n`);
  console.log(JSON.stringify({ output: out, vectorFiles: Object.keys(files).length, rasterFiles: 5, iconFrames: frames.length }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
