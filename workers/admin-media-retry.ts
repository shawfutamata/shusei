import { runAdminMediaRetry, type MediaRetryBindings } from '../db/admin-media-retry';

// この専用Workerは書き戻し/POST入口を持たない。本番のトリガーはこの変更では設定しない。
const worker = {
  async scheduled(_controller: ScheduledController, bindings: MediaRetryBindings) {
    try {
      await runAdminMediaRetry(bindings);
    } catch {
      // 保存先や秘密の値をログへ流さず、Workerの実行失敗として記録する。
      throw new Error('Admin media cleanup retry run failed');
    }
  },
};

export default worker;
