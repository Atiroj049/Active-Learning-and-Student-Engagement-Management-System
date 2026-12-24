import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createMockP1P2, type Mode } from '../scripts/mock-p1p2.js';

// The mock partner on a free port
export async function startMock() {
  const mock = createMockP1P2('partner-key');
  const server = createServer(mock.handler);
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  return {
    ...mock, baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    set: (mode: Mode) => { mock.state.mode = mode; },
    close: () => { server.closeAllConnections(); return new Promise((resolve) => { server.close(resolve); }); },
  };
}
