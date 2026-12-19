interface SlushRibbonProps {
  variant?: 'hero' | 'arc';
  className?: string;
}

/**
 * Signature flat/dimensional Electric Blue (#4da2ff) tubular ribbon motif.
 * Always bleeds edge-to-edge on both mobile and desktop (solid fills, 0 gradients).
 */
export function SlushRibbon({ variant = 'hero', className = '' }: SlushRibbonProps) {
  if (variant === 'arc') {
    return (
      <svg
        viewBox="0 0 1440 200"
        preserveAspectRatio="xMidYMin slice"
        fill="none"
        className={`pointer-events-none select-none w-full ${className}`}
        aria-hidden="true"
      >
        <path
          d="M-120 156C160 12 430 10 720 102C990 186 1240 162 1560 40"
          stroke="#000000"
          strokeWidth="58"
          strokeLinecap="round"
        />
        <path
          d="M-120 156C160 12 430 10 720 102C990 186 1240 162 1560 40"
          stroke="#4da2ff"
          strokeWidth="54"
          strokeLinecap="round"
        />
        <path
          d="M-120 148C160 4 430 2 720 94C990 178 1240 154 1560 32"
          stroke="#dceeff"
          strokeWidth="8"
          strokeLinecap="round"
          strokeOpacity="0.45"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 1440 220"
      preserveAspectRatio="xMidYMin slice"
      fill="none"
      className={`pointer-events-none select-none w-full ${className}`}
      aria-hidden="true"
    >
      <path
        d="M-120 172C120 12 350 14 540 118C730 220 930 218 1110 106C1250 18 1390 42 1560 126"
        stroke="#000000"
        strokeWidth="66"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M-120 172C120 12 350 14 540 118C730 220 930 218 1110 106C1250 18 1390 42 1560 126"
        stroke="#4da2ff"
        strokeWidth="62"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M-120 162C120 2 350 4 540 108C730 210 930 208 1110 96C1250 8 1390 32 1560 116"
        stroke="#ffffff"
        strokeWidth="9"
        strokeLinecap="round"
        strokeOpacity="0.35"
      />
    </svg>
  );
}
