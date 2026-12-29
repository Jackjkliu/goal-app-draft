import { useRef, useState } from 'react';

// Server calls go through here: one at a time, with one error message.
export function useAction() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  async function run(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(undefined);
    try {
      await action();
    } catch {
      setMessage('That didn’t work. Check your connection and try again.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { run, busy, message, setMessage };
}
