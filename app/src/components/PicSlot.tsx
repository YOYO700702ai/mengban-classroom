interface Props {
  label?: string;
  src?: string; // 之後放圖片就帶 src，現在留空顯示佔位
  w?: number | string;
  h?: number | string;
  circle?: boolean;
  fill?: boolean; // 填滿父層（父層需 relative），圖以 cover 塞滿
  className?: string;
}

// 可放圖片的卡片欄位：現在是乾淨佔位框，之後把 src 帶進來就變圖片。
export default function PicSlot({ label = "圖片", src, w = "100%", h = 120, circle, fill, className = "" }: Props) {
  const shape = circle ? "rounded-full" : "rounded-xl";
  if (fill) {
    return (
      <div className={`absolute inset-0 flex items-center justify-center overflow-hidden bg-white/50 text-sm text-ink/40 ${className}`}>
        {src ? <img src={src} alt={label} className="h-full w-full object-cover" /> : <span>{label}</span>}
      </div>
    );
  }
  return (
    <div
      className={`flex items-center justify-center overflow-hidden border-2 border-dashed border-ink/20 bg-white/60 text-center text-xs text-ink/40 ${shape} ${className}`}
      style={{ width: w, height: h }}
    >
      {src ? <img src={src} alt={label} className="h-full w-full object-contain" /> : <span className="px-1">{label}</span>}
    </div>
  );
}
