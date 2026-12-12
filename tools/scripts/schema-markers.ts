// Prisma aligns columns to the widest field in a model. Ignore padding only;
// a field declared on another model cannot satisfy a Tenant collection check.
export function includesMarker(
  source: string,
  file: string,
  marker: string,
): boolean {
  if (!file.endsWith('.prisma')) return source.includes(marker);
  const normalize = (text: string) => text.replace(/[ \t]+/g, ' ');
  const expected = normalize(marker);
  if (/^\w+ \w+\[\]$/.test(expected)) {
    const tenant = source.match(/^model Tenant\s*\{([^}]+)\}/m)?.[1];
    return !!tenant
      ?.split('\n')
      .some((line) => normalize(line.trim()) === expected);
  }
  return normalize(source).includes(expected);
}
