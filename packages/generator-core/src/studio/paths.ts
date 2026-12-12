import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDefinition } from '@opencore/contracts';
import { evaluatePathSafety } from '../safety/path-safety';

// Reject links in all existing components, including dangling links. Permit
// fresh paths, but never follow an alias into another workspace or file.
export function studioPath(
  root: string,
  relative: string,
  maxBytes = 16 * 1024 * 1024,
) {
  if (
    !relative ||
    relative.includes('\\') ||
    evaluatePathSafety(relative).blocked
  ) {
    throw new Error('Expected a safe workspace-relative path.');
  }
  let path = root;
  const parts = relative.split('/');
  for (const [index, part] of parts.entries()) {
    path = join(path, part);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) continue;
    const leaf = index === parts.length - 1;
    if (
      leaf
        ? !stat.isFile() || stat.nlink !== 1 || stat.size > maxBytes
        : !stat.isDirectory()
    ) {
      throw new Error(
        'Expected a regular workspace file without links: ' + relative,
      );
    }
  }
  return path;
}

export function readStudioDefinition(root: string, schemaPath: string) {
  if (!schemaPath.endsWith('.json'))
    throw new Error('Studio input must be a JSON file.');
  // A generated model repeats select values as literal unions, and escaping
  // can expand those strings. Its allowed size exceeds that of the input.
  const text = readFileSync(
    studioPath(root, schemaPath, 2 * 1024 * 1024),
    'utf8',
  );
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('Invalid Studio definition JSON.');
  }
  return parseDefinition(value);
}
