import { ChevronDown, ChevronUp, Zap } from 'lucide-react';
import type {
  RecorderMetrics,
  RecorderResourceUsage,
  TestSessionVideoStream,
} from '../../../types/contracts';
import type { CoordinateMappingResult } from '../../components/StudioDrawer';
import type { VideoEncoderSummary } from '../../lib/video-encoder-summary';
import { resolveBackendLabel, resolveHardwareEncoderBrand } from './coordinate-mapping';
import type { PlaybackStreamOption } from './usePlaybackStreams';
import styles from './Workbench.module.css';

export type WorkbenchHudOverlayProps = {
  selectedStream: TestSessionVideoStream | null;
  availablePlaybackStreams: PlaybackStreamOption[];
  activeStreamId: string | null;
  onChangeStream: (streamId: string) => void;
  encoderSummary: VideoEncoderSummary;
  activeEncoderName?: string | null;
  telemetryCollapsed: boolean;
  onToggleTelemetry: (collapsed: boolean) => void;
  metrics: RecorderMetrics | null;
  resourceUsage: RecorderResourceUsage | null;
  showMarkerOverlay: boolean;
  coordinateMappingResult: CoordinateMappingResult | null;
};

export function WorkbenchHudOverlay(props: WorkbenchHudOverlayProps) {
  const displayEncoderLabel =
    resolveHardwareEncoderBrand(props.activeEncoderName) ?? props.encoderSummary.encoderLabel;
  const capturedSteps = props.metrics?.capturedStepsTotal ?? 0;
  const droppedSteps = props.metrics?.droppedStepsTotal ?? 0;
  const stepDropDisplay = capturedSteps > 0 ? `${droppedSteps} / ${capturedSteps}` : '--';
  const memoryDisplay =
    typeof props.resourceUsage?.totalWorkingSetMb === 'number'
      ? `${Math.round(props.resourceUsage.totalWorkingSetMb)} MB`
      : '--';
  const backendLabel = resolveBackendLabel(props.metrics);
  const hasTelemetry = Boolean(props.metrics || props.resourceUsage);

  return (
    <>
      {hasTelemetry ? (
        <div className={styles.hudTopRight} aria-label="实时核心指标">
          {props.telemetryCollapsed ? (
            <button
              type="button"
              className={styles.telemetryPillToggle}
              onClick={() => props.onToggleTelemetry(false)}
              title="展开实时遥测指标"
              aria-label="展开实时遥测指标"
            >
              <span className={styles.telemetryPillDot} />
              <span className={styles.telemetryPillText}>
                <Zap size={11} aria-hidden="true" />
                <span>
                  {typeof props.metrics?.lastCaptureLatencyMs === 'number'
                    ? `${props.metrics.lastCaptureLatencyMs.toFixed(1)}ms`
                    : backendLabel}
                  {displayEncoderLabel && displayEncoderLabel !== '--' ? ` · ${displayEncoderLabel}` : ''}
                </span>
              </span>
              <ChevronDown size={11} aria-hidden="true" />
            </button>
          ) : (
            <div className={styles.telemetryPopover}>
              <div className={styles.metricsGrid}>
                <div className={styles.metricBox}>
                  <span className={styles.metricKicker}>捕获</span>
                  <span className={styles.metricNum}>
                    {typeof props.metrics?.lastCaptureLatencyMs === 'number'
                      ? `${props.metrics.lastCaptureLatencyMs.toFixed(1)}ms`
                      : '--'}
                  </span>
                </div>
                <div className={styles.metricBox}>
                  <span className={styles.metricKicker}>编码</span>
                  <span className={styles.metricNum}>
                    {typeof props.metrics?.lastEncodeLatencyMs === 'number'
                      ? `${props.metrics.lastEncodeLatencyMs.toFixed(1)}ms`
                      : '--'}
                  </span>
                </div>
                <div className={styles.metricBox}>
                  <span className={styles.metricKicker}>丢弃</span>
                  <span className={styles.metricNum}>{stepDropDisplay}</span>
                </div>
                <div className={styles.metricBox}>
                  <span className={styles.metricKicker}>内存</span>
                  <span className={styles.metricNum}>{memoryDisplay}</span>
                </div>
              </div>
              <button
                type="button"
                className={styles.backendBadge}
                onClick={() => props.onToggleTelemetry(true)}
                title="收起遥测指标"
                aria-label="收起遥测指标"
              >
                {backendLabel} · {displayEncoderLabel} <ChevronUp size={11} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      ) : null}

      {props.showMarkerOverlay
        && props.coordinateMappingResult?.success
        && props.coordinateMappingResult.overlay ? (
          <div className={styles.overlayLayer} aria-hidden="true">
            {props.coordinateMappingResult.overlay.type === 'rect' ? (
              <div
                className={styles.overlayBoundingBox}
                style={{
                  left: `${props.coordinateMappingResult.overlay.x}px`,
                  top: `${props.coordinateMappingResult.overlay.y}px`,
                  width: `${props.coordinateMappingResult.overlay.width}px`,
                  height: `${props.coordinateMappingResult.overlay.height}px`,
                }}
              >
                {props.coordinateMappingResult.overlay.label ? (
                  <span className={styles.overlayBoxLabel}>
                    {props.coordinateMappingResult.overlay.label}
                  </span>
                ) : null}
              </div>
            ) : props.coordinateMappingResult.overlay.type === 'point' ? (
              <div
                className={styles.overlayClickPoint}
                style={{
                  left: `${props.coordinateMappingResult.overlay.x}px`,
                  top: `${props.coordinateMappingResult.overlay.y}px`,
                }}
              >
                <span className={styles.clickPulseRing} />
                <span className={styles.clickDot} />
                {props.coordinateMappingResult.overlay.label ? (
                  <span className={styles.overlayPointLabel}>
                    {props.coordinateMappingResult.overlay.label}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
    </>
  );
}
