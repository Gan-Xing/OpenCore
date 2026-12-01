const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { test } = require('node:test');

test('both MinIO entry points deliver JSONL bucket notifications', async (t) => {
  const record = { eventName: 's3:ObjectCreated:Put' };
  const server = createServer((_request, response) => {
    response.setHeader('content-type', 'application/x-ndjson');
    response.write('{"Records":null}\n{"Reco');
    response.end(`rds":[${JSON.stringify(record)}]}\n`);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });

  for (const { Client } of [require('minio'), await import('minio')]) {
    const client = new Client({
      endPoint: '127.0.0.1',
      port: server.address().port,
      region: 'us-east-1',
      useSSL: false,
    });
    const listener = client.listenBucketNotification('test-bucket', '', '', [
      's3:ObjectCreated:*',
    ]);
    try {
      const [event] = await once(listener, 'notification', {
        signal: AbortSignal.timeout(5000),
      });
      assert.deepEqual(event, record);
    } finally {
      listener.stop();
    }
  }
});
