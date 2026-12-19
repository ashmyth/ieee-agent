interface MarqueeBannerProps {
  items?: string[];
}

const DEFAULT_ITEMS = [
  'DEC 31 CUTOFF · 12 DAYS LEFT',
  'VTOOLS V8 LIVE SYNC',
  'ZERO-PII LOCAL CSV PROCESSING',
  'STB35681 + SBC35681 COMPLIANT TRACKING',
  'SHA-256 TAMPER-EVIDENT AUDIT SEAL',
  'PROBATION SAFE · 3/3 MINIMUM MET',
];

export function MarqueeBanner({ items = DEFAULT_ITEMS }: MarqueeBannerProps) {
  const repeated = [...items, ...items, ...items, ...items];
  return (
    <div
      className="w-full overflow-hidden bg-black text-white border-y border-black select-none"
      aria-label="System status ticker"
    >
      <div className="marquee-track py-2">
        {repeated.map((text, idx) => (
          <div key={idx} className="flex items-center shrink-0">
            <span className="font-ui text-[12px] font-bold uppercase tracking-[0.032em] whitespace-nowrap px-5">
              {text}
            </span>
            <span
              className="inline-block w-2 h-2 rounded-full bg-[#ffd731] border border-black shrink-0"
              aria-hidden="true"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

