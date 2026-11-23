import { Image } from 'react-native';

const icons = {
  stop: require('../../../assets/still/icons/stop.png'),
  bookmark: require('../../../assets/still/icons/bookmark.png'),
  shuffle: require('../../../assets/still/icons/shuffle.png'),
  notes: require('../../../assets/still/icons/notes.png'),
  home: require('../../../assets/still/icons/home.png'),
  calendar: require('../../../assets/design/icons/calendar.png'),
  sparkles: require('../../../assets/design/icons/sparkles.png'),
  plus: require('../../../assets/still/icons/plus.png'),
  close: require('../../../assets/still/icons/close.png'),
  search: require('../../../assets/still/icons/search.png'),
  grid: require('../../../assets/design/icons/grid.png'),
  list: require('../../../assets/design/icons/list.png'),
  back: require('../../../assets/still/icons/back.png'),
  check: require('../../../assets/still/icons/check.png'),
  more: require('../../../assets/still/icons/more.png'),
  pin: require('../../../assets/still/icons/pin.png'),
  text: require('../../../assets/still/icons/text.png'),
  camera: require('../../../assets/design/icons/camera.png'),
  mic: require('../../../assets/still/icons/mic.png'),
  image: require('../../../assets/still/icons/image.png'),
  play: require('../../../assets/still/icons/play.png'),
  pause: require('../../../assets/still/icons/pause.png'),
  tag: require('../../../assets/design/icons/tag.png'),
  copy: require('../../../assets/design/icons/copy.png'),
  trash: require('../../../assets/still/icons/trash.png'),
  chevron: require('../../../assets/still/icons/chevron.png'),
  bold: require('../../../assets/design/icons/bold.png'),
  italic: require('../../../assets/design/icons/italic.png'),
  heading: require('../../../assets/design/icons/heading.png'),
  checklist: require('../../../assets/still/icons/checklist.png'),
  quote: require('../../../assets/design/icons/quote.png'),
  arrow: require('../../../assets/still/icons/arrow.png'),
  refresh: require('../../../assets/design/icons/refresh.png'),
};
export type IconName = keyof typeof icons;
export function Icon({ name, size = 22, color = '#292d2d' }: { name: IconName; size?: number; color?: string }) {
  return <Image source={icons[name]} style={{ width: size, height: size, tintColor: color }} accessible={false} />;
}
