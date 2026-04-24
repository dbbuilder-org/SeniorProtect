/**
 * PDF export for Legacy memories using pdfmake 0.3.x (server-side).
 * Fonts: bundled Roboto TTF files from the pdfmake package.
 */

import { createRequire } from 'module';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));

// pdfmake is a CommonJS singleton
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfmake = require('pdfmake') as {
  addFonts: (fonts: Record<string, unknown>) => void;
  createPdf: (docDef: unknown) => { getBuffer: () => Promise<Buffer> };
};

// Resolve bundled Roboto fonts from pdfmake package
const pdfmakeDir = resolve(require.resolve('pdfmake/package.json'), '..');
const ROBOTO = resolve(pdfmakeDir, 'fonts/Roboto');

let fontsLoaded = false;
function ensureFonts() {
  if (fontsLoaded) return;
  pdfmake.addFonts({
    Roboto: {
      normal: resolve(ROBOTO, 'Roboto-Regular.ttf'),
      bold: resolve(ROBOTO, 'Roboto-Medium.ttf'),
      italics: resolve(ROBOTO, 'Roboto-Italic.ttf'),
      bolditalics: resolve(ROBOTO, 'Roboto-MediumItalic.ttf'),
    },
  });
  fontsLoaded = true;
}

interface MemoryRow {
  question_text: string;
  category: string;
  response_text: string | null;
  ai_summary: string | null;
  emotional_tone: string | null;
  responded_at: string;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

function groupByCategory(memories: MemoryRow[]): Map<string, MemoryRow[]> {
  const groups = new Map<string, MemoryRow[]>();
  for (const m of memories) {
    const cat = m.category || 'Other';
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat)!.push(m);
  }
  return groups;
}

export async function generateMemoryPdf(ownerName: string, memories: MemoryRow[]): Promise<Buffer> {
  ensureFonts();

  const content: unknown[] = [];

  // Cover
  content.push({ text: ownerName ? `${ownerName}'s Story` : 'My Story', fontSize: 28, bold: true, color: '#4A148C', margin: [0, 0, 0, 6] });
  content.push({ text: 'A life preserved in their own words', fontSize: 16, italics: true, color: '#757575', margin: [0, 0, 0, 4] });
  content.push({
    text: `${memories.length} memor${memories.length !== 1 ? 'ies' : 'y'} · Exported ${new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`,
    fontSize: 12,
    color: '#9E9E9E',
    margin: [0, 0, 0, 24],
  });
  content.push({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 2, lineColor: '#7B1FA2' }], margin: [0, 0, 0, 24] });

  // Memories grouped by category
  const groups = groupByCategory(memories);
  for (const [category, items] of groups) {
    content.push({ text: category, fontSize: 18, bold: true, color: '#4A148C', margin: [0, 0, 0, 12] });

    for (const m of items) {
      const cardContent: unknown[] = [];

      cardContent.push({ text: m.question_text, fontSize: 12, italics: true, color: '#757575', margin: [0, 0, 0, 6] });

      if (m.ai_summary) {
        cardContent.push({ text: m.ai_summary, fontSize: 12, italics: true, color: '#6A1B9A', margin: [0, 0, 0, 8] });
      }

      cardContent.push({ text: m.response_text || '', fontSize: 14, lineHeight: 1.7, color: '#212121' });

      if (m.responded_at) {
        cardContent.push({ text: formatDate(m.responded_at), fontSize: 11, color: '#9E9E9E', margin: [0, 8, 0, 0] });
      }

      content.push({
        table: {
          widths: ['*'],
          body: [[{ stack: cardContent, fillColor: '#FAFAFA' }]],
        },
        layout: {
          hLineWidth: () => 0,
          vLineWidth: (i: number) => (i === 0 ? 3 : 0),
          vLineColor: () => '#7B1FA2',
          paddingLeft: () => 14,
          paddingRight: () => 14,
          paddingTop: () => 14,
          paddingBottom: () => 14,
        },
        margin: [0, 0, 0, 10],
      });
    }

    content.push({ text: '', margin: [0, 0, 0, 16] });
  }

  // Footer
  content.push({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1, lineColor: '#E0E0E0' }], margin: [0, 0, 0, 16] });
  content.push({
    text: 'Preserved with SeniorProtect — protecting seniors online and capturing their life stories.',
    fontSize: 11,
    italics: true,
    color: '#9E9E9E',
    alignment: 'center',
  });

  const docDef = {
    content,
    defaultStyle: { font: 'Roboto', fontSize: 12, lineHeight: 1.5 },
    pageMargins: [40, 40, 40, 60],
    info: {
      title: ownerName ? `${ownerName}'s Story` : 'My Story',
      author: ownerName || 'SeniorProtect User',
      subject: 'Life memories preserved with SeniorProtect',
    },
  };

  return pdfmake.createPdf(docDef).getBuffer();
}
