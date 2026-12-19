import { Check, Coins, Rocket, ShieldCheck, Zap } from 'lucide-react';

interface StickerProps {
  className?: string;
}

export function CheckSticker({ className = '' }: StickerProps) {
  return (
    <div
      className={`inline-flex items-center justify-center w-12 h-12 rounded-[16px] bg-[#55db9c] border border-black -rotate-6 select-none ${className}`}
      aria-hidden="true"
    >
      <Check className="w-6 h-6 text-black" strokeWidth={2.5} />
    </div>
  );
}

export function CoinSticker({ className = '' }: StickerProps) {
  return (
    <div
      className={`inline-flex items-center justify-center w-12 h-12 rounded-full bg-[#ffd731] border border-black rotate-12 select-none ${className}`}
      aria-hidden="true"
    >
      <Coins className="w-6 h-6 text-black" strokeWidth={2.2} />
    </div>
  );
}

export function RocketSticker({ className = '' }: StickerProps) {
  return (
    <div
      className={`inline-flex items-center justify-center w-12 h-12 rounded-[16px] bg-[#fb4903] border border-black rotate-6 select-none ${className}`}
      aria-hidden="true"
    >
      <Rocket className="w-6 h-6 text-white" strokeWidth={2.2} />
    </div>
  );
}

export function ShieldSticker({ className = '' }: StickerProps) {
  return (
    <div
      className={`inline-flex items-center justify-center w-11 h-11 rounded-[16px] bg-[#5c4ade] border border-black -rotate-12 select-none ${className}`}
      aria-hidden="true"
    >
      <ShieldCheck className="w-5 h-5 text-white" strokeWidth={2.2} />
    </div>
  );
}

export function SparkSticker({ className = '' }: StickerProps) {
  return (
    <div
      className={`inline-flex items-center justify-center px-3 py-1 rounded-full bg-[#e9ccff] border border-black rotate-3 select-none ${className}`}
      aria-hidden="true"
    >
      <Zap className="w-3.5 h-3.5 text-black mr-1" strokeWidth={2.5} />
      <span className="font-ui text-[11px] font-bold uppercase tracking-[0.032em] text-black">
        Live
      </span>
    </div>
  );
}

