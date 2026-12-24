export function Logo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg className={className} width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M1.4 3.4h12.1v25.2H1.4z" fill="currentColor" />
      <path d="M15.3 3.4h12.1v25.2H15.3z" fill="currentColor" />
      <path d="M3.8 10.1h7.2M3.8 14.2h7.2M3.8 18.3h4.8" stroke="var(--mark-cut)" strokeWidth="1.45" />
      <path d="M17.7 10.1h7.2M17.7 14.2h5.1" stroke="var(--mark-cut)" strokeWidth="1.45" />
      <path d="M27.4 9.1h3.4v8.1h-3.4z" fill="var(--saffron)" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-[family-name:var(--font-display)] tracking-[-0.035em] ${className}`}>Tena</span>
  );
}
