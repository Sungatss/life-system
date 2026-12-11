// Yozakura (night cherry blossoms): a still night scene with slow, ambient motion.
// Everything is CSS-animated, so the pause setting and reduced-motion preference can stop it.

// Seeded so stars and petals land in the same places on every render and visit.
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
    const alpha = (0.35 + random() * 0.65).toFixed(2);
    return `${x}vw ${y}vh 0 0 rgb(255 250 240 / ${alpha})`;
  }).join(', ');
}

const NEAR_STARS = starField(70, 11, 62);
const FAR_STARS = starField(110, 29, 70);

const PETALS = (() => {
  const random = seeded(7);
  return Array.from({ length: 22 }, (_, index) => ({
    id: index,
    style: {
      '--x': `${(random() * 104 - 2).toFixed(1)}vw`,
      '--size': `${(8 + random() * 9).toFixed(1)}px`,
      '--fall': `${(13 + random() * 14).toFixed(1)}s`,
      '--delay': `${(-random() * 26).toFixed(1)}s`,
      '--drift': `${(random() * 28 - 8).toFixed(1)}vw`,
      '--sway': `${(2.8 + random() * 2.6).toFixed(1)}s`,
      '--spin': `${Math.round(240 + random() * 480)}deg`,
      '--tint': random() > 0.35 ? '#f7b6cf' : '#fde3ec',
    },
  }));
})();

function Lantern({ x, y, scale = 1, delay = 0 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g className="yz-lantern" style={{ animationDelay: `${delay}s` }}>
        <line x1="0" y1="-60" x2="0" y2="0" stroke="#2a1e33" strokeWidth="2" />
        <circle cx="0" cy="26" r="46" fill="url(#yz-lantern-glow)" className="yz-lantern-halo" />
        <rect x="-11" y="0" width="22" height="5" rx="1.5" fill="#2a1e33" />
        <path d="M-15 5 Q-21 26 -15 47 L15 47 Q21 26 15 5 Z" fill="url(#yz-lantern-paper)" />
        <path d="M-17 15 H17 M-19 26 H19 M-17 37 H17" stroke="#9e2f2a" strokeWidth="1.2" opacity="0.6" />
        <rect x="-11" y="47" width="22" height="5" rx="1.5" fill="#2a1e33" />
        <line x1="0" y1="52" x2="0" y2="64" stroke="#e1a04e" strokeWidth="2" />
      </g>
    </g>
  );
}

function Blossoms({ cx, cy, r, seed, count = 9 }) {
  const random = seeded(seed);
  return Array.from({ length: count }, (_, index) => (
    <circle
      key={index}
      cx={cx + (random() - 0.5) * r * 2}
      cy={cy + (random() - 0.5) * r * 1.2}
      r={r * (0.12 + random() * 0.16)}
      fill={random() > 0.45 ? '#f0a3c4' : random() > 0.5 ? '#d97aa5' : '#fbd3e2'}
      opacity={0.55 + random() * 0.35}
    />
  ));
}

