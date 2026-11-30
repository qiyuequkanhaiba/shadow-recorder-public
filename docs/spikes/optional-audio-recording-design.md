# Optional Audio Recording Design (X5 Spike)

## Goals & Scope

Add optional **system loopback audio (WASAPI loopback)** and **microphone capture** alongside the existing video ring buffer (`src/session/video_ring.rs`) while keeping audio strictly **opt-in (default off)** and privacy-gated.

## Reference Capabilities

As documented in `tools/windows-record-fork/README.md`, `windows-record` provides the core Windows audio configuration surface:
- `capture_audio`: capture system loopback audio via WASAPI loopback.
- `capture_microphone`: capture selected/default microphone stream.
- `audio_source`: selectable audio source backend (`default`, `system`, `microphone`).
- `microphone_device`: optional explicit microphone device identifier.
- `system_volume` / `microphone_volume`: independent gain scaling.

## Architecture & Ring Buffer Integration

```
+------------------------+     PCM / AAC packets     +--------------------------+
| WASAPI Loopback Thread | ------------------------> |                          |
+------------------------+                           |  Session Audio Buffer    |
                                                     |  (time-aligned PTS ms)   |
+------------------------+     PCM / AAC packets     |                          |
| Microphone Thread      | ------------------------> +------------+-------------+
+------------------------+                                        |
                                                                  v
+------------------------+   MP4 segment boundaries  +--------------------------+
| Video Encoder / Ring   | ------------------------> | FFmpeg A/V Mux & Export  |
| (H.264/HEVC segments)  |                           | (itsoffset sync + trim)  |
+------------------------+                           +--------------------------+
```

1. **Clock Synchronization**: Both audio packets and video frames derive monotonic timestamps from the shared `Instant` session origin so clip exports (`ffmpeg-clip.ts`) stay synchronized when cutting range `[startMs, endMs]`.
2. **Retention Alignment**: Audio chunks live beside or muxed inside the rolling MP4 segments under `video/segments/<displayId>/`, inheriting the same retention window (`historyRetentionMode`, `historyRetentionHours`, `historyRetentionMaxSegments`) and defect protected ranges.
3. **Graceful Degradation**: Missing microphone devices or WASAPI init failures emit structured telemetry (`AudioCaptureDegraded`) and allow video recording to continue uninterrupted.

## Privacy & Default-Off Safety Gate

Audio can unintentionally capture third-party conversations or confidential speech, so the desktop config and UI enforce two independent gates:
1. **Default Off**: `DEFAULT_AUDIO_CAPTURE_ENABLED = false`, `DEFAULT_SYSTEM_AUDIO_ENABLED = false`, and `DEFAULT_MICROPHONE_CAPTURE_ENABLED = false` in `src/config.rs`, `src/types.rs`, `examples/desktop/src-electron/modules/reqcase-shadow-recorder/ipc.ts`, and `examples/desktop/src-react/lib/tuning-advisor.ts`.
2. **Explicit Consent Gate**:
   - In `examples/desktop/src-react/features/settings/CaptureSettingsSection.tsx`, the user must check the privacy acknowledgment (`audioPrivacyAcknowledgedAt`) before audio switches become interactive.
   - Unchecking the acknowledgment clears `audioPrivacyAcknowledgedAt` and resets all audio capture flags to `false`.
   - `examples/desktop/src-electron/modules/reqcase-shadow-recorder/settings-store.ts` coerces `audioCaptureEnabled`, `systemAudioEnabled`, and `microphoneCaptureEnabled` back to `false` if `audioPrivacyAcknowledgedAt` is absent, and `src/config.rs` `RecorderConfig::normalized()` clears sub-toggles whenever `audio_capture_enabled == false`.

## Export & Redaction Policy

- Before future native WASAPI audio segments are enabled by default in exports, evidence export (`evidence-export.ts`) should offer explicit audio inclusion / mute-strip (`-an`) controls so users can share visual steps without voice tracks.
- AI replay polishing (`ai-provider.ts`) must never transmit raw audio streams or unredacted speech transcripts without explicit user action.
