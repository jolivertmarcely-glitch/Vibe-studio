import { EffectConfig, EffectParameterValue } from '../types/project';

export type EffectPreset = { type: string; label: string; category: 'light' | 'motion' | 'distortion' | 'particle' | 'finish'; defaults: Record<string, EffectParameterValue> };

/** Editable parameter defaults. These are project settings, not a claim of pixel rendering. */
export const EFFECT_PRESETS: EffectPreset[] = [
  { type: 'glow', label: 'Glow', category: 'light', defaults: { intensity: 0.65, radius: 24, threshold: 0.7 } },
  { type: 'flash', label: 'Flash', category: 'light', defaults: { intensity: 0.8, duration: 0.12 } },
  { type: 'camera-shake', label: 'Camera Shake', category: 'motion', defaults: { amplitude: 12, frequency: 8, decay: 0.8 } },
  { type: 'motion-blur', label: 'Motion Blur', category: 'motion', defaults: { shutterAngle: 180, samples: 8 } },
  { type: 'glitch', label: 'Glitch', category: 'distortion', defaults: { amount: 0.25, frequency: 4, rgbSplit: 5 } },
  { type: 'chromatic-aberration', label: 'Chromatic Aberration', category: 'distortion', defaults: { amount: 3 } },
  { type: 'vignette', label: 'Vignette', category: 'finish', defaults: { amount: 0.35, midpoint: 0.5, feather: 0.6 } },
  { type: 'film-grain', label: 'Film Grain', category: 'finish', defaults: { amount: 0.12, size: 1 } },
  { type: 'particles', label: 'Particles', category: 'particle', defaults: { preset: 'sparkles', count: 120, speed: 1, size: 1, gravity: 0 } },
];

export function createEffectConfig(type: string, overrides: Record<string, EffectParameterValue> = {}): EffectConfig {
  const preset = EFFECT_PRESETS.find(item => item.type === type);
  if (!preset) throw new Error(`Préréglage d’effet inconnu : ${type}`);
  return { id: `${type}-${Date.now().toString(36)}`, type, enabled: true, parameters: { ...preset.defaults, ...overrides } };
}

export function updateEffectParameter(effect: EffectConfig, key: string, value: EffectParameterValue): EffectConfig {
  return { ...effect, parameters: { ...effect.parameters, [key]: value } };
}

/** CPU reference implementation for basic RGBA grading, useful for previews/tests. */
export function gradeRgba(data: Uint8ClampedArray, adjustments: {
  brightness?: number; contrast?: number; saturation?: number; temperature?: number; tint?: number;
}): Uint8ClampedArray {
  if (data.length % 4 !== 0) throw new Error('Buffer RGBA invalide.');
  const out = new Uint8ClampedArray(data.length);
  const brightness = (adjustments.brightness ?? 0) / 100;
  const contrast = 1 + (adjustments.contrast ?? 0) / 100;
  const saturation = 1 + (adjustments.saturation ?? 0) / 100;
  const temperature = (adjustments.temperature ?? 0) / 100;
  const tint = (adjustments.tint ?? 0) / 100;
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    r += temperature * 0.12 + tint * 0.04;
    b -= temperature * 0.12 - tint * 0.04;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = luma + (r - luma) * saturation;
    g = luma + (g - luma) * saturation;
    b = luma + (b - luma) * saturation;
    r = (r - 0.5) * contrast + 0.5 + brightness;
    g = (g - 0.5) * contrast + 0.5 + brightness;
    b = (b - 0.5) * contrast + 0.5 + brightness;
    out[i] = Math.round(Math.min(1, Math.max(0, r)) * 255);
    out[i + 1] = Math.round(Math.min(1, Math.max(0, g)) * 255);
    out[i + 2] = Math.round(Math.min(1, Math.max(0, b)) * 255);
    out[i + 3] = data[i + 3];
  }
  return out;
}
