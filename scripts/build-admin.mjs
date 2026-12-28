import { mkdir, writeFile } from 'node:fs/promises';
import { adminPage } from '../dist/admin-page.js';

// Import only the static page; never start the bot or load its credentials.
const output = new URL('../public/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL('index.html', output), adminPage, 'utf8');
console.log('Built static Dharmy admin in public/index.html');
