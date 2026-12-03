import { createThemedStyles, useAppearance } from './design/appearance';
import { memo, useEffect, useRef, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { NoteSummary } from "../lib/collection";
import { cardText } from "../lib/collection-repository";
import { loadSavedSource } from "../lib/captures";
import { notePresentation } from "../lib/note-title";
import { Icon } from "./design/icons";
import { useDesign } from "./design/primitives";
import { SketchOutline, PencilLine } from "./design/sketch";
import { noteCardPreview } from "../lib/note-card-layout";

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
  const design = useDesign();
  const s = useStyles();
  const { colors, pencil } = useAppearance();

    const held = useRef(false);
    const [preview,setPreview]=useState<{id:string;uri?:string;failed?:boolean}|null>(null);
    const image=preview?.id===note.photo_capture_id?preview.uri:null;
    const failed=preview?.id===note.photo_capture_id&&preview.failed;
    useEffect(() => {
      let current = true;
      setPreview(null);
      if (note.photo_capture_id) {
        void loadSavedSource(note.photo_capture_id).then((source) => {
          if (current) setPreview({id:note.photo_capture_id!,uri:source.uri});
        }).catch(() => {
          if (current) {
            setPreview({id:note.photo_capture_id!,failed:true});
          }
        });
      }
      return () => {
        current = false;
      };
    }, [note.id, note.photo_capture_id, note.updated_at]);
    const presentation = notePresentation(note);
    const { prose, checks } = cardText(note.content);
    const title = presentation.title;
    const budget=noteCardPreview({title:!!title,photo:note.has_photo&&!wide,audio:note.has_audio,checks:searching?0:checks.length,wide});
    const accessibleName = title || (searching ? note.preview : note.content).trim().slice(0, 100) || (note.has_photo ? 'Note with a photo' : note.has_audio ? 'Note with a recording' : 'Note');
    return (
      <View style={[s.card,wide&&s.listCard,selected&&{backgroundColor:pencil?colors.white:colors.soft}]}>{wide?<View style={{position:"absolute",bottom:0,left:0,right:0}}><PencilLine/></View>:<SketchOutline radius={25} color={pencil&&selected?"#7D858A":colors.ink}/>}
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
          {note.has_photo && !failed && !wide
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
                      onError={() => setPreview({id:note.photo_capture_id!,failed:true})}
                    />
                  )
                  : <Icon name="image" size={28} color={colors.muted} />}
              </View>
            )
            : null}
          <View style={[s.content,wide&&{paddingHorizontal:8,paddingVertical:12,gap:4}]}>
            {title ? <Text style={[s.title,wide&&{fontSize:pencil?17:20,lineHeight:pencil?23:26}]} numberOfLines={budget.titleLines || 1}>{title}</Text> : null}
            {searching
              ? (
                <Text style={s.body} numberOfLines={budget.bodyLines}>
                  {note.matched_context ? "Context: " : ""}
                  {note.preview}
                </Text>
              )
              : prose
              ? (
                <Text style={s.body} numberOfLines={budget.bodyLines}>
                  {prose}
                </Text>
              )
              : null}
            {!searching
              ? checks.slice(0,budget.checkLines).map((item, index) => (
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
                <View style={s.audio} accessible accessibilityLabel="Recording attached">
                  <Icon name="mic" size={14} color={colors.green} />
                </View>
              )
              : null}
          </View>
        </Pressable>
        {selecting && !pencil ? <View pointerEvents="none" style={[s.menu, { backgroundColor: selected ? colors.green : colors.white, borderWidth: 1, borderColor: colors.green, borderRadius: 16, width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }]}>
          {selected ? <Icon name="check" size={17} color={colors.white} /> : null}
        </View> : null}
      </View>
    );
  },
);
const useStyles = createThemedStyles(({ colors, fonts, pencil }) => StyleSheet.create({
  card: {
    borderWidth: 0,
    borderRadius: pencil?38:25,
    backgroundColor: colors.white,
    overflow: "hidden",
    marginBottom: 6,
  },
  listCard:{backgroundColor:"transparent",borderRadius:0},
  photo: {
    margin: 12,
    marginBottom:0,
    borderRadius:14,
    overflow:"hidden",
    height: 76,
    backgroundColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  content: { padding: 16, gap: 5 },
  title: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 17,
    lineHeight: 24,
  },
  body: {
    fontFamily: fonts.sans,
    color: pencil?colors.ink:colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  date: {
    fontFamily: fonts.sans,
    fontSize: 14,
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
  badgeText: { fontFamily: fonts.sans, fontSize: 14, color: colors.green },
  audio: {
    padding: 0,
    gap: 6,
    flexDirection: "row",
    alignItems: "center",
  },
  check: { flexDirection: "row", gap: 7, alignItems: "center" },
  circle: {
    width: 13,
    height: 13,
    borderRadius: 7,
    borderColor: pencil?colors.faint:"#a9afa5",
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  checked: { backgroundColor: colors.ink, borderColor: colors.ink },
  checkText: {
    fontFamily: fonts.sans,
    flex: 1,
    fontSize: 16,
    lineHeight: 23,
    color: colors.muted,
  },
}));
