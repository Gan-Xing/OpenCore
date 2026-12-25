import type { StudioField } from '@opencore/sdk';

// Measure the actual record panel. The navigation and module list can consume
// most of a desktop viewport. Leave room for complete approval and action cells.
export function recordLayout(
  width: number,
  fields: StudioField[],
  approval: boolean,
) {
  const sizes = fields.map((f, i) =>
    i === 0 ? 142 : f.kind === 'number' ? 120 : 136,
  );
  const actions = approval ? 212 : 166;
  const status = 155;
  const creator = 145;
  const updated = 190;
  let remaining = width - actions - (approval ? status : 0);
  let count = 0;
  for (const size of sizes) {
    if (size > remaining) break;
    remaining -= size;
    count++;
  }
  const fits = count === fields.length && remaining >= creator + updated;
  const mode = !width || fits ? 'all' : width < 530 ? 'stacked' : 'summary';
  return { sizes, creator, updated, actions, status, mode, count };
}

// In a compact approval queue keep one numeric measure beside the identifier.
// The editor, workbook, and full table keep the schema order.
export function queueFields(fields: StudioField[], advanced?: boolean) {
  const metric = advanced ? fields.findIndex((f) => f.kind === 'number') : -1;
  return metric <= 1
    ? fields
    : [
        fields[0],
        fields[metric],
        ...fields.slice(1, metric),
        ...fields.slice(metric + 1),
      ];
}
