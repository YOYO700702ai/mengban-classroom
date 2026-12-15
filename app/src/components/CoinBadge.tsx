interface Props {
  amount: number;
  kind?: "points" | "ticket";
  size?: "sm" | "md" | "lg";
}

const sizes = {
  sm: { box: "h-5 w-5 text-[11px]", text: "text-sm" },
  md: { box: "h-6 w-6 text-sm", text: "text-lg" },
  lg: { box: "h-8 w-8 text-lg", text: "text-2xl" },
};

// 楓葉幣 / 轉蛋券：純 CSS（不用圖檔）
export default function CoinBadge({ amount, kind = "points", size = "md" }: Props) {
  const s = sizes[size];
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`${s.box} inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-sun to-tale leading-none shadow-sm`}>
        {kind === "points" ? "🍁" : "🎟"}
      </span>
      <span className={`font-extrabold text-ink ${s.text}`}>{amount}</span>
    </span>
  );
}
