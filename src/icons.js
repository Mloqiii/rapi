import { h } from './charts.js';

const PATHS = {
  file: 'M7 3h7l5 5v13H7zM14 3v5h5M12 18v-6M9.5 14.5L12 12l2.5 2.5',
  cleaning: 'M4 7h7M4 12h16M4 17h10M15 6l1.8 1.8L20.5 4',
  dashboard: 'M4 20h16M7 20v-7M12 20V5M17 20v-10',
  summary: 'M5 4h14v12H10l-5 4zM9 8h6M9 12h4',
  plan: 'M4 7l1.6 1.6L8.5 5.5M4 16l1.6 1.6L8.5 14.5M12 7h8M12 16h8',
  total: 'M17 5H7l6 7-6 7h10', up: 'M4 17l6-6 4 4 6-8M15 7h5v5', down: 'M4 7l6 6 4-4 6 8M15 17h5v-5', flat: 'M4 9h16M4 15h16',
  top: 'M8 4h8v5a4 4 0 0 1-8 0zM8 5H4.500a3.5 3.5 0 0 0 3.8 4M16 5h3.500a3.5 3.5 0 0 1-3.8 4M12 13v4M8.5 20h7M12 17v3',
  gap: 'M12 4l9 16H3zM12 10v4.500M12 17.200v.1', season: 'M5 6h14v14H5zM5 10.500h14M9 3.500V7M15 3.500V7',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.700l1-1',
  target: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6', clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 8v4.500l3 2',
  assume: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M9.8 10a2.3 2.3 0 1 1 3.2 2.200c-.7.3-1 .7-1 1.400M12 16.400v.1',
  filter: 'M4 5h16l-6 7.5v6l-4-2v-4z', close: 'M6 6l12 12M18 6L6 18',
  lock: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3', download: 'M12 4v11M7.5 11l4.5 4.5 4.5-4.500M5 20h14',
};
export const icon = (name, size = 22) => h('svg', { viewBox: '0 0 24 24', width: size, height: size, class: 'icon', 'aria-hidden': 'true' }, h('path', { d: PATHS[name], fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
