import { Router, Response } from 'express';

const clients = new Set<Response>();

export const broadcast = (evt: object) => clients.forEach((c) => c.write(`data: ${JSON.stringify(evt)}\n\n`));
export const clientCount = () => clients.size;

export default Router().get('/', (req, res) => {
  // no-transform: compression (ours, or a proxy's) would hold events back in its buffer
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' });
  res.flushHeaders();
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(ping);
    clients.delete(res);
  });
});
