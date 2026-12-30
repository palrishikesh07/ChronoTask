export function BrandLogo({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0 drop-shadow-sm"
      aria-label="ChronoTask logo"
    >
      <defs>
        <linearGradient id="ctGoldGrad" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="52%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#ctGoldGrad)" />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="15.25"
        stroke="#fef9c3"
        strokeOpacity="0.55"
        strokeWidth="1.5"
      />
      <circle cx="32" cy="32" r="19" fill="#18130c" fillOpacity="0.08" />
      <path
        d="M32 14.5A17.5 17.5 0 1 0 47.4 23.8"
        stroke="#18130c"
        strokeWidth="5.4"
        strokeLinecap="round"
      />
      <circle cx="44.4" cy="19.6" r="4.6" fill="#fffbeb" />
      <circle cx="44.4" cy="19.6" r="2.4" fill="#e11d48" />
      <line x1="32" y1="32" x2="32" y2="21.5" stroke="#18130c" strokeWidth="4.2" strokeLinecap="round" />
      <line x1="32" y1="32" x2="39.5" y2="36.8" stroke="#18130c" strokeWidth="4.2" strokeLinecap="round" />
      <circle cx="32" cy="32" r="3.4" fill="#18130c" />
      <circle cx="32" cy="32" r="1.4" fill="#facc15" />
    </svg>
  );
}
