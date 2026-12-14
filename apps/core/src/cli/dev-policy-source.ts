import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, resolve, relative, sep } from 'node:path';
import type { FixturePdf } from './dev-policy-pdf';

export const syntheticDataset = 'manulife-demo-v1';
export const policyFixture = 'synthetic-manulife-v1';
export const syntheticProductCode = 'PUB-HTHP-GTBV-V2';
export const publicPdfVersion = 'public-text-v2';
export const publicDerivativeVersions = [publicPdfVersion, 'public-text-v3'] as const;
export const publicProducts = [
  {
    folder: 'XanhPhuQuy',
    code: 'PUB-XANH-PHU-QUY',
    name: 'Xanh Phú Quý',
    kind: 'Sản phẩm chính',
    summary: 'Sản phẩm bảo hiểm liên kết đơn vị đóng phí định kỳ, kết hợp quyền lợi bảo vệ trước rủi ro tử vong hoặc thương tật toàn bộ vĩnh viễn với cơ hội đầu tư trung và dài hạn.',
  },
  {
    folder: 'XanhTuongLai',
    code: 'PUB-XANH-TUONG-LAI',
    name: 'Xanh Tương Lai',
    kind: 'Sản phẩm chính',
    summary: 'Sản phẩm bảo hiểm liên kết đơn vị đóng phí định kỳ, vừa bảo vệ tài chính trước các rủi ro lớn, vừa linh hoạt đầu tư vào các quỹ liên kết đơn vị theo mục tiêu dài hạn.',
  },
  {
    folder: 'XanhUocMo',
    code: 'PUB-XANH-UOC-MO',
    name: 'Xanh Ước Mơ',
    kind: 'Sản phẩm chính',
    summary: 'Sản phẩm bảo hiểm liên kết chung đóng phí định kỳ, kết hợp bảo vệ trước rủi ro tử vong hoặc thương tật toàn bộ vĩnh viễn cùng quyền lợi tích lũy ổn định.',
  },
  {
    folder: 'HanhTrinhHanhPhuc_GiaTangBaoVe',
    code: syntheticProductCode,
    name: 'Hành Trình Hạnh Phúc – Gia Tăng Bảo Vệ',
    kind: 'Sản phẩm chính',
    summary: 'Sản phẩm bảo hiểm liên kết chung đóng phí linh hoạt, mang lại quyền lợi bảo vệ gia tăng kết hợp tích lũy bền vững cho kế hoạch tài chính của gia đình.',
  },
  {
    folder: 'DuPhongXanh',
    code: 'PUB-DU-PHONG-XANH',
    name: 'Dự Phòng Xanh',
    kind: 'Sản phẩm bổ trợ',
    summary: 'Sản phẩm bảo hiểm bổ trợ trợ cấp y tế tái tục hàng năm, hỗ trợ chi phí nằm viện và chăm sóc y tế khi Người được bảo hiểm cần điều trị nội trú.',
  },
  {
    folder: 'HoVeXanh',
    code: 'PUB-HO-VE-XANH',
    name: 'Hộ Vệ Xanh',
    kind: 'Sản phẩm bổ trợ',
    summary: 'Sản phẩm bảo hiểm bổ trợ tử vong và thương tật do tai nạn tái tục hàng năm, gia tăng lớp bảo vệ tài chính trước các rủi ro tai nạn bất ngờ.',
  },
  {
    folder: 'LaChanXanh',
    code: 'PUB-LA-CHAN-XANH',
    name: 'Lá Chắn Xanh',
    kind: 'Sản phẩm bổ trợ',
    summary: 'Sản phẩm bảo hiểm bổ trợ bệnh lý nghiêm trọng tái tục hàng năm, hỗ trợ tài chính kịp thời khi Người được bảo hiểm được chẩn đoán mắc bệnh lý nghiêm trọng thuộc phạm vi bảo hiểm.',
  },
] as const;
export const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
export const money = (value: number) => `${new Intl.NumberFormat('vi-VN').format(value)} VND`;

const packagedDataRoot = resolve(__dirname, '../../../../data');
function dataRoot() { return process.env.DEV_POLICY_DATA_DIR ?? packagedDataRoot; }

export function publicCorpusSources(root = dataRoot()) {
  const manifest = JSON.parse(readFileSync(resolve(root, 'public/manifest-manulife-text.json'), 'utf8')) as {
    sources: Array<{ source_relative_path: string; source_sha256: string; output_markdown: string; output_sha256: string;
      document_title: string; document_kind: string; dev_pdf_version?: typeof publicDerivativeVersions[number] }> };
  if (manifest.sources.length !== 13 || new Set(manifest.sources.map(source => source.output_markdown)).size !== 13
    || new Set(manifest.sources.map(source => source.source_relative_path)).size !== 13) {
    throw new Error('Expected the reviewed 13-document Public corpus.');
  }
  return manifest.sources.map(source => {
    const product = publicProducts.find(row => source.output_markdown.startsWith(`data/public/manulife/text/${row.folder}/`));
    const derivativeVersion = source.dev_pdf_version ?? publicPdfVersion;
    if (!product || !publicDerivativeVersions.includes(derivativeVersion)) throw new Error('Invalid Public source metadata.');
    return { ...source, product, derivativeVersion };
  });
}

