import { useCallback, useEffect, useState } from 'react';
import { api, type LogEntry } from '../ipc';
import { attempt, useSession } from './state';

/** The whole log, read again whenever a session starts or ends. */
export function useLog(): [LogEntry[] | undefined, () => void] {
  const [log, setLog] = useState<LogEntry[]>();
  const flying = useSession() !== null;
  const read = useCallback(() => void attempt(api.log()).then((found) => found && setLog(found)), []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above.
  useEffect(read, [flying]);
  return [log, read];
}
