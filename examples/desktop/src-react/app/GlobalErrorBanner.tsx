import { useEffect, useState } from 'react';

import { Button } from '../ui';
import styles from './GlobalErrorBanner.module.css';

export type GlobalErrorBannerProps = {
  message: string;
  onDismiss: () => void;
};

/** Displays operational errors outside the settings workspace. */
export function GlobalErrorBanner({ message, onDismiss }: GlobalErrorBannerProps) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    setCopyStatus('idle');
  }, [message]);

  if (!message) return null;

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('failed');
    }
  };

  return (
    <section className={styles.banner} role="alert" aria-live="assertive">
      <div className={styles.copy}>
        <strong>操作未完成</strong>
        <span>{message}</span>
      </div>
      <div className={styles.actions}>
        <Button variant="ghost" size="sm" onClick={() => void copyMessage()}>
          {copyStatus === 'copied' ? '已复制' : copyStatus === 'failed' ? '复制失败' : '复制错误'}
        </Button>
        <Button variant="ghost" size="sm" onClick={onDismiss} aria-label="关闭错误提示">
          关闭
        </Button>
      </div>
    </section>
  );
}
