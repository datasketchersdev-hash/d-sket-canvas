import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const moduleName = 'virtual:canvas-legal-documents';
const resolvedModuleName = `\0${moduleName}`;
const documentDirectory = new URL('../../docs/legal/', import.meta.url);

async function readLegalDocument(filePath: string): Promise<string> {
  const source = (await readFile(filePath, 'utf8')).replace(/\r\n/g, '\n');
  const document = source.match(/^# [^\n]+\n+([\s\S]+)$/);
  if (!document) throw new Error(`Missing legal document heading or body: ${filePath}`);
  if (/\[확정 필요(?:\]|:)|^## 공개 전 확인 사항$/m.test(source)) {
    throw new Error(`Legal document contains internal review markers: ${filePath}`);
  }

  return document[1].trim();
}

export function canvasLegalDocuments(): Plugin {
  return {
    name: 'canvas-legal-documents',
    resolveId(id) {
      if (id === moduleName) return resolvedModuleName;
    },
    async load(id) {
      if (id !== resolvedModuleName) return;

      const termsPath = fileURLToPath(new URL('canvas-beta-terms.ko.md', documentDirectory));
      const privacyPath = fileURLToPath(new URL('canvas-beta-privacy.ko.md', documentDirectory));
      this.addWatchFile(termsPath);
      this.addWatchFile(privacyPath);
      const [terms, privacy] = await Promise.all([
        readLegalDocument(termsPath),
        readLegalDocument(privacyPath),
      ]);

      return `export const termsDocument = ${JSON.stringify(terms)};\nexport const privacyDocument = ${JSON.stringify(privacy)};`;
    },
  };
}
