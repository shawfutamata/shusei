'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export default function RecommendationSettingsDialog({ children, onDismiss }: {
  children: ReactNode;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  function close() {
    ref.current?.close();
    onDismiss();
  }

  return (
    <dialog ref={ref} className="recommendation-settings-dialog" aria-labelledby="recommendation-keywords-heading"
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div className="recommendation-settings-dialog-content">
        <div className="recommendation-settings-dialog-actions">
          <button type="button" aria-label="閉じる" onClick={close}>×</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