export default function YozakuraBackground({ paused = false }) {
  return (
    <div className={`yozakura-sky${paused ? ' is-paused' : ''}`} aria-hidden="true">
      <div className="yz-stars far" style={{ boxShadow: FAR_STARS }} />
      <div className="yz-stars near" style={{ boxShadow: NEAR_STARS }} />
      <div className="yz-shooting-star" />
      <div className="yz-moon" />
      <div className="yz-cloud one" />
      <div className="yz-cloud two" />
      <div className="yz-cloud three" />

      <svg className="yz-landscape" viewBox="0 0 1600 640" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="yz-fuji" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2a2f66" />
            <stop offset="1" stopColor="#141838" />
          </linearGradient>
          <linearGradient id="yz-snow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e8e6f7" />
            <stop offset="1" stopColor="#8f93c4" />
          </linearGradient>
          <linearGradient id="yz-water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1a1d45" />
            <stop offset="1" stopColor="#080a1d" />
          </linearGradient>
          <radialGradient id="yz-lantern-glow">
            <stop offset="0" stopColor="#ffb867" stopOpacity="0.55" />
            <stop offset="1" stopColor="#ffb867" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="yz-lantern-paper" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#d8442f" />
            <stop offset="0.5" stopColor="#ff8a4c" />
            <stop offset="1" stopColor="#c7392c" />
          </linearGradient>
        </defs>

        {/* Mount Fuji, far behind everything */}
        <path d="M300 470 L640 170 Q660 152 680 170 L1020 470 Z" fill="url(#yz-fuji)" />
        <path d="M553 247 L640 170 Q660 152 680 170 L768 247 L740 236 L716 258 L690 232 L662 262 L636 234 L606 258 L584 236 Z" fill="url(#yz-snow)" opacity="0.92" />

        {/* Rolling hills */}
        <path d="M0 470 Q160 400 330 440 T700 430 T1060 420 T1400 410 T1600 430 V640 H0 Z" fill="#161a3f" />
        <path d="M0 520 Q220 455 430 500 T860 490 T1250 470 T1600 495 V640 H0 Z" fill="#10132f" />

        {/* Pagoda on the right hill */}
        <g fill="#0b0d24" transform="translate(1235 330)">
          <rect x="-3" y="-58" width="6" height="40" />
          <circle cx="0" cy="-62" r="4" />
          {[0, 1, 2, 3, 4].map((tier) => {
            const y = -20 + tier * 30;
            const w = 46 + tier * 12;
            return (
              <g key={tier}>
                <path d={`M${-w} ${y + 10} Q0 ${y - 6} ${w} ${y + 10} L${w - 10} ${y + 14} L${-w + 10} ${y + 14} Z`} />
                <rect x={-(w - 22)} y={y + 14} width={(w - 22) * 2} height="16" />
                <rect x={-(w - 30)} y={y + 18} width="6" height="8" fill="#f0a35e" opacity="0.75" className="yz-window" />
              </g>
            );
          })}
        </g>

        {/* Lake with the moon's reflection */}
        <path d="M0 560 Q400 545 800 552 T1600 548 V640 H0 Z" fill="url(#yz-water)" />
        <g className="yz-reflection" stroke="#fbe7c6" strokeLinecap="round">
          <line x1="1370" y1="568" x2="1420" y2="568" strokeWidth="3" opacity="0.4" />
          <line x1="1352" y1="580" x2="1440" y2="580" strokeWidth="2.5" opacity="0.3" />
          <line x1="1378" y1="593" x2="1414" y2="593" strokeWidth="2" opacity="0.35" />
          <line x1="1360" y1="606" x2="1432" y2="606" strokeWidth="1.5" opacity="0.2" />
        </g>

        {/* Torii gate standing in the water */}
        <g transform="translate(330 452)">
          <path d="M-96 -8 Q0 -26 96 -8 L104 -20 Q0 -40 -104 -20 Z" fill="#d23f35" />
          <rect x="-84" y="-6" width="168" height="10" fill="#b8342d" />
          <rect x="-82" y="16" width="164" height="8" fill="#c93a31" />
          <rect x="-66" y="-6" width="13" height="120" fill="#c93a31" />
          <rect x="53" y="-6" width="13" height="120" fill="#c93a31" />
          <rect x="-7" y="4" width="14" height="14" fill="#b8342d" />
          <rect x="-70" y="104" width="21" height="10" fill="#1a1230" />
          <rect x="49" y="104" width="21" height="10" fill="#1a1230" />
        </g>
        <g transform="translate(330 572) scale(1 -0.45)" opacity="0.22">
          <rect x="-66" y="-6" width="13" height="70" fill="#d23f35" />
          <rect x="53" y="-6" width="13" height="70" fill="#d23f35" />
          <path d="M-96 -8 Q0 -26 96 -8 L104 -20 Q0 -40 -104 -20 Z" fill="#d23f35" />
        </g>

        {/* Cherry tree leaning in from the left */}
        <g>
          <path d="M-20 640 C30 560 40 470 110 400 C150 360 220 330 300 318" stroke="#1a1230" strokeWidth="26" fill="none" strokeLinecap="round" />
          <path d="M100 410 C130 340 120 290 160 250" stroke="#1a1230" strokeWidth="13" fill="none" strokeLinecap="round" />
          <path d="M200 340 C250 300 300 290 360 300" stroke="#1a1230" strokeWidth="9" fill="none" strokeLinecap="round" />
          <path d="M60 470 C20 430 0 400 -10 370" stroke="#1a1230" strokeWidth="10" fill="none" strokeLinecap="round" />
          <Blossoms cx={160} cy={240} r={52} seed={3} count={46} />
          <Blossoms cx={300} cy={300} r={46} seed={5} count={40} />
          <Blossoms cx={360} cy={296} r={30} seed={9} count={26} />
          <Blossoms cx={20} cy={360} r={44} seed={13} count={36} />
          <Blossoms cx={230} cy={322} r={34} seed={17} count={30} />
        </g>

        {/* Paper lanterns on a string */}
        <path d="M820 300 Q960 340 1100 302" stroke="#2a1e33" strokeWidth="2" fill="none" />
        <Lantern x={880} y={330} scale={0.9} delay={0} />
        <Lantern x={960} y={341} scale={1} delay={-1.3} />
        <Lantern x={1040} y={330} scale={0.9} delay={-2.4} />

        {/* Fireflies over the water */}
        <g className="yz-fireflies" fill="#ffe7a3">
          <circle cx="560" cy="520" r="2.4" />
          <circle cx="720" cy="505" r="2" />
          <circle cx="900" cy="530" r="2.6" />
          <circle cx="1080" cy="512" r="2" />
          <circle cx="470" cy="540" r="1.8" />
        </g>
      </svg>

      <div className="yz-petals">
        {PETALS.map((petal) => <span key={petal.id} style={petal.style}><i /></span>)}
      </div>
      <div className="yz-vignette" />
    </div>
  );
}
