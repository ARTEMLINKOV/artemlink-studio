import { TikTokLiveConnection, WebcastEvent, ControlEvent } from 'tiktok-live-connector';

const TWITCH = 'artemlink0v';
const TIKTOK = 'artemlinkk';
type Message = { id: string; name: string; body: string; createdAt: string };
const state = globalThis as unknown as { externalChat?: Message[] };

function push(source: string, name: string, body: string) {
  const list = state.externalChat!;
  list.push({ id: crypto.randomUUID(), name: `${source} · ${name}`, body: body.slice(0, 500), createdAt: new Date().toISOString() });
  if (list.length > 100) list.shift();
}

function connectTwitch() {
  const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
  ws.onopen = () => { ws.send(`NICK justinfan${Math.floor(Math.random() * 90000) + 10000}`); ws.send(`JOIN #${TWITCH}`); };
  ws.onmessage = event => {
    for (const line of String(event.data).split('\r\n')) {
      if (line.startsWith('PING')) ws.send('PONG :tmi.twitch.tv');
      const match = /^:(\w+)!\S+ PRIVMSG #\S+ :(.*)$/.exec(line);
      if (match) push('Twitch', match[1], match[2]);
    }
  };
  ws.onclose = () => { setTimeout(connectTwitch, 15000).unref(); };
}

function connectTikTok() {
  let retried = false;
  const retry = () => { if (!retried) { retried = true; setTimeout(connectTikTok, 60000).unref(); } };
  const connection = new TikTokLiveConnection(TIKTOK);
  connection.on(WebcastEvent.CHAT, (data: any) => push('TikTok', data.user?.uniqueId || 'зритель', data.comment || ''));
  connection.on(ControlEvent.DISCONNECTED, retry);
  connection.on(ControlEvent.ERROR, () => {});
  connection.connect().catch(retry);
}

export function getExternalChat(): Message[] {
  if (!state.externalChat) { state.externalChat = []; connectTwitch(); connectTikTok(); }
  return state.externalChat;
}
