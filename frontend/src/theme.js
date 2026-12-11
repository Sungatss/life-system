export const themes = [
  {
    id: 'premium-white', label: 'Premium White · calm neutral', background: '#f7f8fa', accent: '#2e4840',
    swatch: 'linear-gradient(90deg, #f7f8fa 0 34%, #ffffff 34% 67%, #2e4840 67%)',
  },
  {
    id: 'deep-black', label: 'Deep Black · grey-green', background: '#08090b', accent: '#9fcbb8',
    swatch: 'linear-gradient(90deg, #08090b 0 34%, #171b20 34% 67%, #405a51 67%)',
  },
  {
    id: 'zen-sakura', label: 'Zen Sakura · ivory and vermilion', background: '#f7f4ed', accent: '#c34b3f',
    swatch: 'linear-gradient(90deg, #f7f4ed 0 25%, #efeae0 25% 50%, #c34b3f 50% 75%, #8c9b85 75%)',
  },
  {
    id: 'yozakura', label: 'Yozakura · night sakura, animated', background: '#0a0c22', accent: '#f49ac1',
    swatch: 'linear-gradient(90deg, #0a0c22 0 25%, #2a2259 25% 50%, #f49ac1 50% 75%, #c23a52 75%)',
  },
  {
    id: 'night-voyage', label: 'Night Voyage · pirate seas, animated', background: '#05080f', accent: '#f2b33d',
    swatch: 'linear-gradient(90deg, #05080f 0 25%, #0e2742 25% 50%, #f2b33d 50% 75%, #b3302a 75%)',
  },
  {
    id: 'canvas', label: 'Canvas · editorial design studio, animated', background: '#ffffff', accent: '#111212',
    swatch: 'linear-gradient(90deg, #ffffff 0 20%, #ecb22e 20% 40%, #2eb67d 40% 60%, #36c5f0 60% 80%, #e01e5a 80%)',
  },
  { id: 'light', label: 'White with black text', background: '#ffffff', accent: '#000000' },
  { id: 'dark-gray', label: 'Dark gray with white', background: '#121212', accent: '#ffffff' },
  {
    id: 'ascii-ink', label: 'ASCII Ink · live monochrome', background: '#050505', accent: '#ededed',
    swatch: 'repeating-linear-gradient(135deg, #050505 0 4px, #818181 4px 5px, #050505 5px 9px)',
  },
  { id: 'glass-green', label: 'Dark glass gray', background: '#141819', accent: '#93a99e' },
  {
    id: 'bloom', label: 'Bloom · peach and blue', background: '#f4eee0', accent: '#3173ad',
    swatch: 'linear-gradient(90deg, #ffa47f 0 25%, #f4eee0 25% 50%, #3173ad 50% 75%, #193857 75%)',
  },
];

// Keep saved preferences usable when themes are retired or renamed.
const themeAliases = {
  dark: 'dark-gray',
  'dark-purple': 'dark-gray',
  'bloom-dark': 'dark-gray',
  'dark-green': 'dark-gray',
  'light-matcha': 'light',
  'light-brown': 'light',
};

export const getTheme = (id) => {
  const currentId = themeAliases[id] || id;
  return themes.find((theme) => theme.id === currentId) || themes.find((theme) => theme.id === 'zen-sakura');
};
