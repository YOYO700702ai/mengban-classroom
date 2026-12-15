import { useState } from "react";
import PageShell from "../../components/PageShell";
import PetShowcase from "../../components/PetShowcase";
import { assets } from "../../lib/assets";

// 展示台效果預覽頁（開發用，不在選單上）：/student/petdemo
// 把測試寵物圖放到 app/public/assets/pets/pet_test.png 就會顯示；沒有圖時先用佔位蛋看動態。
const colors = [
  { label: "銀蛋", color: "#aab4c2" },
  { label: "金蛋", color: "#f0b429" },
  { label: "彩虹蛋", color: "#a855f7" },
];

export default function PetDemo() {
  const [c, setC] = useState(colors[0]);
  const [size, setSize] = useState(300);

  return (
    <PageShell title="寵物展示台預覽（開發用）">
      <div className="mx-auto flex max-w-lg flex-col items-center gap-5 rounded-3xl bg-white/70 p-8 shadow-sm">
        <PetShowcase src={assets.pets.art["章魚燒章魚"]} name="測試寵物" color={c.color} size={size} />

        <div className="flex gap-2">
          {colors.map((x) => (
            <button
              key={x.label}
              onClick={() => setC(x)}
              className={`rounded-full border-2 px-3 py-1 text-sm font-bold ${c.label === x.label ? "text-white" : "bg-white text-ink"}`}
              style={c.label === x.label ? { background: x.color, borderColor: x.color } : { borderColor: x.color }}
            >
              {x.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-ink/60">
          大小
          <input type="range" min={180} max={420} value={size} onChange={(e) => setSize(Number(e.target.value))} />
        </label>
        <p className="text-center text-xs text-ink/45">
          測試圖路徑：app/public/assets/pets/pet_test.png（去背 PNG）。放入後重整就會取代佔位蛋。
        </p>
      </div>
    </PageShell>
  );
}
