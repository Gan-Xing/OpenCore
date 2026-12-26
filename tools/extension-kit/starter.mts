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
const managed = process.env.OPENCORE_MANAGED;
if (managed !== undefined && managed !== 'true' && managed !== 'false')
  throw Error('Set OPENCORE_MANAGED to true or false.');
const result =
  managed === 'true'
    ? await reader.consumeGranted(async (event: StudioSignal, key: string) => {
        // Replace with an idempotent business write. No record content, account
        // names, credentials or external URLs are written to this log.
        console.log(
          JSON.stringify({ key, kind: event.kind, revision: event.revision }),
        );
      })
    : await reader.consume(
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
