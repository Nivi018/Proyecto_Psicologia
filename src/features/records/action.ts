import { useLayoutEffect, useRef, useState } from 'react';

export function useRecordAction() {
  const current = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => () => current.current?.abort(), []);

  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setBusy(true);
    try {
      await action(controller.signal);
    } finally {
      current.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return { busy, run };
}
