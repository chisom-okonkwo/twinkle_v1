// Single paper theme. Legacy semantic keys remain aliases while live routes migrate.
export const colors = {
  paper: '#F7F3E8', canvas: '#F7F3E8', library: '#F7F3E8', editor: '#F7F3E8',
  white: '#FBF8F0', ink: '#292722', muted: '#5C574F', faint: '#716B61',
  line: '#CCC4B5', boundary: '#716B61', disabled: '#9B9386',
  soft: '#EEE7D9', accent: '#EEE7D9', green: '#292722', lilac: '#FBF8F0', lilacInk: '#292722',
};
export const fonts = { sans: 'Excalifont', medium: 'Excalifont', semibold: 'Excalifont', bold: 'Excalifont', serif: 'Excalifont', serifMedium: 'Excalifont', serifSemibold: 'Excalifont', italic: 'Excalifont' };
export const spacing = { screen: 20, card: 16, small: 8, section: 24 };
export const type = { heading: {fontSize:28,lineHeight:36}, card: {fontSize:22,lineHeight:29}, thought: {fontSize:18,lineHeight:26}, body: {fontSize:17,lineHeight:25}, preview: {fontSize:16,lineHeight:23}, label: {fontSize:16,lineHeight:22}, meta: {fontSize:14,lineHeight:20} };
export const motion = { press: 110, menu: 190, tab: 160 };
// Tab chrome alone; floating capture controls belong to Notes, never all screens.
export const TAB_HEIGHT = 58;
