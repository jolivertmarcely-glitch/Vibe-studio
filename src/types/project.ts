export type MediaKind = 'video' | 'image' | 'audio';
export type TrackKind = 'video' | 'audio' | 'overlay';
export type TransformValues = { scale: number; rotation: number; opacity: number; x: number; y: number };
export type EasingType = 'linear' | 'hold' | 'easeIn' | 'easeOut' | 'easeInOut' | 'elastic' | 'bounce' | 'bezier';
export type Keyframe = {
  id: string;
  time: number;
  values: Partial<TransformValues>;
  interpolation: 'linear' | 'hold';
  easing?: EasingType;
  /** Cubic Bézier control points [x1, y1, x2, y2], each in 0..1. */
  bezier?: [number, number, number, number];
};
export type SpeedPoint = { time: number; speed: number; easing?: EasingType; bezier?: [number, number, number, number] };
export type ColorAdjustments = {
  brightness: number; contrast: number; saturation: number; temperature: number;
  exposure?: number; highlights?: number; shadows?: number; tint?: number;
  sharpness?: number; vignette?: number;
};
export type EffectParameterValue = number | string | boolean;
export type EffectConfig = { id: string; type: string; enabled: boolean; parameters: Record<string, EffectParameterValue> };
export type BlendMode = 'normal' | 'screen' | 'multiply' | 'add' | 'overlay';
export type MaskConfig = { type: 'rectangle' | 'ellipse' | 'linear' | 'radial'; feather: number; invert: boolean; points?: { x: number; y: number }[] };
export type Clip = {
  id: string; name: string; uri: string; kind: MediaKind; duration: number;
  start: number; trimStart: number; trimEnd: number; track: TrackKind;
  scale: number; rotation: number; opacity: number; effects: string[];
  x?: number; y?: number; anchorX?: number; anchorY?: number;
  speed?: number; speedCurve?: SpeedPoint[]; keyframes?: Keyframe[];
  text?: string; textColor?: string; textSize?: number;
  color?: ColorAdjustments; effectConfigs?: EffectConfig[];
  volume?: number; fadeIn?: number; fadeOut?: number;
  groupId?: string; layerOrder?: number; blendMode?: BlendMode; mask?: MaskConfig;
};
export type Project = { id: string; name: string; updatedAt: number; clips: Clip[]; width: number; height: number; fps: number; schemaVersion?: number };
