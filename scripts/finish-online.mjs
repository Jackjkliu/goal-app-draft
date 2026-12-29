// Turns a web export into the folder to publish, and refuses if anything private is in it.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const folder = process.argv[2];
const files = readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => join(f.parentPath, f.name));
const problems = files.filter((f) => /\.(otf|map|md|env.*)$/i.test(f)).map((f) => f + ' must stay private');
let publicKey = false;
for (const file of files.filter((f) => /\.(js|html|json)$/.test(f))) {
  const text = readFileSync(file, 'utf8');
  if (/sb_publishable_\w{8}/.test(text)) publicKey = true;
  if (/sb_secret_\w{8}|eyJ[\w-]{20,}\.eyJ|[A-Z]:[\\/]+Users[\\/]|192\.168\.\d/.test(text))
    problems.push(file + ' contains a key, a path or an address from this PC');
}
if (!publicKey) problems.push('No Supabase key was built in, so this would run in practice mode');
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}

const head = `<title>Goal app</title>
    <meta name="description" content="Keep each other going on the goals you choose to share.">
    <meta property="og:title" content="Join me on Goal app">
    <meta property="og:description" content="Keep each other going on the goals you choose to share.">
    <meta name="robots" content="noindex">
    <meta name="referrer" content="no-referrer">
    <link rel="preconnect" href="https://api.fontshare.com">
    <link rel="preconnect" href="https://cdn.fontshare.com" crossorigin>`;
const page = readFileSync(join(folder, 'index.html'), 'utf8');
if (!/<title>.*<\/title>/.test(page)) throw new Error('The exported page has no title to replace');
writeFileSync(join(folder, 'join.html'), page.replace(/<title>.*<\/title>/, head));
// The bare address opens the shared app, not the local demo with sample friends.
writeFileSync(
  join(folder, 'index.html'),
  `<!doctype html><html lang="en"><head><meta charset="utf-8">
    ${head}
    <script>location.replace('join' + location.hash)</script></head>
    <body><a href="join">Open Goal app</a></body></html>\n`,
);
// GitHub Pages skips folders starting with an underscore unless this file exists.
writeFileSync(join(folder, '.nojekyll'), '');
console.log('Ready: ' + files.length + ' files in ' + folder);
