interface MarqueeBannerProps {
  items?: string[];
}

export function MarqueeBanner({ items = [] }: MarqueeBannerProps) {
  const displayItems =
    items.length > 0
      ? items
      : ['IEEE CHAPTER OPS AGENT', 'ZERO-PII LOCAL CSV PROCESSING', 'SHA-256 TAMPER-EVIDENT AUDIT SEAL'];
  const repeated = [...displayItems, ...displayItems, ...displayItems, ...displayItems];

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
