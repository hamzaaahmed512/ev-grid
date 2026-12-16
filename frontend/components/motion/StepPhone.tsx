import type { ReactNode } from 'react';
import styles from './motion.module.css';

/** The "product" pinned beside the steps: one wordless phone screen per step. Decorative, so hidden from screen readers. */
const art = {
  map: <>
    <path d="M-10 250 L70 120 L130 170 L220 40" stroke="#b8e7d9" strokeWidth="5" strokeDasharray="8 9" />
    <path d="M-10 90 L220 130 M50 -10 L120 320" stroke="#dcefe9" strokeWidth="3" />
    <circle cx="62" cy="206" r="17" fill="#ddf5ef" /><circle cx="62" cy="206" r="7" fill="#005b57" />
    <path d="M132 72a34 34 0 0 0-34 34c0 25 34 58 34 58s34-33 34-58a34 34 0 0 0-34-34Z" fill="#005b57" /><circle cx="132" cy="106" r="12" fill="#fff" />
    <rect x="18" y="258" width="164" height="44" rx="22" fill="#005b57" /><rect x="66" y="276" width="68" height="8" rx="4" fill="#fff" />
  </>,
  plug: <>
    <circle cx="100" cy="150" r="78" fill="#eefaf6" /><circle cx="100" cy="150" r="56" fill="#ddf5ef" />
    <path d="M100 178 V250 Q100 290 60 290 H-10" stroke="#005b57" strokeWidth="9" />
    <path d="M84 106 V128 M116 106 V128" stroke="#102a36" strokeWidth="9" strokeLinecap="round" />
    <path d="M70 126 H130 V148 A30 30 0 0 1 70 148 Z" fill="#005b57" />
    <path d="M60 78 A60 60 0 0 1 140 78" stroke="#2bb3a3" strokeWidth="6" strokeLinecap="round" strokeDasharray="1 13" />
  </>,
  battery: <>
    <rect x="80" y="58" width="40" height="16" rx="6" fill="#005b57" />
    <rect x="50" y="72" width="100" height="190" rx="24" fill="#eefaf6" stroke="#005b57" strokeWidth="7" />
    <rect data-step-fill="" className={styles.fill} x="61" y="83" width="78" height="168" rx="14" fill="#2bb3a3" />
    <path d="M108 116 L76 174 H98 L92 218 L126 156 H104 Z" fill="#fff" />
  </>,
  list: <>
    <path d="M100 62a34 34 0 0 0-34 34c0 25 34 58 34 58s34-33 34-58a34 34 0 0 0-34-34Z" fill="#005b57" /><circle cx="100" cy="96" r="12" fill="#fff" />
    {[182, 222, 262].map(y => <g key={y}><rect x="18" y={y} width="164" height="30" rx="11" fill="#eefaf6" /><rect x="32" y={y + 11} width={y === 222 ? 64 : 92} height="8" rx="4" fill="#9fd8ca" /></g>)}
  </>,
  shield: <>
    <path d="M100 54 L154 74 V124 C154 160 130 184 100 196 C70 184 46 160 46 124 V74 Z" fill="#005b57" />
    <path d="M78 124 L94 140 L124 108" stroke="#fff" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
    {[222, 262].map(y => <g key={y}><rect x="18" y={y} width="164" height="30" rx="11" fill="#eefaf6" /><circle cx="36" cy={y + 15} r="6" fill="#2bb3a3" /><rect x="52" y={y + 11} width={y === 222 ? 96 : 70} height="8" rx="4" fill="#9fd8ca" /></g>)}
  </>,
  bars: <>
    <path d="M18 252 H182" stroke="#b8e7d9" strokeWidth="5" strokeLinecap="round" />
    <g data-step-fill="" className={styles.fill}>
      <rect x="28" y="176" width="28" height="72" rx="8" fill="#9fd8ca" /><rect x="66" y="142" width="28" height="106" rx="8" fill="#2bb3a3" />
      <rect x="104" y="160" width="28" height="88" rx="8" fill="#9fd8ca" /><rect x="142" y="84" width="28" height="164" rx="8" fill="#005b57" />
    </g>
  </>,
} satisfies Record<string, ReactNode>;

export default function StepPhone({ screens }: { screens: (keyof typeof art)[] }) {
  return <div className={styles.phoneArea} aria-hidden="true">
    <div className={styles.phone}>
      {screens.map(name => <div key={name} className={styles.screen} data-step-screen="">
        <svg viewBox="0 0 200 320" fill="none">{art[name]}</svg>
      </div>)}
    </div>
    <div className={styles.bars}>{screens.map(name => <span key={name}><i data-step-bar="" /></span>)}</div>
  </div>;
}
