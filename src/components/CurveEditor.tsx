import React, { useMemo, useRef } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { ThemeColors } from '../lib/theme';

export type BezierPoints = [number, number, number, number];

type Props = {
  points: BezierPoints;
  colors: ThemeColors;
  onChange: (points: BezierPoints) => void;
};

const WIDTH = 250;
const HEIGHT = 82;

export function CurveEditor({ points, colors, onChange }: Props) {
  const callback = useRef(onChange);
  const start = useRef({ x: 0, y: 0 });
  callback.current = onChange;

  const responders = useMemo(() => [0, 1].map(handle => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      start.current = { x: points[handle * 2], y: points[handle * 2 + 1] };
    },
    onPanResponderMove: (_, gesture) => {
      const x = Math.max(0, Math.min(1, start.current.x + gesture.dx / WIDTH));
      const y = Math.max(0, Math.min(1, start.current.y - gesture.dy / HEIGHT));
      const next: BezierPoints = [...points];
      next[handle * 2] = x;
      next[handle * 2 + 1] = y;
      if (next[0] > next[2]) {
        if (handle === 0) next[0] = next[2];
        else next[2] = next[0];
      }
      callback.current(next);
    },
  })), [points]);

  const samples = Array.from({ length: 25 }, (_, index) => {
    const t = index / 24;
    const u = 1 - t;
    const x = 3 * u * u * t * points[0] + 3 * u * t * t * points[2] + t ** 3;
    const y = 3 * u * u * t * points[1] + 3 * u * t * t * points[3] + t ** 3;
    return { x: x * WIDTH, y: (1 - y) * HEIGHT };
  });

  return (
    <View style={[styles.graph, { borderColor: colors.border, backgroundColor: colors.background }]}>
      <View style={[styles.guide, { left: WIDTH / 2, backgroundColor: colors.border }]} />
      <View style={[styles.guideHorizontal, { top: HEIGHT / 2, backgroundColor: colors.border }]} />
      {samples.slice(1).map((point, index) => {
        const previous = samples[index];
        const dx = point.x - previous.x;
        const dy = point.y - previous.y;
        const length = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx);
        return (
          <View
            key={index}
            style={[styles.segment, {
              left: previous.x,
              top: previous.y,
              width: length,
              backgroundColor: colors.accent,
              transform: [{ rotate: `${angle}rad` }],
            }]}
          />
        );
      })}
      {[0, 1].map(handle => {
        const x = points[handle * 2] * WIDTH;
        const y = (1 - points[handle * 2 + 1]) * HEIGHT;
        return (
          <React.Fragment key={handle}>
            <View style={[styles.handleLine, {
              left: handle === 0 ? 0 : WIDTH,
              top: handle === 0 ? HEIGHT : 0,
              width: Math.sqrt(x * x + (HEIGHT - y) ** 2),
              backgroundColor: colors.accentStrong,
              transform: [{ rotate: `${Math.atan2(y - (handle === 0 ? HEIGHT : 0), x - (handle === 0 ? 0 : WIDTH))}rad` }],
            }]} />
            <View
              {...responders[handle].panHandlers}
              style={[styles.handle, { left: x - 11, top: y - 11, borderColor: colors.accent, backgroundColor: colors.panel }]}
            />
          </React.Fragment>
        );
      })}
      <View style={[styles.endpoint, { left: -3, top: HEIGHT - 3, backgroundColor: colors.text }]} />
      <View style={[styles.endpoint, { left: WIDTH - 3, top: -3, backgroundColor: colors.text }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  graph: { width: WIDTH, height: HEIGHT, borderWidth: 1, borderRadius: 6, overflow: 'visible', alignSelf: 'center' },
  guide: { position: 'absolute', top: 0, width: 1, height: HEIGHT },
  guideHorizontal: { position: 'absolute', left: 0, height: 1, width: WIDTH },
  segment: { position: 'absolute', height: 2, transformOrigin: 'left center' },
  handleLine: { position: 'absolute', height: 1, transformOrigin: 'left center' },
  handle: { position: 'absolute', width: 22, height: 22, borderRadius: 12, borderWidth: 2, zIndex: 2 },
  endpoint: { position: 'absolute', width: 7, height: 7, borderRadius: 4, zIndex: 1 },
});
