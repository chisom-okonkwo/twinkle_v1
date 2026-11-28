import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  Image,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../providers/auth-provider";
import { Icon } from "./design/icons";
import { colors, design, IconButton, Sheet } from "./design/primitives";
import { fonts } from "./design/tokens";

export function accountName(metadata: Record<string, unknown> = {}) {
  const value = metadata.full_name ?? metadata.name;
  return typeof value === "string"
    ? value.trim().split(/\s+/)[0].slice(0, 30)
    : "";
}
export function Bloom(
  { size = 31, color = colors.green }: { size?: number; color?: string },
) {
  return (
    <Image
      source={require("../../assets/still/bloom.png")}
      style={{ width: size, height: size, tintColor: color }}
      accessible={false}
    />
  );
}
export function ProfileAvatar({ onPress }: { onPress?: () => void }) {
  const { session } = useAuth();
  const initial =
    accountName(session?.user.user_metadata).charAt(0).toUpperCase() || "T";
  const content = (
    <>
      <Text style={s.avatarText}>{initial}</Text>
      <View style={s.online} />
    </>
  );
  return onPress
    ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open profile and settings"
        onPress={onPress}
        style={s.avatar}
      >
        {content}
      </Pressable>
    )
    : <View style={s.avatar}>{content}</View>;
}
export function AppHeader() {
  return (
    <View style={s.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Twinkle home"
        onPress={() => router.navigate("/")}
        style={design.row}
      >
        <Bloom size={28} />
        <Text style={s.brand}>
          twinkle<Text style={{ color: "#7d896c" }}>.</Text>
        </Text>
      </Pressable>
      <ProfileAvatar onPress={() => router.push("/settings")} />
    </View>
  );
}
export function KeepThoughtSheet(
  { open, onClose }: { open: boolean; onClose: () => void },
) {
  const pending = useRef<(() => void) | null>(null);
  function choose(capture?: "camera" | "audio") {
    const navigate = () =>
      router.push({ pathname: "/note", params: capture ? { capture } : {} });
    if (Platform.OS === "ios") pending.current = navigate;
    onClose();
    Keyboard.dismiss();
    if (Platform.OS !== "ios") navigate();
  }
  return (
    <Sheet
      visible={open}
      onClose={onClose}
      title="Make a little room"
      onDismiss={() => {
        const action = pending.current;
        pending.current = null;
        action?.();
      }}
    >
      <Text style={s.captureIntro}>
        A thought, a moment, a little something worth keeping.
      </Text>
      {([{
        label: "Write a thought",
        detail: "Start with a few words.",
        icon: "text",
        color: "#f2eddf",
      }, {
        label: "Capture a moment",
        detail: "Take a photo or choose one to keep.",
        icon: "image",
        color: "#e7ecdf",
        capture: "camera",
      }, {
        label: "Say it out loud",
        detail: "Give a thought your own voice.",
        icon: "mic",
        color: "#f0e5e9",
        capture: "audio",
      }] as const).map((item) => (
        <Pressable
          key={item.label}
          accessibilityRole="button"
          onPress={() => choose("capture" in item ? item.capture : undefined)}
          style={({ pressed }) => [s.option, pressed && design.pressed]}
        >
          <View style={[s.captureIcon, { backgroundColor: item.color }]}>
            <Icon name={item.icon} size={23} color={colors.green} />
          </View>
          <View style={{ flex: 1, gap: 5 }}>
            <Text style={s.optionLabel}>{item.label}</Text>
            <Text style={s.optionDetail}>{item.detail}</Text>
          </View>
          <Icon name="arrow" size={18} color={colors.muted} />
        </Pressable>
      ))}
    </Sheet>
  );
}
export type MainTab = "Home" | "Notes" | "Bursts";
export function AppBottomNav(
  { active, onSearch, hideDock = false }: {
    active: MainTab;
    onSearch?: () => void;
    hideDock?: boolean;
  },
) {
  const [open, setOpen] = useState(false);
  const [keyboardShown, setKeyboardShown] = useState(false);
  const insets = useSafeAreaInsets();
  useFocusEffect(useCallback(() => {
    setKeyboardShown(Keyboard.isVisible());
    const show = Keyboard.addListener(
      "keyboardDidShow",
      () => setKeyboardShown(true),
    );
    const hide = Keyboard.addListener(
      "keyboardDidHide",
      () => setKeyboardShown(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []));
  if (keyboardShown) return null;
  return (
    <>
      {!hideDock
        ? (
          <View
            pointerEvents="box-none"
            style={[s.dock, { bottom: Math.max(insets.bottom, 10) + 86 }]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Find a thought in your notes"
              style={({ pressed }) => [s.searchPill, pressed && design.pressed]}
              onPress={() =>
                onSearch ? onSearch() : router.navigate({
                  pathname: "/notes",
                  params: { focus: String(Date.now()) },
                })}
            >
              <Icon name="search" size={20} color={colors.muted} />
              <Text style={s.searchPrompt}>Find a thought…</Text>
              <Icon name="arrow" size={16} color={colors.muted} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Capture a thought"
              accessibilityState={{ expanded: open }}
              onPress={() => {
                Keyboard.dismiss();
                setOpen(true);
              }}
              style={({ pressed }) => [s.add, pressed && design.pressed]}
            >
              <Icon name="plus" size={27} color="#fffef6" />
            </Pressable>
          </View>
        )
        : null}
      <View
        accessibilityRole="tablist"
        style={[s.nav, { paddingBottom: Math.max(insets.bottom, 10) }]}
      >
        {([{ label: "Home", icon: "home", path: "/" }, {
          label: "Notes",
          icon: "notes",
          path: "/notes",
        }, { label: "Bursts", icon: "shuffle", path: "/vibe" }] as const)
          .map((tab) => (
            <Pressable
              key={tab.label}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: active === tab.label }}
              onPress={() => router.navigate(tab.path)}
              style={(
                { pressed },
              ) => [
                s.tab,
                active === tab.label && s.active,
                pressed && design.pressed,
              ]}
            >
              <Icon
                name={tab.icon}
                size={20}
                color={active === tab.label ? "#647451" : "#969985"}
              />
              <Text
                style={[
                  s.tabLabel,
                  active === tab.label && { color: "#647451" },
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          ))}
      </View>
      <KeepThoughtSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
export function BackHeader({ title }: { title: string }) {
  return (
    <View style={s.header}>
      <IconButton
        name="back"
        label="Go back"
        onPress={() => router.canGoBack() ? router.back() : router.replace("/")}
        style={{ backgroundColor: colors.white }}
      />
      <Text accessibilityRole="header" style={[design.title, { fontSize: 22 }]}>
        {title}
      </Text>
      <View style={{ width: 44 }} />
    </View>
  );
}
const s = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 22,
    height: 76,
    backgroundColor: colors.canvas,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  brand: {
    fontFamily: fonts.serifSemibold,
    fontSize: 29,
    letterSpacing: -1.5,
    color: "#3e4939",
    marginLeft: 8,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 21,
    backgroundColor: "#eceade",
    borderWidth: 3,
    borderColor: "#fffefa",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 0 0 1px #e7e6df",
  },
  avatarText: { fontFamily: fonts.serif, fontSize: 16, color: "#657052" },
  online: {
    position: "absolute",
    right: -2,
    bottom: -1,
    width: 8,
    height: 8,
    borderRadius: 5,
    backgroundColor: "#8c9b76",
    borderWidth: 2,
    borderColor: colors.canvas,
  },
  nav: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: "#faf9f6",
    flexDirection: "row",
    justifyContent: "space-around",
    paddingTop: 10,
    paddingHorizontal: 10,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 85,
    minHeight: 51,
    borderRadius: 7,
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  active: { backgroundColor: "#edf0e4" },
  tabLabel: { fontFamily: fonts.sans, fontSize: 10, color: "#969985" },
  dock: {
    position: "absolute",
    left: 22,
    right: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  searchPill: {
    flex: 1,
    maxWidth: 340,
    minWidth: 0,
    minHeight: 55,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#fffefb",
    borderWidth: 1,
    borderColor: "#e7e4da",
    borderRadius: 32,
    paddingHorizontal: 18,
    boxShadow: "0 5px 28px #504b3210",
  },
  searchPrompt: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 13,
    color: "#818473",
  },
  add: {
    width: 55,
    height: 55,
    borderRadius: 28,
    backgroundColor: colors.green,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 4px 16px #46523624",
  },
  captureIntro: {
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.muted,
    lineHeight: 22,
    marginBottom: 18,
  },
  option: {
    flexDirection: "row",
    gap: 16,
    alignItems: "center",
    minHeight: 82,
    borderBottomWidth: 1,
    borderColor: colors.line,
    paddingVertical: 15,
  },
  captureIcon: {
    width: 48,
    height: 48,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  optionLabel: { fontFamily: fonts.serif, fontSize: 18, color: colors.ink },
  optionDetail: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted },
});
