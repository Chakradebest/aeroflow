/** The app icons to choose from, by file name. tools/icons/draw.mjs draws them. */
export const ICON_GROUPS: { name: string; icons: Record<string, string> }[] = [
  { name: 'Everyday', icons: { window: 'Cabin Window', glass: 'Clear Glass', onyx: 'Onyx', dots: 'Dot Matrix', paper: 'Cut Paper', blueprint: 'Blueprint' } },
  { name: 'Kids', icons: { duck: 'Captain Duck', rocket: 'Rocket', balloon: 'Balloon', crayon: 'Crayon' } },
  { name: 'Teens', icons: { chrome: 'Liquid Chrome', sticker: 'Sticker', holo: 'Holo Pass', pixel: 'Pixel' } },
  { name: 'Twenties', icons: { plane: 'Paper Plane', tail: 'Golden Hour', suitcase: 'Suitcase' } },
  { name: 'Work', icons: { ticket: 'Boarding Pass', radar: 'Radar', horizon: 'Attitude', titanium: 'Titanium' } },
  { name: 'Timeless', icons: { compass: 'Compass', globe: 'Globe', poster: 'Travel Poster' } },
];
export const iconUrl = (id: string) => `/icons/${id}.svg`;
