import { useState } from "react";
import PetShowcase from "./PetShowcase";
import { assets } from "../lib/assets";
import type { Rarity } from "../lib/assets";
import { getPetDisplayName } from "../lib/catalog";

interface Props {
  name: string;
  rarity: Rarity;
  src?: string;
  onClose: () => void;
}

// 稀有度主題：背景漸層、蛋色、光色
const themes: Record<Rarity, { label: string; color: string; bg: string; egg: string }> = {
  n: {
    label: "銀蛋",
    color: "#c7d2e0",
    bg: "radial-gradient(circle at 50% 42%, #aab4c266 0%, #232a3d 60%, #12172a 100%)",
    egg: "linear-gradient(135deg, #f6f9fc 0%, #c3ccd9 55%, #8f9bad 100%)",
  },
  r: {
    label: "金蛋",
    color: "#f6c445",
    bg: "radial-gradient(circle at 50% 42%, #f0b42966 0%, #2e2138 60%, #170f22 100%)",
    egg: "linear-gradient(135deg, #fff3c9 0%, #f4c95d 55%, #c98a1b 100%)",
  },
  sr: {
    label: "彩虹蛋",
    color: "#c084fc",
    bg: "radial-gradient(circle at 50% 42%, #a855f766 0%, #241436 60%, #120a1e 100%)",
    egg: "linear-gradient(135deg, #ffd1dc 0%, #ffe9a8 30%, #b8f0c8 55%, #a8d8ff 75%, #d9b8ff 100%)",
  },
  ssr: {
    label: "彩虹蛋",
    color: "#c084fc",
    bg: "radial-gradient(circle at 50% 42%, #a855f766 0%, #241436 60%, #120a1e 100%)",
    egg: "linear-gradient(135deg, #ffd1dc 0%, #ffe9a8 30%, #b8f0c8 55%, #a8d8ff 75%, #d9b8ff 100%)",
  },
};

type Phase = "charge" | "reveal";

// 全螢幕抽卡揭曉：蛋會持續搖晃，直到學生點擊後才顯示寵物。
export default function GachaReveal({ name, rarity, src, onClose }: Props) {
  const t = themes[rarity];
  const displayName = getPetDisplayName(name);
  const [phase, setPhase] = useState<Phase>("charge");

  const sparkles = [
    { left: "22%", top: "24%", delay: "0s", s: 16 },
    { left: "76%", top: "18%", delay: "0.5s", s: 13 },
    { left: "82%", top: "58%", delay: "1.1s", s: 18 },
    { left: "16%", top: "64%", delay: "1.6s", s: 12 },
    { left: "60%", top: "10%", delay: "0.8s", s: 12 },
    { left: "38%", top: "74%", delay: "0.3s", s: 14 },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden"
      style={{ background: t.bg }}
      onClick={() => phase === "charge" && setPhase("reveal")}
    >
      {/* 旋轉光芒（放射線） */}
      {phase === "reveal" && (
        <div
          className="pointer-events-none absolute left-1/2 top-1/2"
          style={{
            width: "160vmax",
            height: "160vmax",
            background: `repeating-conic-gradient(from 0deg, ${t.color}22 0deg 9deg, transparent 9deg 28deg)`,
            borderRadius: "50%",
            WebkitMaskImage: "radial-gradient(circle, black 0%, transparent 60%)",
            maskImage: "radial-gradient(circle, black 0%, transparent 60%)",
            animation: "rays-spin 30s linear infinite",
            transform: "translate(-50%, -50%)",
          }}
        />
      )}

      {/* 星星 */}
      {sparkles.map((sp, i) => (
        <span
          key={i}
          className="pointer-events-none absolute"
          style={{ left: sp.left, top: sp.top, fontSize: sp.s, color: t.color, animation: `sparkle-twinkle 2.2s ease-in-out ${sp.delay} infinite` }}
        >
          ✦
        </span>
      ))}

      {/* ===== 蓄力：搖晃的蛋 ===== */}
      {phase === "charge" && (
        <div className="relative flex flex-col items-center">
          {/* 蛋後方脈動光暈 */}
          <div
            className="absolute left-1/2 top-1/2 h-64 w-64 rounded-full blur-2xl"
            style={{ background: t.color, animation: "glow-pulse 0.9s ease-in-out infinite" }}
          />
          {/* 蛋（Codex 手繪三色蛋） */}
          <img
            src={assets.eggs[rarity]}
            alt=""
            draggable={false}
            className="relative select-none"
            style={{
              width: 170,
              height: 212,
              objectFit: "contain",
              filter: `drop-shadow(0 0 26px ${t.color}aa) drop-shadow(0 0 60px ${t.color}55)`,
              animation: "egg-rock 0.5s ease-in-out infinite",
            }}
          />
          <p className="relative mt-10 text-lg font-black tracking-[0.4em] text-white/85">？？？</p>
          <p className="relative mt-2 text-xs text-white/40">點一下揭曉</p>
        </div>
      )}

      {/* ===== 揭曉：寵物現身 ===== */}
      {phase === "reveal" && (
        <div className="relative flex flex-col items-center" style={{ animation: "pop-in 0.55s cubic-bezier(.2,1.4,.4,1) both" }}>
          <span
            className="mb-1 rounded-full px-5 py-1 text-base font-black tracking-[0.3em] text-white shadow-lg"
            style={{ background: `${t.color}cc`, textShadow: "0 1px 2px rgba(0,0,0,.3)", animation: "rise-in 0.5s ease-out 0.15s both" }}
          >
            {t.label}
          </span>
          <PetShowcase src={src} name={displayName} color={t.color} size={320} />
          <p className="mt-3 text-3xl font-black text-white drop-shadow-[0_2px_6px_rgba(0,0,0,.45)]" style={{ animation: "rise-in 0.5s ease-out 0.3s both" }}>
            {displayName}
          </p>
          <p className="mt-1 text-sm font-bold tracking-widest text-white/60" style={{ animation: "rise-in 0.5s ease-out 0.4s both" }}>
            ✨ 恭喜獲得新夥伴！
          </p>
          <button
            onClick={onClose}
            className="mt-6 rounded-2xl px-12 py-3 text-lg font-black text-white shadow-xl transition hover:brightness-110"
            style={{ background: `linear-gradient(135deg, ${t.color}, ${t.color}99)`, animation: "rise-in 0.5s ease-out 0.55s both" }}
          >
            收下！
          </button>
        </div>
      )}
    </div>
  );
}
