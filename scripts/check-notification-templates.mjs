import { readFileSync } from 'fs';

const enumSource = readFileSync('notification-service/src/main/java/com/ridehailing/notificationservice/entity/NotificationType.java', 'utf8');
const body = enumSource.slice(enumSource.indexOf('{') + 1, enumSource.lastIndexOf('}'));
const types = body.split(',').map((v) => v.replace(/\/\/.*$/gm, '').trim()).filter((v) => /^[A-Z_]+$/.test(v));

const templatesSource = readFileSync('frontend/src/app/core/notification-text.ts', 'utf8');
const declared = new Set([...templatesSource.matchAll(/^\s{2}([A-Z_]+_(?:RIDER|DRIVER)):\s*\{/gm)].map((m) => m[1]));

const audiences = ['RIDER', 'DRIVER'];
const missing = [];
for (const type of types) {
  for (const audience of audiences) {
    const key = `${type}_${audience}`;
    if (!declared.has(key)) missing.push(key);
  }
}

const emptyText = [];
for (const match of templatesSource.matchAll(/^\s{2}([A-Z_]+_(?:RIDER|DRIVER)):\s*\{([\s\S]*?)\n  \},/gm)) {
  const [, key, block] = match;
  const en = (block.match(/en:/g) ?? []).length;
  const ar = (block.match(/ar:/g) ?? []).length;
  if (en !== 2 || ar !== 2) emptyText.push(`${key} (en ${en}, ar ${ar})`);
}

if (missing.length) {
  console.error(`Notification types with no template: ${missing.join(', ')}`);
}
if (emptyText.length) {
  console.error(`Templates missing a title or body in a language: ${emptyText.join(', ')}`);
}
if (missing.length || emptyText.length) process.exit(1);
console.log(`Every notification type has a title and a body in both languages (${types.length} types x ${audiences.length} audiences).`);
