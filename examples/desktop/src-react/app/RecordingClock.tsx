import { useElapsedRecordingClock, formatElapsedClock } from './recorder-page-effects';

export type RecordingClockProps = {
  isRecording: boolean;
  isPaused: boolean;
  startedAtMs?: number;
};

/** Leaf clock component so elapsed ticks never re-render RecorderPage. */
export function RecordingClock({ isRecording, isPaused, startedAtMs }: RecordingClockProps) {
  const elapsedMs = useElapsedRecordingClock({ isRecording, isPaused, startedAtMs });
  if (!isRecording) return <>待机就绪</>;
  if (isPaused) return <>已暂停</>;
  return <>{formatElapsedClock(elapsedMs)}</>;
}
