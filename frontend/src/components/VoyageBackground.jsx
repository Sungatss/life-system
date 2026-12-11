// Night Voyage: an original pirate-sea night scene. A galleon sails across rolling waves
// under a stormy moon, past a lighthouse island. All motion is CSS, so the pause setting
// and reduced-motion preference can stop it.

function seeded(seed) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function starField(count, seed, maxHeight) {
  const random = seeded(seed);
  return Array.from({ length: count }, () => {
    const x = (random() * 100).toFixed(2);
    const y = (random() * maxHeight).toFixed(2);
    const alpha = (0.3 + random() * 0.7).toFixed(2);
    return `${x}vw ${y}vh 0 0 rgb(255 248 230 / ${alpha})`;
  }).join(', ');
}

const STARS = starField(120, 41, 55);
const SPARKLES = starField(40, 77, 26);

// One seamless 800px tile of sea: two wave periods with a foam line on the crest.
function waveTile(fill, foam, amplitude, height) {
  const y = amplitude + 6;
  const crest = `M0 ${y} Q100 ${y - amplitude} 200 ${y} T400 ${y} T600 ${y} T800 ${y}`;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='800' height='${height}' viewBox='0 0 800 ${height}'>`
    + `<path d='${crest} V${height} H0 Z' fill='${fill}'/>`
    + `<path d='${crest}' fill='none' stroke='${foam}' stroke-width='7' opacity='0.35'/>`
    + `<path d='${crest}' fill='none' stroke='${foam}' stroke-width='2'/></svg>`;
  return {
    backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}"), linear-gradient(${fill}, ${fill})`,
    backgroundSize: `800px ${height}px, 100% 100%`,
    backgroundPosition: `0 0, 0 ${height - 1}px`,
    backgroundRepeat: 'repeat-x, no-repeat',
  };
}

// Foam carries a faint teal glow, like bioluminescence on the crests.
const FAR_SEA = waveTile('#123456', 'rgba(110,225,235,0.32)', 10, 60);
const MID_SEA = waveTile('#0b2440', 'rgba(110,225,235,0.3)', 16, 80);
const NEAR_SEA = waveTile('#051121', 'rgba(110,225,235,0.26)', 22, 100);

function Sail({ d }) {
  return (
    <>
      <path d={d} fill="url(#nv-sail)" />
      <path d={d} fill="none" stroke="#a58e64" strokeWidth="1" opacity="0.6" />
    </>
  );
}

function Galleon() {
  return (
    <svg className="nv-ship" viewBox="0 0 300 260" role="presentation">
      <defs>
        <linearGradient id="nv-sail" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#cdbb93" />
          <stop offset="0.55" stopColor="#efe2c4" />
          <stop offset="1" stopColor="#bfa97f" />
        </linearGradient>
        <linearGradient id="nv-hull" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4a2e1b" />
          <stop offset="1" stopColor="#21140c" />
        </linearGradient>
        <radialGradient id="nv-lamp">
          <stop offset="0" stopColor="#ffcf7a" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ffcf7a" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Rigging */}
      <g stroke="#2b2018" strokeWidth="1" opacity="0.8">
        <line x1="155" y1="22" x2="40" y2="160" />
        <line x1="155" y1="22" x2="262" y2="166" />
        <line x1="95" y1="66" x2="36" y2="152" />
        <line x1="215" y1="50" x2="298" y2="138" />
      </g>

      {/* Masts and bowsprit */}
      <g stroke="#2b1a10" strokeLinecap="round">
        <line x1="95" y1="62" x2="95" y2="168" strokeWidth="5" />
        <line x1="155" y1="18" x2="155" y2="168" strokeWidth="6" />
        <line x1="215" y1="46" x2="215" y2="168" strokeWidth="5" />
        <line x1="262" y1="164" x2="300" y2="136" strokeWidth="4" />
      </g>

      {/* Sails, billowing forward */}
      <Sail d="M122 44 Q155 36 188 44 Q196 66 188 90 Q155 82 122 90 Q128 66 122 44 Z" />
      <Sail d="M116 98 Q155 90 194 98 Q203 122 194 146 Q155 138 116 146 Q123 122 116 98 Z" />
      <Sail d="M74 72 Q95 66 116 72 Q121 92 116 112 Q95 107 74 112 Q78 92 74 72 Z" />
      <Sail d="M70 118 Q95 112 120 118 Q126 138 120 156 Q95 151 70 156 Q75 138 70 118 Z" />
      <Sail d="M192 58 Q215 52 238 58 Q244 78 238 98 Q215 93 192 98 Q197 78 192 58 Z" />
      <Sail d="M188 106 Q215 100 242 106 Q249 128 242 150 Q215 145 188 150 Q194 128 188 106 Z" />
      <path d="M218 52 L296 138 L222 150 Q234 100 218 52 Z" fill="url(#nv-sail)" opacity="0.92" />

      {/* Flag: a plain skull and crossed bones on black */}
      <g className="nv-flag">
        <path d="M155 18 L190 16 Q186 26 192 36 L155 36 Z" fill="#0b0b0f" />
        <g stroke="#ece3cf" strokeWidth="2.2" strokeLinecap="round">
          <line x1="164" y1="22" x2="180" y2="33" />
          <line x1="180" y1="22" x2="164" y2="33" />
        </g>
        <circle cx="172" cy="25" r="5" fill="#ece3cf" />
        <rect x="169" y="28" width="6" height="4" rx="1" fill="#ece3cf" />
        <circle cx="170.2" cy="24.6" r="1.2" fill="#0b0b0f" />
        <circle cx="173.8" cy="24.6" r="1.2" fill="#0b0b0f" />
      </g>

      {/* Hull with a raised stern, gold trim and lit cabin windows */}
      <path d="M28 150 L92 150 L92 166 L266 166 Q256 202 222 214 L72 214 Q42 204 28 150 Z" fill="url(#nv-hull)" />
      <path d="M30 158 L92 158 M92 174 L262 174" stroke="#c99a3e" strokeWidth="2.2" />
      <path d="M44 196 Q140 202 240 192" stroke="#c99a3e" strokeWidth="1.4" opacity="0.6" fill="none" />
      <g fill="#ffcf7a" className="nv-windows">
        {[112, 136, 160, 184, 208, 232].map((x) => <rect key={x} x={x} y="180" width="9" height="7" rx="1.5" />)}
        <rect x="40" y="162" width="8" height="10" rx="1.5" />
        <rect x="56" y="162" width="8" height="10" rx="1.5" />
        <rect x="72" y="162" width="8" height="10" rx="1.5" />
      </g>
      <circle cx="26" cy="140" r="16" fill="url(#nv-lamp)" className="nv-stern-lamp" />
      <rect x="23" y="136" width="6" height="9" rx="2" fill="#ffd98f" />
    </svg>
  );
}

