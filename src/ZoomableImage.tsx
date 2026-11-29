import { ComponentRef, useMemo, useRef } from 'react';
import { Animated, GestureResponderEvent, LayoutChangeEvent, PanResponder, View } from 'react-native';

const MAX = 6;
type T = { x: number; y: number; s: number };
const dist = (e: GestureResponderEvent) => {
  const [a, b] = e.nativeEvent.touches;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
};
const mid = (e: GestureResponderEvent) => {
  const [a, b] = e.nativeEvent.touches;
  return { x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 };
};

/** Pinch to zoom, drag to pan when zoomed, double-tap to toggle 2.5x. No native deps. */
export default function ZoomableImage({ uri }: { uri: string }) {
  const scale = useRef(new Animated.Value(1)).current;
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const cur = useRef<T>({ x: 0, y: 0, s: 1 });
  const start = useRef<T & { d: number; mx: number; my: number; px: number; py: number }>(null!);
  const box = useRef({ w: 1, h: 1, top: 0 });
  const lastTap = useRef(0);

  const set = (t: T, animate = false) => {
    // keep the photo covering the view: no panning past its edges
    const s = Math.min(MAX, Math.max(1, t.s));
    const mx = (box.current.w * (s - 1)) / 2;
    const my = (box.current.h * (s - 1)) / 2;
    const next = { s, x: Math.min(mx, Math.max(-mx, t.x)), y: Math.min(my, Math.max(-my, t.y)) };
    cur.current = next;
    if (animate) {
      Animated.parallel([
        Animated.spring(scale, { toValue: next.s, useNativeDriver: true, bounciness: 0 }),
        Animated.spring(tx, { toValue: next.x, useNativeDriver: true, bounciness: 0 }),
        Animated.spring(ty, { toValue: next.y, useNativeDriver: true, bounciness: 0 }),
      ]).start();
    } else {
      scale.setValue(next.s);
      tx.setValue(next.x);
      ty.setValue(next.y);
    }
  };

  const begin = (e: GestureResponderEvent) => {
    const two = e.nativeEvent.touches.length >= 2;
    const m = two ? mid(e) : { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
    start.current = { ...cur.current, d: two ? dist(e) : 0, mx: m.x, my: m.y, px: m.x, py: m.y };
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => cur.current.s === 1,
        onPanResponderGrant: (e) => {
          begin(e);
          const now = Date.now();
          if (now - lastTap.current < 280) {
            lastTap.current = 0;
            if (cur.current.s > 1) set({ x: 0, y: 0, s: 1 }, true);
            else {
              // zoom toward the tapped point
              const s = 2.5;
              const cx = e.nativeEvent.pageX - box.current.w / 2;
              const cy = e.nativeEvent.pageY - box.current.top - box.current.h / 2;
              set({ s, x: -cx * (s - 1), y: -cy * (s - 1) }, true);
            }
          } else lastTap.current = now;
        },
        onPanResponderMove: (e) => {
          const st = start.current;
          const two = e.nativeEvent.touches.length >= 2;
          // finger count changed mid-gesture: re-anchor so nothing jumps
          if (two !== st.d > 0) return begin(e);
          if (two) {
            const m = mid(e);
            const k = Math.min(MAX, Math.max(1, (st.s * dist(e)) / st.d)) / st.s;
            // keep the point under the fingers fixed while scaling
            const ox = st.mx - box.current.w / 2;
            const oy = st.my - box.current.top - box.current.h / 2;
            set({ s: st.s * k, x: ox - (ox - st.x) * k + (m.x - st.mx), y: oy - (oy - st.y) * k + (m.y - st.my) });
          } else if (st.s > 1) {
            set({ s: st.s, x: st.x + e.nativeEvent.pageX - st.px, y: st.y + e.nativeEvent.pageY - st.py });
          }
        },
        onPanResponderRelease: () => {
          if (cur.current.s < 1.05) set({ x: 0, y: 0, s: 1 }, true);
        },
      }),
    []
  );

  const view = useRef<ComponentRef<typeof View>>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    box.current = { ...box.current, w: width, h: height };
    view.current?.measureInWindow((_x, y) => (box.current.top = y));
  };

  return (
    <View ref={view} style={{ flex: 1, overflow: 'hidden' }} onLayout={onLayout} {...responder.panHandlers}>
      <Animated.Image
        source={{ uri }}
        resizeMode="contain"
        resizeMethod="scale"
        style={{ flex: 1, width: '100%', transform: [{ translateX: tx }, { translateY: ty }, { scale }] }}
      />
    </View>
  );
}
