import { useState } from "react";

interface Props {
  src?: string; // 去背寵物圖；載入完成後才淡入
  name: string;
  color: string; // 稀有度色（光環/光柱用）
  size?: number; // 整體寬度 px
}

// 懸浮公仔展示台：寵物緩緩上下漂浮在圓形平台上，
// 底下影子跟著縮放、平台有稀有度色光環與旋轉光暈、四周星星閃爍。
export default function PetShowcase({ src, name, color, size = 260 }: Props) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = Boolean(src && failedSrc === src);
  const petSize = size * 0.72;
  const platformW = size * 0.82;
  const platformH = platformW * 0.3;

  const sparkles = [
    { left: "8%", top: "18%", delay: "0s", s: 10 },
    { left: "86%", top: "12%", delay: "0.7s", s: 8 },
    { left: "78%", top: "48%", delay: "1.4s", s: 12 },
    { left: "12%", top: "55%", delay: "2.1s", s: 8 },
    { left: "50%", top: "4%", delay: "1s", s: 9 },
  ];

  return (
    <div className="relative mx-auto select-none" style={{ width: size, height: size * 1.12 }}>
      {/* 光柱：從平台往上的稀有度色光 */}
      <div
        className="absolute left-1/2 -translate-x-1/2 rounded-full blur-md"
        style={{
          bottom: platformH * 0.55,
          width: platformW * 0.62,
          height: size * 0.88,
          background: `linear-gradient(to top, ${color}55, ${color}18 55%, transparent)`,
        }}
      />

      {/* 星星粒子 */}
      {sparkles.map((sp, i) => (
        <span
          key={i}
          className="absolute"
          style={{
            left: sp.left,
            top: sp.top,
            fontSize: sp.s,
            color,
            animation: `sparkle-twinkle 2.4s ease-in-out ${sp.delay} infinite`,
          }}
        >
          ✦
        </span>
      ))}

      {/* 寵物本體：漂浮動畫 */}
      <div
        className="absolute left-1/2 -translate-x-1/2"
        style={{ bottom: platformH * 0.9, width: petSize, height: petSize, animation: "pet-float 3.2s ease-in-out infinite" }}
      >
        {src && !failed && (
          <img
            src={src}
            alt={name}
            draggable={false}
            onError={() => setFailedSrc(src)}
            className="h-full w-full object-contain opacity-100 drop-shadow-[0_6px_14px_rgba(80,50,10,.25)]"
          />
        )}
        {(!src || failed) && (
          <div className="flex h-full w-full items-center justify-center text-7xl" aria-label={`${name} 圖片載入失敗`}>
            🐾
          </div>
        )}
      </div>

      {/* 影子：投在平台上，跟著漂浮縮放 */}
      <div
        className="absolute left-1/2 rounded-[50%] bg-black blur-[6px]"
        style={{
          bottom: platformH * 0.62,
          width: petSize * 0.55,
          height: petSize * 0.13,
          animation: "pet-shadow 3.2s ease-in-out infinite",
        }}
      />

      {/* 發光魔法圓盤平台 */}
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2" style={{ width: platformW, height: platformH }}>
        {/* 外圈擴散光 */}
        <div className="absolute inset-0 rounded-[50%] blur-lg" style={{ background: `${color}45` }} />
        {/* 光環 */}
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[50%]"
          style={{
            width: "94%",
            height: "82%",
            border: `3px solid ${color}`,
            boxShadow: `0 0 16px ${color}, 0 0 34px ${color}66, inset 0 0 14px ${color}55`,
          }}
        />
        {/* 內圈光池 */}
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[50%]"
          style={{
            width: "72%",
            height: "58%",
            background: `radial-gradient(ellipse at center, #ffffffee 0%, ${color}55 55%, transparent 78%)`,
          }}
        />
      </div>
    </div>
  );
}
