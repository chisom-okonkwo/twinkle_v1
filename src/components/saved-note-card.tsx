import { memo, useEffect, useRef, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { NoteSummary } from "../lib/collection";
import { cardText } from "../lib/collection-repository";
import { loadSavedSource } from "../lib/captures";
import { notePresentation } from "../lib/note-title";
import { Icon } from "./design/icons";
import { colors, design } from "./design/primitives";
import { fonts } from "./design/tokens";
export const SavedNoteCard = memo(
  function SavedNoteCard(
    { note, onOpen, onSelect, selecting = false, selected = false, wide = false, searching = false }: {
      note: NoteSummary;
      onOpen: (id: string) => void;
      onSelect: (note: NoteSummary) => void;
      selecting?: boolean;
      selected?: boolean;
      wide?: boolean;
      searching?: boolean;
    },
  ) {
    const held = useRef(false);
    const [image, setImage] = useState<string | null>(null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      let current = true;
      setImage(null);
      setFailed(false);
      if (note.photo_capture_id) {
        void loadSavedSource(note.photo_capture_id).then((source) => {
          if (current) setImage(source.uri);
        }).catch(() => {
          if (current) {
            setFailed(true);
          }
        });
      }
      return () => {
        current = false;
      };
    }, [note.photo_capture_id, note.updated_at]);
    const presentation = notePresentation(note);
    const { prose, checks } = cardText(note.content);
    const title = presentation.title;
    const accessibleName = title || (searching ? note.preview : note.content).trim().slice(0, 100) || (note.has_photo ? 'Note with a photo' : note.has_audio ? 'Note with a recording' : 'Note');
    return (
      <View style={[s.card, selected && { borderColor: colors.green }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${selecting ? 'Select note' : 'Open note'}: ${accessibleName.slice(0, 100)}`}
          accessibilityHint="Hold to select this note and more notes."
          accessibilityState={{ selected }}
          accessibilityActions={[{ name: 'select', label: selected ? 'Deselect note' : 'Select note' }]}
          onAccessibilityAction={() => onSelect(note)}
          onPressIn={() => { held.current = false; }}
          onLongPress={() => { held.current = true; onSelect(note); }}
          onPress={() => { if (!held.current) { if (selecting) onSelect(note); else onOpen(note.id); } }}
          style={({ pressed }) => pressed && design.pressed}
        >
          {note.photo_capture_id && !failed
            ? (
              <View style={s.photo}>
                {image
                  ? (
                    <Image
                      source={{ uri: image }}
                      style={StyleSheet.absoluteFill}
                      resizeMode="cover"
                      resizeMethod="resize"
                      accessibilityLabel="Private photo attached to this note"
                      onError={() => setFailed(true)}
                    />
                  )
                  : <Icon name="image" size={28} color={colors.muted} />}
              </View>
            )
            : null}
          <View style={s.content}>
            {title ? <Text style={s.title} numberOfLines={wide ? 2 : 3}>{title}</Text> : null}
            {searching
              ? (
                <Text style={s.body} numberOfLines={4}>
                  {note.matched_context ? "Context: " : ""}
                  {note.preview}
                </Text>
              )
              : prose
              ? (
                <Text style={s.body} numberOfLines={note.has_photo ? 3 : 4}>
                  {prose}
                </Text>
              )
              : null}
            {!searching
              ? checks.map((item, index) => (
                <View key={index} style={s.check}>
                  <View style={[s.circle, item.done && s.checked]}>
                    {item.done
                      ? <Icon name="check" size={10} color={colors.white} />
                      : null}
                  </View>
                  <Text
                    style={[
                      s.checkText,
                      item.done && { textDecorationLine: "line-through" },
                    ]}
                    numberOfLines={1}
                  >
                    {item.text}
                  </Text>
                </View>
              ))
              : null}
            {note.has_audio
              ? (
                <View style={s.audio}>
                  <Icon name="mic" size={14} color={colors.green} />
                  <Text style={s.badgeText}>Recording attached</Text>
                </View>
              )
              : null}
            {note.has_photo || note.imported
              ? (
                <View style={s.badge}>
                  <Text style={s.badgeText}>
                    {[
                      note.has_photo ? "Photo" : "",
                      note.imported ? "Imported" : "",
                    ].filter(Boolean).join(" · ")}
                  </Text>
                </View>
              )
              : null}
            <Text style={s.date}>
              {new Date(note.updated_at).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </Text>
          </View>
        </Pressable>
        {selecting ? <View pointerEvents="none" style={[s.menu, { backgroundColor: selected ? colors.green : colors.white, borderWidth: 1, borderColor: colors.green, borderRadius: 16, width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }]}>
          {selected ? <Icon name="check" size={17} color={colors.white} /> : null}
        </View> : null}
      </View>
    );
  },
);
const s = StyleSheet.create({
  card: {
    borderWidth: 1, borderColor: "transparent",
    borderRadius: 10,
    backgroundColor: colors.white,
    overflow: "hidden",
    marginBottom: 12,
  },
  photo: {
    height: 140,
    backgroundColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  content: { padding: 15, paddingTop: 29, gap: 9 },
  title: {
    color: colors.ink,
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: -0.35,
  },
  body: {
    fontFamily: fonts.sans,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 20,
  },
  date: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.muted,
    marginTop: 3,
  },
  menu: { position: "absolute", right: 2, top: 0, width: 44, height: 44 },
  photoMenu: { backgroundColor: "rgba(255,255,255,0.92)", top: 6, right: 6 },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: colors.soft,
  },
  badgeText: { fontFamily: fonts.sans, fontSize: 10, color: colors.green },
  audio: {
    padding: 9,
    gap: 6,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 9,
    backgroundColor: colors.soft,
  },
  check: { flexDirection: "row", gap: 7, alignItems: "center" },
  circle: {
    width: 13,
    height: 13,
    borderRadius: 7,
    borderColor: "#a9afa5",
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  checked: { backgroundColor: colors.ink, borderColor: colors.ink },
  checkText: {
    fontFamily: fonts.sans,
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
  },
});
