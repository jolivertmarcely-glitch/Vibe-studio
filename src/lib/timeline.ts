import { Clip, EasingType, Keyframe, TransformValues } from '../types/project';

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Convert source-media duration to timeline duration, including a variable-speed ramp. */
export function timelineDurationForClip(clip: Clip): number {
  const sourceDuration = Math.max(0, clip.duration);
  if (!clip.speedCurve?.length) return sourceDuration / Math.max(0.05, clip.speed ?? 1);
  let low = 0;
  let high = sourceDuration / 0.05;
  for (let i = 0; i < 32; i++) {
    const mid = (low + high) / 2;
    if (sourceTimeAtTimelineTime(clip, mid) < sourceDuration) low = mid; else high = mid;
  }
  return (low + high) / 2;
}

export const clipEnd = (clip: Clip) => clip.start + timelineDurationForClip(clip);
export const timelineDuration = (clips: Clip[]) => clips.reduce((end, clip) => Math.max(end, clipEnd(clip)), 0);

export function makeKeyframe(clip: Clip, localTime: number): Keyframe {
  return {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    time: clamp(localTime, 0, clip.duration),
    values: { x: clip.x ?? 0, y: clip.y ?? 0, scale: clip.scale, rotation: clip.rotation, opacity: clip.opacity },
    interpolation: 'linear',
  };
}

/** Evaluate a cubic Bézier easing curve. The x coordinate is inverted by binary search. */
export function cubicBezierProgress(t: number, points: [number, number, number, number]): number {
  const [x1, y1, x2, y2] = points;
  const sample = (a: number, b: number, t0: number) => 3 * (1 - t0) ** 2 * t0 * a + 3 * (1 - t0) * t0 ** 2 * b + t0 ** 3;
  let low = 0, high = 1, u = clamp(t, 0, 1);
  for (let i = 0; i < 18; i++) {
    const x = sample(x1, x2, u);
    if (Math.abs(x - t) < 0.0001) break;
    if (x < t) low = u; else high = u;
    u = (low + high) / 2;
  }
  return clamp(sample(y1, y2, u), 0, 1);
}

export function easeProgress(t: number, easing: EasingType = 'linear', bezier?: [number, number, number, number]): number {
  const x = clamp(t, 0, 1);
  switch (easing) {
    case 'hold': return x >= 1 ? 1 : 0;
    case 'easeIn': return x * x;
    case 'easeOut': return 1 - (1 - x) * (1 - x);
    case 'easeInOut': return x < 0.5 ? 2 * x * x : 1 - ((-2 * x + 2) ** 2) / 2;
    case 'elastic': return x === 0 || x === 1 ? x : -(2 ** (10 * x - 10)) * Math.sin((x * 10 - 10.75) * (2 * Math.PI / 3));
    case 'bounce': {
      const n = 7.5625, d = 2.75;
      if (x < 1 / d) return n * x * x;
      if (x < 2 / d) { const shifted = x - 1.5 / d; return n * shifted * shifted + 0.75; }
      if (x < 2.5 / d) { const shifted = x - 2.25 / d; return n * shifted * shifted + 0.9375; }
      const shifted = x - 2.625 / d;
      return n * shifted * shifted + 0.984375;
    }
    case 'bezier': return cubicBezierProgress(x, bezier ?? [0.25, 0.1, 0.25, 1]);
    default: return x;
  }
}

/** Returns the animated transform at a clip-local time. */
export function valueAt(clip: Clip, localTime: number): TransformValues {
  const base: TransformValues = { x: clip.x ?? 0, y: clip.y ?? 0, scale: clip.scale, rotation: clip.rotation, opacity: clip.opacity };
  const frames = [...(clip.keyframes || [])].sort((a, b) => a.time - b.time);
  if (!frames.length) return base;
  const before = [...frames].reverse().find(frame => frame.time <= localTime);
  const after = frames.find(frame => frame.time >= localTime);
  if (!before) return { ...base, ...after?.values };
  if (!after || before.id === after.id || before.interpolation === 'hold') return { ...base, ...before.values };
  const raw = clamp((localTime - before.time) / Math.max(0.0001, after.time - before.time), 0, 1);
  const t = easeProgress(raw, after.easing ?? (after.interpolation === 'hold' ? 'hold' : 'linear'), after.bezier);
  const result = { ...base };
  (Object.keys(base) as (keyof TransformValues)[]).forEach(key => {
    const a = before.values[key] ?? base[key];
    const b = after.values[key] ?? base[key];
    result[key] = a + (b - a) * t;
  });
  return result;
}