export function loadPublicCorpus() {
  const root = dataRoot();
  return publicCorpusSources(root).map(source => {
    const path = resolve(root, '..', source.output_markdown);
    if (relative(resolve(root, 'public/manulife/text'), path).startsWith('..') || !path.endsWith('.md')) throw new Error('Invalid Public source path.');
    const markdown = readFileSync(path, 'utf8');
    if (hash(markdown) !== source.output_sha256) throw new Error('Public source checksum mismatch.');
    return { ...source, markdown };
  });
}

const hasControlChar = (value: string) => [...value].some(char => char.charCodeAt(0) <= 0x1f);

export function loadOriginalPublicPdfs(directory: string, sources = publicCorpusSources(packagedDataRoot)) {
  const root = realpathSync(directory);
  if (!statSync(root).isDirectory()) throw new Error('Invalid Public original PDF directory.');
  return sources.map(source => {
    const [folder, filename, extra] = source.source_relative_path.split('/');
    if (folder !== source.product.folder || !filename || extra !== undefined
      || hasControlChar(filename) || !/^[^\\:]+\.pdf$/i.test(filename) || !/^[a-f0-9]{64}$/.test(source.source_sha256)) {
      throw new Error('Invalid Public original PDF path or checksum metadata.');
    }
    const path = realpathSync(resolve(root, folder, filename));
    const fromRoot = relative(root, path);
    if (fromRoot === '..' || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot) || !statSync(path).isFile()) {
      throw new Error('Invalid Public original PDF path.');
    }
    const bytes = readFileSync(path);
    if (!bytes.subarray(0, 5).equals(Buffer.from('%PDF-')) || hash(bytes) !== source.source_sha256) {
      throw new Error('Public original PDF checksum mismatch.');
    }
    return { source, bytes, version: `sha256-${source.source_sha256.slice(0, 12)}` };
  });
}

export type PolicyOwner = { id: string; accountCode: string; fullName: string };

// Preserve merged HTML table cells as explicitly labelled column/value records.
// Do not print raw HTML or guess a new association between numeric cells.
function htmlTables(markdown: string) {
  const plain = (value: string) => value.replace(/<br\s*\/?>/gi, ' / ').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code))).replace(/\s+/g, ' ').trim();
  return markdown.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_, html: string) => {
    const grid: string[][] = []; const headerRows: number[] = [];
    const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
    rows.forEach((row, rowIndex) => {
      grid[rowIndex] ??= []; let column = 0;
      const cells = [...row[1].matchAll(/<(th|td)\b([^>]*)>([\s\S]*?)<\/\1>/gi)];
      if (cells.some(cell => cell[1].toLowerCase() === 'th')) headerRows.push(rowIndex);
      for (const cell of cells) {
        while (grid[rowIndex][column] !== undefined) column++;
        const rowspan = Number(cell[2].match(/rowspan=["']?(\d+)/i)?.[1] ?? 1);
        const colspan = Number(cell[2].match(/colspan=["']?(\d+)/i)?.[1] ?? 1);
        if (rowspan > 100 || colspan > 30) throw new Error('Unsupported Public table span.');
        for (let r = rowIndex; r < rowIndex + rowspan; r++) {
          grid[r] ??= [];
          for (let c = column; c < column + colspan; c++) grid[r][c] = plain(cell[3]);
        }
        column += colspan;
      }
    });
    return '\n\n' + grid.filter((_, i) => !headerRows.includes(i)).map(row => row.map((cell, column) => {
      const label = [...new Set(headerRows.map(i => grid[i][column]).filter(Boolean))].join(' / ') || `Cột ${column + 1}`;
      return `${label}: ${cell || '(trống)'}`;
    }).join(' | ')).join('\n\n') + '\n\n';
  });
}

export function publicTermsPdf(terms: string, title = 'Quy tắc và điều khoản - Hành Trình Hạnh Phúc - Gia Tăng Bảo Vệ',
  reference: string = syntheticProductCode, version: string = publicPdfVersion): FixturePdf {
  const content = htmlTables(terms.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, ''));
  const sections: FixturePdf['sections'] = [];
  let current = { title: 'Nguồn và giới hạn bản dựng', paragraphs: [
    'Bản dựng lại từ Markdown Public, không phải PDF gốc do doanh nghiệp phát hành. Mốc trang nguồn được giữ trong nội dung; trang PDF bản dựng có thể khác. Chưa được người duyệt nghiệp vụ xác nhận.',
  ] };
  let headers: string[] = [];
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.replace(/<a\s+[^>]*><\/a>/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '').trim();
    if (!line) { headers = []; continue; }
    if (/^## Trang PDF \d+/.test(line)) {
      sections.push(current); current = { title: line.replace(/^## /, 'Mốc nguồn: '), paragraphs: [] }; headers = []; continue;
    }
    if (/^\|[\s:|-]+\|$/.test(line)) continue;
    if (line.startsWith('|')) {
      const cells = line.replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
      if (!headers.length) { headers = cells; continue; }
      current.paragraphs.push(cells.map((cell, i) => `${headers[i] || `Cột ${i + 1}`}: ${cell || '(trống)'}`).join(' | '));
    } else { headers = []; current.paragraphs.push(line.replace(/^#{1,6}\s*/, '')); }
  }
  sections.push(current);
  return { title, reference, version, sourceKind: 'public-markdown', sections };
}
