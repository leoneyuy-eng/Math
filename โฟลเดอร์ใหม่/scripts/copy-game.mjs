import { copyFile } from 'node:fs/promises';

await copyFile(new URL('../dist/index.html', import.meta.url), new URL('../Game.html', import.meta.url));
console.log('Created standalone Game.html');
