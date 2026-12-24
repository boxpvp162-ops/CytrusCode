export default function Logo({ size = 40, text = true, subtitle = false, compact = false }) {
  return (
    <div className={`logo ${compact ? 'logo-compact' : ''}`}>
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo-mark">
        <defs>
          <linearGradient id="logoGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8b5cf6" />
            <stop offset="1" stopColor="#ff7a1a" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="17" fill="#0d0b14" />
        <rect x="1" y="1" width="62" height="62" rx="16" fill="none" stroke="url(#logoGrad)" strokeOpacity="0.55" strokeWidth="1.5" />
        <circle cx="32" cy="32" r="20" fill="url(#logoGrad)" />
        <circle cx="32" cy="32" r="15" fill="#120e1d" />
        <circle cx="32" cy="32" r="11" fill="url(#logoGrad)" />
        <path d="M32 21v22M21 32h22M24.2 24.2l15.6 15.6M39.8 24.2 24.2 39.8" stroke="#120e1d" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      {text && (
        <div className="logo-text">
          <div className="logo-name"><span>Cytrus</span><b>Code</b></div>
          {!compact && <div className="logo-sub">PLUGIN AI{subtitle ? ' • MINECRAFT' : ''}</div>}
        </div>
      )}
    </div>
  );
}