export function upsertKeyframe(clip: Clip, frame: Keyframe): Keyframe[] {
  const frames = clip.keyframes || [];
  const index = frames.findIndex(item => Math.abs(item.time - frame.time) < 0.03);
  if (index < 0) return [...frames, frame].sort((a, b) => a.time - b.time);
  return frames.map((item, i) => i === index ? { ...frame, id: item.id } : item).sort((a, b) => a.time - b.time);
}

export function moveClip(clips: Clip[], clipId: string, newStart: number): Clip[] {
  return clips.map(clip => clip.id === clipId ? { ...clip, start: Math.max(0, newStart) } : clip);
}

export function clipsAtTime(clips: Clip[], time: number): Clip[] {
  return clips.filter(clip => time >= clip.start && time <= clipEnd(clip));
}

export function snapTime(time: number, fps: number): number {
  const safeFps = Math.max(1, fps || 30);
  return Math.round(Math.max(0, time) * safeFps) / safeFps;
}

/**
 * Map clip-local timeline seconds to source seconds using a speed-ramp curve.
 * Curve points are timeline-local seconds and playback-rate multipliers. Between
 * points, speed is linearly interpolated and integrated with small deterministic steps.
 */
export function sourceTimeAtTimelineTime(clip: Clip, timelineLocalTime: number): number {
  const t = Math.max(0, timelineLocalTime);
  const points = [...(clip.speedCurve ?? [])].filter(p => Number.isFinite(p.time) && Number.isFinite(p.speed) && p.speed > 0).sort((a, b) => a.time - b.time);
  if (!points.length) return clamp(t * Math.max(0.05, clip.speed ?? 1), 0, clip.duration);
  const base = Math.max(0.05, clip.speed ?? 1);
  const steps = Math.max(1, Math.ceil(t * 60));
  const dt = t / steps;
  let source = 0;
  for (let i = 0; i < steps; i++) {
    source += (
      speedAtTimeFromPoints(points, base, i * dt) +
      speedAtTimeFromPoints(points, base, (i + 1) * dt)
    ) * 0.5 * dt;
  }
  return clamp(source, 0, clip.duration);
}

function speedAtTimeFromPoints(points: NonNullable<Clip['speedCurve']>, base: number, time: number): number {
  let next: NonNullable<Clip['speedCurve']>[number] | undefined;
  let previous: NonNullable<Clip['speedCurve']>[number] | undefined;
  for (const point of points) {
    if (point.time <= time) previous = point;
    if (point.time >= time) {
      next = point;
      break;
    }
  }
  if (!previous) return next?.speed ?? base;
  if (!next || next.time === previous.time) return previous.speed;
  const ratio = easeProgress((time - previous.time) / (next.time - previous.time), next.easing ?? 'linear', next.bezier);
  return previous.speed + (next.speed - previous.speed) * ratio;
}

export function speedAtTimelineTime(clip: Clip, timelineLocalTime: number): number {
  const points = [...(clip.speedCurve ?? [])]
    .filter(point => Number.isFinite(point.time) && Number.isFinite(point.speed) && point.speed > 0)
    .sort((a, b) => a.time - b.time);
  return speedAtTimeFromPoints(points, Math.max(0.05, clip.speed ?? 1), Math.max(0, timelineLocalTime));
}

