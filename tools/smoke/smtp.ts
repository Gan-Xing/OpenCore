import net from 'node:net';

export async function startSmokeSmtpServer({
  password,
  username,
  port = 0,
}: {
  password?: string;
  username?: string;
  port?: number;
}) {
  const messages: string[] = [];
  const commands: string[] = [];
  const server = net.createServer((socket) => {
    socket.setEncoding('utf8');
    let buffer = '';
    let dataMode = false;
    let dataLines: string[] = [];
    let authenticated = !username;

    const write = (line: string) => socket.write(`${line}\r\n`);
    write('220 opencore-smoke ESMTP');

    socket.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.replace(/\r$/, '');
        if (dataMode) {
          if (line === '.') {
            messages.push(dataLines.join('\n'));
            dataLines = [];
            dataMode = false;
            write('250 queued');
          } else {
            dataLines.push(line.startsWith('..') ? line.slice(1) : line);
          }
          continue;
        }

        const upper = line.toUpperCase();
        commands.push(upper);
        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          write('250-opencore-smoke');
          write('250 AUTH PLAIN LOGIN');
        } else if (upper === 'STARTTLS') {
          write('454 TLS not available');
        } else if (upper.startsWith('AUTH PLAIN')) {
          const encoded = line.split(/\s+/)[2] ?? '';
          const decoded = Buffer.from(encoded, 'base64').toString('utf8');
          authenticated = decoded === `\u0000${username}\u0000${password}`;
          write(
            authenticated
              ? '235 authentication successful'
              : '535 authentication failed',
          );
        } else if (upper.startsWith('MAIL FROM')) {
          write(
            authenticated ? '250 sender ok' : '530 authentication required',
          );
        } else if (upper.startsWith('RCPT TO')) {
          write('250 recipient ok');
        } else if (upper === 'DATA') {
          dataMode = true;
          dataLines = [];
          write('354 end with <CR><LF>.<CR><LF>');
        } else if (upper === 'RSET' || upper === 'NOOP') {
          write('250 ok');
        } else if (upper === 'QUIT') {
          write('221 bye');
          socket.end();
        } else {
          write('250 ok');
        }
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen({ host: '127.0.0.1', port }, () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Smoke SMTP server address is unavailable');
  }

  return {
    commands,
    messages,
    port: address.port,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
