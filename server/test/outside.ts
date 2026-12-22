import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Outside {
  url: string;
  sent: { chat_id: number; text: string }[];
  pushed: { to: string; title: string }[];
  broken: boolean;
  say: (message: object) => void;
  close: () => void;
}

/** Замена Telegram и сервиса уведомлений на время тестов. */
export async function startOutside(): Promise<Outside> {
  const queue: object[] = [];
  let id = 1;
  const outside: Outside = {
    url: '',
    sent: [],
    pushed: [],
    broken: false,
    say: (message) => queue.push({ update_id: id++, message }),
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
  const server = createServer((request, response) => {
    let raw = '';
    request.on('data', (chunk: Buffer) => (raw += chunk.toString()));
    request.on('end', () => {
      const reply = (body: object) => response.setHeader('Content-Type', 'application/json').end(JSON.stringify(body));
      const body = JSON.parse(raw || '{}');
      if (outside.broken) {
        request.socket.destroy();
        return;
      }
      if (request.url === '/push') {
        outside.pushed.push(...body);
        reply({
          data: body.map((m: { to: string }) =>
            m.to.includes('gone') ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok' },
          ),
        });
        return;
      }
      if (!request.url?.startsWith('/bot123456:')) reply({ ok: false, error_code: 401 });
      else if (request.url.endsWith('/getMe')) reply({ ok: true, result: { username: 'dom_test_bot' } });
      else if (request.url.endsWith('/getUpdates')) setTimeout(() => reply({ ok: true, result: queue.splice(0) }), 15);
      else {
        outside.sent.push(body);
        reply({ ok: true, result: {} });
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  outside.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return outside;
}
