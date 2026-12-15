import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

// 固定設計尺寸的「舞台」：整頁大圖當底，整體等比縮放置中。
// 動態文字用設計座標(px)絕對定位疊上去，所以框與字永遠對齊。
export default function Stage({ w, h, src, children }: { w: number; h: number; src: string; children: ReactNode }) {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / w, window.innerHeight / h));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [w, h]);

  return (
    <div className="fixed inset-0 flex items-center justify-center overflow-hidden">
      {/* 模糊同圖當底，填滿畫面、消除生硬黑邊 */}
      <div
        className="absolute inset-0"
        style={{ backgroundImage: `url(${src})`, backgroundSize: "cover", backgroundPosition: "center", filter: "blur(28px) brightness(0.85)", transform: "scale(1.12)" }}
      />
      {/* 清晰登入圖（等比縮放、完整不裁切）。shrink-0 防止 flex 把它橫向壓扁 */}
      <div
        className="relative shrink-0 shadow-2xl"
        style={{
          width: w,
          height: h,
          transform: `scale(${scale})`,
          transformOrigin: "center",
          backgroundImage: `url(${src})`,
          backgroundSize: "100% 100%",
        }}
      >
        {children}
      </div>
    </div>
  );
}

// 在舞台上以設計座標放東西的格子（文字會置中對齊在框內）
export function Field({
  x,
  y,
  w,
  h,
  className = "",
  style,
  children,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: h, ...style }} className={`flex items-center justify-center text-center ${className}`}>
      {children}
    </div>
  );
}