export function timelineTimeAtSourceTime(clip: Clip, sourceTime: number): number {
  const target = clamp(sourceTime, 0, clip.duration);
  let low = 0;
  let high = timelineDurationForClip(clip);
  for (let iteration = 0; iteration < 28; iteration++) {
    const middle = (low + high) / 2;
    if (sourceTimeAtTimelineTime(clip, middle) < target) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** Linear audio envelope (0..1) evaluated in source-clip seconds. */
export function audioGainAt(clip: Clip, localTime: number): number {
  const duration = Math.max(0, clip.duration);
  const t = clamp(localTime, 0, duration);
  const volume = clamp(clip.volume ?? 100, 0, 200) / 100;
  const fadeIn = clamp(clip.fadeIn ?? 0, 0, duration);
  const fadeOut = clamp(clip.fadeOut ?? 0, 0, duration);
  const fadeInGain = fadeIn > 0 ? clamp(t / fadeIn, 0, 1) : 1;
  const fadeOutGain = fadeOut > 0 ? clamp((duration - t) / fadeOut, 0, 1) : 1;
  return volume * Math.min(fadeInGain, fadeOutGain);
}

/** Keep fade durations valid when a clip is shortened. */
export function normalizeAudioFades(clip: Clip): Clip {
  const duration = Math.max(0, clip.duration);
  const fadeIn = clamp(clip.fadeIn ?? 0, 0, duration);
  const fadeOut = clamp(clip.fadeOut ?? 0, 0, duration);
  const total = fadeIn + fadeOut;
  if (total <= duration || total === 0) return { ...clip, fadeIn, fadeOut };
  const ratio = duration / total;
  return { ...clip, fadeIn: fadeIn * ratio, fadeOut: fadeOut * ratio };
}


export type SplitClipResult = { left: Clip; right: Clip; cutSourceTime: number };

/** Split on the timeline grid while preserving source trims and variable-speed points. */
export function splitClipAtTimelineTime(clip: Clip, timelineTime: number, fps = 30): SplitClipResult | null {
  const totalTimelineDuration = timelineDurationForClip(clip);
  const localTimelineTime = snapTime(timelineTime - clip.start, fps);
  if (totalTimelineDuration < 2 / fps || localTimelineTime < 1 / fps || localTimelineTime > totalTimelineDuration - 1 / fps) return null;

  const sourceOffset = sourceTimeAtTimelineTime(clip, localTimelineTime);
  if (sourceOffset < 1 / fps || sourceOffset > clip.duration - 1 / fps) return null;
  const sourceCut = clip.trimStart + sourceOffset;
  const leftDuration = sourceOffset;
  const rightDuration = clip.duration - sourceOffset;
  const frames = [...(clip.keyframes ?? [])].sort((a, b) => a.time - b.time);
  const cutTransform = valueAt(clip, sourceOffset);
  const splitKeyframe = { id: `${clip.id}-split-keyframe`, time: sourceOffset, values: cutTransform, interpolation: 'linear' as const };
  const leftFrames = [...frames.filter(frame => frame.time < sourceOffset), splitKeyframe];
  const rightFrames = [
    { ...splitKeyframe, time: 0 },
    ...frames.filter(frame => frame.time > sourceOffset).map(frame => ({ ...frame, time: frame.time - sourceOffset })),
  ];
  const speedPoints = [...(clip.speedCurve ?? [])].sort((a, b) => a.time - b.time);
  const previousSpeedPoint = [...speedPoints].reverse().find(point => point.time <= localTimelineTime);
  const nextSpeedPoint = speedPoints.find(point => point.time >= localTimelineTime);
  const cutSpeed = !previousSpeedPoint ? (nextSpeedPoint?.speed ?? (clip.speed ?? 1))
    : !nextSpeedPoint || nextSpeedPoint.time === previousSpeedPoint.time ? previousSpeedPoint.speed
    : previousSpeedPoint.speed + (nextSpeedPoint.speed - previousSpeedPoint.speed) * easeProgress((localTimelineTime - previousSpeedPoint.time) / (nextSpeedPoint.time - previousSpeedPoint.time), nextSpeedPoint.easing ?? 'linear');
  const leftSpeedCurve = [...speedPoints.filter(point => point.time < localTimelineTime), { time: localTimelineTime, speed: cutSpeed }];
  const rightSpeedCurve = [
    { time: 0, speed: cutSpeed },
    ...speedPoints.filter(point => point.time > localTimelineTime).map(point => ({ ...point, time: point.time - localTimelineTime })),
  ];
  const fadeIn = clamp(clip.fadeIn ?? 0, 0, clip.duration);
  const fadeOut = clamp(clip.fadeOut ?? 0, 0, clip.duration);
  const left = normalizeAudioFades({
    ...clip, duration: leftDuration, trimEnd: sourceCut,
    fadeOut: Math.max(0, fadeOut - rightDuration),
    keyframes: leftFrames, speedCurve: leftSpeedCurve,
  });
  const right = normalizeAudioFades({
    ...clip,
    id: `${clip.id}-split-${Math.round(timelineTime * fps)}`,
    name: `${clip.name} (suite)`,
    start: clip.start + localTimelineTime,
    duration: rightDuration,
    trimStart: sourceCut,
    fadeIn: Math.max(0, fadeIn - leftDuration),
    keyframes: rightFrames,
    speedCurve: rightSpeedCurve,
  });
  return { left, right, cutSourceTime: sourceCut };
}

/** Remove a clip and close the gap on its own track only. */
export function rippleDeleteClip(clips: Clip[], clipId: string): Clip[] {
  const target = clips.find(clip => clip.id === clipId);
  if (!target) return clips;
  const removedDuration = timelineDurationForClip(target);
  const removedEnd = target.start + removedDuration;
  return clips
    .filter(clip => clip.id !== clipId)
    .map(clip => clip.track === target.track && clip.start >= removedEnd - 0.0001
      ? { ...clip, start: Math.max(target.start, clip.start - removedDuration) }
      : clip);
}

/** Move a clip while optionally snapping its start to the project frame grid. */
export function moveClipToTime(clips: Clip[], clipId: string, newStart: number, fps = 30): Clip[] {
  return clips.map(clip => clip.id === clipId ? { ...clip, start: snapTime(newStart, fps) } : clip);
}
