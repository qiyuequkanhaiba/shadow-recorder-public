import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveStudioSegmentLimit, STUDIO_SEGMENT_LIMIT } from '../src-react/lib/studio-segment-window';

assert.equal(STUDIO_SEGMENT_LIMIT, 2000);

assert.equal(resolveStudioSegmentLimit({
  bufferWindowSeconds: 30,
  segmentDurationSeconds: 5,
  historyRetentionMode: 'count',
  historyRetentionMaxSegments: 200,
}), 206);

assert.equal(resolveStudioSegmentLimit({
  bufferWindowSeconds: 600,
  segmentDurationSeconds: 5,
  historyRetentionMode: 'count',
  historyRetentionMaxSegments: 2000,
}), 2000);

assert.equal(resolveStudioSegmentLimit({
  bufferWindowSeconds: 30,
  segmentDurationSeconds: 5,
  historyRetentionMode: 'age',
}), 2000);

assert.ok(resolveStudioSegmentLimit(null) > 72);

function testPlayheadUsesTrackRelativePixelsAndImperativeTransform(): void {
  const source = readFileSync(join(__dirname, '../src-react/components/StudioTimelineDock.tsx'), 'utf8');
  assert.match(source, /const offsetPx = progress \* trackPixelWidth;/);
  assert.match(source, /translate3d\(\$\{offsetPx\}px, 0, 0\) translateX\(-50%\)/);
  assert.doesNotMatch(source, /translate3d\(\$\{pct\}%, 0, 0\)/);
  assert.doesNotMatch(source, /style=\{\{ transform: 'translate3d\(0%, 0, 0\) translateX\(-50%\)' \}\}/);
  assert.match(source, /window\.cancelAnimationFrame\(rafId\)/);
}

testPlayheadUsesTrackRelativePixelsAndImperativeTransform();

console.log('studio-segment-window-test passed');
