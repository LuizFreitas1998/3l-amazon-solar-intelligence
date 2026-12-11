export function LogoMarca({ className = "h-9 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 115" className={className} role="img" aria-label="3L Amazon">
      <defs>
        <clipPath id="logo-clip">
          <rect width="100" height="115" rx="20" />
        </clipPath>
      </defs>
      <g clipPath="url(#logo-clip)">
        <rect width="100" height="115" fill="#13291F" />
        <polygon points="61,0 100,0 100,50 39,115 0,115 0,64" fill="#F4F4F2" />
        <path d="M61 0 H100 V50 H64 Q61 50 61 47 Z" fill="#E0662B" />
        <path d="M0 65 H36 Q39 65 39 68 V115 H0 Z" fill="#E0662B" />
      </g>
    </svg>
  );
}
