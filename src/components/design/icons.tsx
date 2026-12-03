import { useAppearance } from './appearance';
import { Image } from 'react-native';

const icons = {
  home: require('../../../assets/sketch/icons/Home_tab.png'),
  notes: require('../../../assets/sketch/icons/notes_tab.png'),
  shuffle: require('../../../assets/sketch/icons/burst-symbol.png'),
  sparkles: require('../../../assets/sketch/icons/burst-symbol.png'),
  search: require('../../../assets/sketch/icons/magnifying-glass-search-icon.png'),
  mic: require('../../../assets/sketch/icons/microphone.png'),
  image: require('../../../assets/sketch/icons/image-icon.png'),
  camera: require('../../../assets/sketch/icons/image-icon.png'),
  text: require('../../../assets/sketch/icons/text_icon.png'),
  pin: require('../../../assets/sketch/icons/pin.png'),
  trash: require('../../../assets/sketch/icons/trash-can.png'),
  profile: require('../../../assets/sketch/icons/user-profile.png'),
  twin: require('../../../assets/sketch/icons/twin_ai.png'),
  menu: require('../../../assets/sketch/icons/menu.png'),
  stop: require('../../../assets/sketch/icons/stop.png'),
  bookmark: require('../../../assets/sketch/icons/bookmark.png'),
  calendar: require('../../../assets/sketch/icons/calendar.png'),
  plus: require('../../../assets/sketch/icons/plus.png'),
  close: require('../../../assets/sketch/icons/close.png'),
  grid: require('../../../assets/sketch/icons/grid.png'),
  list: require('../../../assets/sketch/icons/list.png'),
  back: require('../../../assets/sketch/icons/back.png'),
  check: require('../../../assets/sketch/icons/check.png'),
  more: require('../../../assets/sketch/icons/more.png'),
  play: require('../../../assets/sketch/icons/play.png'),
  pause: require('../../../assets/sketch/icons/pause.png'),
  tag: require('../../../assets/sketch/icons/tag.png'),
  copy: require('../../../assets/sketch/icons/copy.png'),
  chevron: require('../../../assets/sketch/icons/chevron.png'),
  checklist: require('../../../assets/sketch/icons/checklist.png'),
  arrow: require('../../../assets/sketch/icons/arrow.png'),
  refresh: require('../../../assets/sketch/icons/refresh.png'),
  bold: require('../../../assets/sketch/icons/text_icon.png'),
  italic: require('../../../assets/sketch/icons/text_icon.png'),
  heading: require('../../../assets/sketch/icons/text_icon.png'),
  quote: require('../../../assets/sketch/icons/text_icon.png'),
};
export type IconName = keyof typeof icons;
export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const {colors}=useAppearance();
  return <Image source={icons[name]} style={{ width: size, height: size, tintColor: color ?? colors.ink }} resizeMode="contain" accessible={false} />;
}

export const tabArtwork = {
 Home: [require('../../../assets/sketch/icons/Home_tab.png'),require('../../../assets/sketch/icons/Home_tab-active.png')],
 Notes: [require('../../../assets/sketch/icons/notes_tab.png'),require('../../../assets/sketch/icons/notes_tab-active.png')],
 Bursts: [require('../../../assets/sketch/icons/burst-symbol.png'),require('../../../assets/sketch/icons/burst-symbol-active.png')],
};
export const captureArtwork = {
 scan: require('../../../assets/sketch/icons/scan_button.png'),
 speak: require('../../../assets/sketch/icons/speak_button.png'),
 write: require('../../../assets/sketch/icons/write_button.png'),
};

// Original supplied artwork retains its white paper for the optional appearance.
export const pencilCaptureArtwork = {
 scan:require('../../../assets/pencil/scan_button.png'),
 speak:require('../../../assets/pencil/speak_button.png'),
 write:require('../../../assets/pencil/write_button.png'),
};
