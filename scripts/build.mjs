// Copies public/ to dist/ with each page's stylesheet and scripts built into it, so a page
// arrives whole in one response and can't show up unstyled when a follow-up request fails.
import { createHash } from 'node:crypto';
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = 'public', OUT = 'dist';
const read = (path) => readFileSync(join(SRC, path), 'utf8');
const hashes = new Set();

rmSync(OUT, { recursive: true, force: true });
cpSync(SRC, OUT, { recursive: true });

for (const file of readdirSync(SRC, { recursive: true }).filter((f) => f.endsWith('.html'))) {
  const html = read(file)
    .replace(/<link rel="stylesheet" href="\/([\w.-]+)">/g, (_, css) => `<style>\n${read(css)}</style>`)
    .replace(/<script src="\/([\w.-]+)"><\/script>/g, (_, js) => {
      const code = `\n${read(js)}`;
      if (/<\/script/i.test(code)) throw new Error(`${js} contains </script`);
      hashes.add(`'sha256-${createHash('sha256').update(code).digest('base64')}'`);
      return `<script>${code}</script>`;
    });
  if (/<script src=|rel="stylesheet"/.test(html)) throw new Error(`${file} still loads a separate file`);
  writeFileSync(join(OUT, file), html);
}

const headers = read('_headers');
if (!headers.includes('SCRIPT_HASHES')) throw new Error('_headers has no SCRIPT_HASHES');
writeFileSync(join(OUT, '_headers'), headers.replace('SCRIPT_HASHES', [...hashes].join(' ')));
