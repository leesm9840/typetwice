// Prints a file as workflow annotations, so that it can be read without downloading anything.
import { existsSync, readFileSync } from 'node:fs';
const [, , title, file] = process.argv; const text = existsSync(file) ? readFileSync(file, 'utf8') : `${file} is missing`;
const esc = (s) => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
for (let i = 0, n = 1; i < text.length; i += 30000, n++) console.log(`::notice title=${title} ${n}::${esc(text.slice(i, i + 30000))}`);
