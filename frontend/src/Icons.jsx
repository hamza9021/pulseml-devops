export function InstagramLogo({ size = 20, className = "" }) {
  const gradId = `ig-grad-${size}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f09433" />
          <stop offset="25%" stopColor="#e6683c" />
          <stop offset="50%" stopColor="#dc2743" />
          <stop offset="75%" stopColor="#cc2366" />
          <stop offset="100%" stopColor="#bc1888" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="20" height="20" rx="5.5" fill={`url(#${gradId})`} />
      <rect
        x="5.75"
        y="5.75"
        width="12.5"
        height="12.5"
        rx="3.75"
        stroke="#ffffff"
        strokeWidth="1.7"
      />
      <circle cx="12" cy="12" r="3.1" stroke="#ffffff" strokeWidth="1.7" />
      <circle cx="16.1" cy="7.9" r="1.05" fill="#ffffff" />
    </svg>
  );
}

export function PulseLogo({ size = 26 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="pulse-grad" x1="0" y1="0" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
      </defs>
      <rect width="28" height="28" rx="8" fill="url(#pulse-grad)" />
      <path
        d="M5.5 14.5H9.2L11.6 8.5L15.4 19.5L18.2 12.5L20 14.5H22.5"
        stroke="#34d399"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