function LighthouseIsland() {
  return (
    <svg className="nv-island" viewBox="0 0 420 200" role="presentation">
      <defs>
        <linearGradient id="nv-beam" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff1c2" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff1c2" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="nv-light">
          <stop offset="0" stopColor="#fff1c2" stopOpacity="0.95" />
          <stop offset="1" stopColor="#fff1c2" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="nv-beam">
        <path d="M262 52 L700 10 L700 96 Z" fill="url(#nv-beam)" />
      </g>
      <path d="M0 200 Q40 140 120 150 Q170 120 230 140 Q290 112 340 150 Q390 160 420 200 Z" fill="#0a1626" />
      {/* Palms */}
      <g stroke="#0a1626" strokeLinecap="round" fill="none">
        <path d="M92 152 Q96 120 88 92" strokeWidth="5" />
        <path d="M150 140 Q158 106 170 84" strokeWidth="5" />
      </g>
      <g fill="#0a1626">
        <path d="M88 92 Q66 84 52 98 Q70 90 88 96 Z M88 92 Q100 74 120 78 Q102 82 90 96 Z M88 92 Q70 70 60 74 Q78 78 88 94 Z M88 92 Q112 88 120 104 Q104 94 88 96 Z" />
        <path d="M170 84 Q150 74 136 86 Q154 80 170 88 Z M170 84 Q184 66 204 72 Q186 74 172 88 Z M170 84 Q196 82 202 98 Q186 88 170 88 Z M170 84 Q156 62 146 66 Q162 70 170 86 Z" />
      </g>
      {/* Lighthouse */}
      <path d="M252 140 L256 64 L268 64 L272 140 Z" fill="#cdd3dc" />
      <path d="M253.6 110 L270.4 110 L271.2 124 L252.8 124 Z M255.1 80 L268.9 80 L269.6 94 L254.4 94 Z" fill="#a8322b" />
      <rect x="252" y="58" width="20" height="7" fill="#1b2634" />
      <rect x="255" y="46" width="14" height="12" fill="#ffe9a8" className="nv-lamp" />
      <path d="M252 46 L262 36 L272 46 Z" fill="#1b2634" />
      <circle cx="262" cy="52" r="22" fill="url(#nv-light)" className="nv-lamp" />
    </svg>
  );
}

export default function VoyageBackground({ paused = false }) {
  return (
    <div className={`voyage-sky${paused ? ' is-paused' : ''}`} aria-hidden="true">
      <div className="nv-stars" style={{ boxShadow: STARS }} />
      <div className="nv-moon" />
      <div className="nv-cloud one" />
      <div className="nv-cloud two" />
      <div className="nv-cloud three" />

      <svg className="nv-bolt" viewBox="0 0 60 160" role="presentation">
        <path d="M34 0 L12 72 L30 70 L8 160 L50 58 L30 60 L46 0 Z" fill="#e9f3ff" />
      </svg>
      <div className="nv-flash" />

      <svg className="nv-gulls" viewBox="0 0 80 30" role="presentation">
        <path d="M2 12 Q10 4 18 12 Q26 4 34 12" />
        <path d="M46 22 Q52 16 58 22 Q64 16 70 22" />
      </svg>

      <LighthouseIsland />

      <div className="nv-sea">
        <div className="nv-wave far" style={FAR_SEA} />
        <div className="nv-moonpath" />
        <div className="nv-ship-track"><div className="nv-ship-bob"><Galleon /></div></div>
        <div className="nv-wave mid" style={MID_SEA} />
        <div className="nv-sparkles" style={{ boxShadow: SPARKLES }} />
        <div className="nv-wave near" style={NEAR_SEA} />
      </div>
      <div className="nv-vignette" />
    </div>
  );
}
