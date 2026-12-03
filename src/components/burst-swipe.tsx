import { createThemedStyles, useAppearance } from './design/appearance';
import {
  type PropsWithChildren,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { burstSwipe, isHorizontalDrag, positiveBurstWidth } from "../lib/burst-gesture";

export function BurstSwipe({
  children,
  identity,
  width,
  onOpen,
  onSwipe,
  disabled = false,
  tile = false,
  label,
  underlay,
  rear,
}: {
  underlay?: import("react").ReactNode;
  rear?: import("react").ReactNode;
  identity: string;
  width: number;
  onOpen: () => void;
  onSwipe: (direction: "pass" | "save") => void;
  disabled?: boolean;
  tile?: boolean;
  label: string;
} & PropsWithChildren) {
  const s = useStyles();

  const {pencil}=useAppearance();
  const fan=pencil&&!tile;
  const safeWidth=positiveBurstWidth(width);
  const [pan] = useState(() => new Animated.Value(0));
  const busy = useRef(false), moved = useRef(false), mounted = useRef(true);
  const current = useRef({ onOpen, onSwipe, disabled, width:safeWidth, tile, identity });
  useLayoutEffect(() => {
    current.current = { onOpen, onSwipe, disabled, width:safeWidth, tile, identity };
  }, [onOpen, onSwipe, disabled, safeWidth, tile, identity]);
  const [reduced, setReduced] = useState(true);
  const reduceRef = useRef(reduced);
  useLayoutEffect(() => {
    reduceRef.current = reduced;
  }, [reduced]);
  useEffect(() => {
    mounted.current = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (mounted.current) setReduced(v);
    }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduced,
    );
    return () => {
      mounted.current = false;
      sub.remove();
      pan.stopAnimation();
    };
  }, [pan]);
  useLayoutEffect(() => {
    busy.current = false;
    moved.current = false;
    pan.stopAnimation();
    pan.setValue(0);
  }, [identity, pan]);
  const reset = useCallback(() => {
    if (!mounted.current) return;
    busy.current = false;
    if (reduceRef.current) pan.setValue(0);
    else {Animated.spring(pan, {
        toValue: 0,
        useNativeDriver: true,
        overshootClamping: true,
        speed: 24,
        bounciness: 0,
      }).start();}
  }, [pan]);
  const complete = useCallback((value: "pass" | "save") => {
    if (busy.current || current.current.disabled) return;
    busy.current = true;
    const id = current.current.identity;
    const done = () => {
      if (!mounted.current || id !== current.current.identity) return;
      current.current.onSwipe(value);
    };
    if (reduceRef.current) {
      pan.setValue((value === "pass" ? -1 : 1) * (current.current.width + 80));
      done();
    } else {Animated.timing(pan, {
        toValue: (value === "pass" ? -1 : 1) * (current.current.width + 80),
        duration: 210,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) done();
        else reset();
      });}
  }, [pan, reset]);
  const responder = useMemo(() =>
    // RN stores these callbacks; none reads refs while creating the responder.
    // eslint-disable-next-line react-hooks/refs
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        !current.current.disabled && !busy.current &&
        isHorizontalDrag(g.dx, g.dy, g.numberActiveTouches),
      onPanResponderGrant: () => {
        moved.current = true;
        pan.stopAnimation();
      },
      onPanResponderMove: (_, g) => {
        if (current.current.disabled) return;
        pan.setValue(g.dx);
      },
      onPanResponderRelease: (_, g) => {
        const value = burstSwipe(g.dx, g.dy, g.vx, current.current.width);
        if (value) complete(current.current.tile ? "pass" : value);
        else reset();
      },
      onPanResponderTerminate: reset,
      onPanResponderTerminationRequest: () => true,
    }), [pan, complete, reset]); // callbacks read current props, not a stale card closure
  return (
    <View {...responder.panHandlers}>
      {rear?<View pointerEvents="none" accessible={false} aria-hidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill,{transform:fan?[{translateX:-9},{translateY:-5},{rotate:'-6deg'}]:[{translateY:28},{scale:.94}]}]}>{rear}</View>:null}
      {underlay?<Animated.View pointerEvents="none" accessible={false} aria-hidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill,{transform:[
        {translateY:pan.interpolate({inputRange:[-safeWidth,0,safeWidth],outputRange:reduced?(fan?[-5,-5,-5]:[0,0,0]):[0,fan?-5:14,0],extrapolate:'clamp'})},
        {scale:pan.interpolate({inputRange:[-safeWidth,0,safeWidth],outputRange:reduced||fan?[1,1,1]:[1,.97,1],extrapolate:'clamp'})}
        ,{rotate:pan.interpolate({inputRange:[-safeWidth,0,safeWidth],outputRange:fan?(reduced?['6deg','6deg','6deg']:['0deg','6deg','0deg']):['0deg','0deg','0deg'],extrapolate:'clamp'})},
        {translateX:pan.interpolate({inputRange:[-safeWidth,0,safeWidth],outputRange:fan?[0,9,0]:[0,0,0],extrapolate:'clamp'})}
      ]}]}>{underlay}</Animated.View>:null}
      {!tile
        ? (
          <View pointerEvents="none" accessible={false} aria-hidden importantForAccessibility="no-hide-descendants" style={s.feedback}>
            <Animated.Text
              style={[s.label, {
                opacity: pan.interpolate({
                  inputRange: [-48, -24, 0],
                  outputRange: [1, 0, 0],
                  extrapolate: "clamp",
                }),
              }]}
            >
              Pass for now
            </Animated.Text>
            <Animated.Text
              style={[s.label, StyleSheet.absoluteFill, {
                opacity: pan.interpolate({
                  inputRange: [0, 24, 48],
                  outputRange: [0, 0, 1],
                  extrapolate: "clamp",
                }),
              }]}
            >
              Set aside to revisit
            </Animated.Text>
          </View>
        )
        : null}
      <Animated.View
        style={{
          transform: [{ translateX: pan }, {
            rotate: pan.interpolate({
              inputRange: [-safeWidth, 0, safeWidth],
              outputRange: reduced
                ? ["0deg", "0deg", "0deg"]
                : ["-6deg", "0deg", "6deg"],
              extrapolate: "clamp",
            }),
          }],
        }}
      >
        <Pressable
          accessible
          accessibilityRole="button"
          accessibilityLabel={label || (tile
            ? "Saved thought. Open original note."
            : "A saved thought. Open original note.")}
          accessibilityHint={tile
            ? "Swipe to remove from the reading tray. Your original note stays in Notes."
            : "Swipe left to pass for now, or right to set aside in your reading tray."}
          accessibilityState={{ disabled }}
          disabled={disabled}
          accessibilityActions={tile
            ? [{ name: "activate", label: "Open original note" }, {
              name: "remove",
              label: "Remove from tray",
            }]
            : [{ name: "activate", label: "Open original note" }, {
              name: "pass",
              label: "Pass for now",
            }, { name: "revisit", label: "Set aside to revisit" }]}
          onAccessibilityAction={(e) => {
            if (busy.current || current.current.disabled) return;
            const name = e.nativeEvent.actionName;
            if (name === "activate") current.current.onOpen();
            else if (["pass", "revisit", "remove"].includes(name)) {
              complete(
                name === "revisit" ? "save" : "pass",
              );
            }
          }}
          onPress={() => {
            if (
              !busy.current && !current.current.disabled && !moved.current
            ) current.current.onOpen();
            moved.current = false;
          }}
          onPressIn={() => {
            moved.current = false;
          }}
        >
          {children}
        </Pressable>
      </Animated.View>
    </View>
  );
}
const useStyles = createThemedStyles(({ colors, fonts }) => StyleSheet.create({
  feedback: { position: "absolute", top: -24, alignSelf: "center" },
  label: { fontFamily: fonts.medium, fontSize: 12, color: colors.green },
}));
