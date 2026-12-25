// One batch per command. Replace the output with an idempotent business write.
// Keep the cursor separate for every API, tenant, module and subscriber.
import {
  createExtensionReader,
  type StudioSignal,
} from './lib/tools/extension-kit/index.js';

function setting(name: string) {
  const value = process.env[name];
  if (!value) throw Error('Missing ' + name);
  return value;
}
const reader = createExtensionReader({
  apiUrl: setting('OPENCORE_API_URL'),
  moduleId: setting('OPENCORE_MODULE_ID'),
  token: setting('OPENCORE_TOKEN'),
});
const result = await reader.consume(
  process.env.OPENCORE_CURSOR ?? '0',
  async (event: StudioSignal, key: string) => {
    // Fetch under the same identity. The current record may have advanced.
    const row = await reader.read(event.recordId);
    console.log(
      JSON.stringify({
        key,
        kind: event.kind,
        revision: event.revision,
        currentStatus: row.status,
      }),
    );
  },
  async (sequence) => {
    console.log(JSON.stringify({ checkpoint: sequence }));
  },
);
console.log(JSON.stringify(result));
