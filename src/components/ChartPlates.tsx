export function ChartPlates({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 420 280"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <clipPath id="tena-plate-left">
          <rect x="18" y="28" width="176" height="224" rx="14" />
        </clipPath>
        <clipPath id="tena-plate-right">
          <rect x="226" y="28" width="176" height="224" rx="14" />
        </clipPath>
      </defs>
      <g clipPath="url(#tena-plate-left)">
        <rect x="18" y="28" width="176" height="224" fill="#f4f8fc" />
        <rect x="18" y="28" width="176" height="18" fill="#163e8c" />
        <rect x="36" y="68" width="92" height="8" rx="2" fill="#163e8c" />
        <rect x="36" y="88" width="140" height="6" rx="2" fill="#c5d2e3" />
        <rect x="36" y="104" width="128" height="6" rx="2" fill="#c5d2e3" />
        <rect x="36" y="120" width="136" height="6" rx="2" fill="#c5d2e3" />
        <rect x="36" y="148" width="140" height="52" rx="8" fill="#e7eef6" />
      </g>
      <g clipPath="url(#tena-plate-right)">
        <rect x="226" y="28" width="176" height="224" fill="#ffffff" />
        <rect x="226" y="28" width="176" height="18" fill="#0e2a66" />
        <rect x="244" y="68" width="88" height="8" rx="2" fill="#163e8c" />
        <rect x="244" y="92" width="140" height="6" rx="2" fill="#c5d2e3" />
        <rect x="244" y="108" width="124" height="6" rx="2" fill="#c5d2e3" />
        <rect x="244" y="124" width="132" height="6" rx="2" fill="#c5d2e3" />
        <rect x="244" y="156" width="140" height="36" rx="8" fill="#f4e3b8" />
      </g>
      <rect x="402" y="78" width="12" height="46" rx="4" fill="#c4840a" />
      <rect x="194" y="28" width="32" height="224" rx="8" fill="#d5e2f4" />
    </svg>
  );
}
