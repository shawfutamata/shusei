import type { ChatMessage, MessageThread, ReceivedIntroduction } from './api';

export const reportReasons = [
  ['external_community', '外部コミュニティ・オンラインサロン等への勧誘'],
  ['religious_solicitation', '宗教・宗教団体への勧誘'],
  ['network_marketing', 'ネットワークビジネス・マルチ商法への勧誘'],
  ['sales_solicitation', '案件と関係のない営業・勧誘'],
  ['misleading', '虚偽・誤解を招く内容'],
  ['inappropriate', '不適切・迷惑な内容'],
  ['other', 'その他'],
] as const;
export type ReportReason = typeof reportReasons[number][0];
export const reportMaxLength = 1000;

export function prepareRequestReport(reason: ReportReason | '', details: string) {
  if (!reason) return null;
  const normalized = details.trim();
  // サーバーと同じ条件に揃え、短すぎる「その他」を送信しない。
  if (normalized.length > reportMaxLength || (reason === 'other' && normalized.length < 5)) return null;
  return { reason, details: normalized };
}

export function offerThreadParams(item: Pick<ReceivedIntroduction, 'id' | 'source' | 'locked'>, threads: MessageThread[]) {
  if (item.locked) return null;
  const kind = item.source === 'ad' ? 'ad' : 'intro';
  const thread = threads.find((entry) => entry.kind === kind && entry.chatId === item.id);
  if (!thread || thread.locked) return null;
  return { chat: thread.chatId, key: thread.key, name: thread.partnerName };
}

export const threadPollIntervalMs = 9_000;

// Webのタイマーは既定のグローバルから呼ぶ。別オブジェクトのメソッドとして渡すと会話表示時に失敗する。
const threadScheduler = {
  setInterval: (callback: () => void, delay: number) => globalThis.setInterval(callback, delay),
  clearInterval: (timer: ReturnType<typeof setInterval>) => globalThis.clearInterval(timer),
};

// 通信が遅くても重ねて取得しない。停止した後に届いた応答は画面へ渡さない。
export function startConversationPolling<T>(
  read: () => Promise<T>,
  onResult: (result: T) => void,
  onError: (error: unknown) => void,
  mayRead: () => boolean = () => true,
  scheduler = threadScheduler,
) {
  let stopped = false;
  let inFlight = false;
  async function tick() {
    if (stopped || inFlight || !mayRead()) return;
    inFlight = true;
    try {
      const result = await read();
      if (!stopped) onResult(result);
    } catch (error) {
      if (!stopped) onError(error);
    } finally {
      inFlight = false;
    }
  }
  const timer = scheduler.setInterval(tick, threadPollIntervalMs);
  void tick();
  return () => { stopped = true; scheduler.clearInterval(timer); };
}

export function sameConversationMessages(previous: ChatMessage[] | null, next: ChatMessage[]) {
  return previous !== null && previous.length === next.length && previous.every((message, index) => {
    const other = next[index];
    return message.id === other.id && message.body === other.body && message.mine === other.mine
      && message.createdAt === other.createdAt && message.senderName === other.senderName
      && message.imageUrl === other.imageUrl && message.imageExpired === other.imageExpired;
  });
}
