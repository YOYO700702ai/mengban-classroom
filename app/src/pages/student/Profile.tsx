import { useNavigate } from "react-router-dom";
import PageShell from "../../components/PageShell";
import PicSlot from "../../components/PicSlot";
import CollectionBadgeShelf from "../../components/CollectionBadgeShelf";
import { useStore } from "../../lib/store";
import { assets } from "../../lib/assets";
import { getPetDisplayName } from "../../lib/catalog";

export default function Profile() {
  const nav = useNavigate();
  const me = useStore((s) => s.me!);
  const pets = useStore((s) => s.pets);
  const rep = pets.find((p) => p.isRepresentative);

  return (
    <PageShell title="個人頁面" wide>
      <div className="grid gap-5 lg:grid-cols-[minmax(260px,.7fr)_minmax(0,1.3fr)]">
        {/* 左：代表寵物 */}
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-ink/10 bg-white p-6 shadow-sm">
          <PicSlot label="代表寵物圖" w={220} h={220} src={rep ? assets.pets.art[rep.name] : undefined} />
          <p className="text-lg font-bold text-ink">{rep ? getPetDisplayName(rep.name) : <span className="text-ink/50">尚無代表寵物</span>}</p>
          <div className="rounded-xl border-2 border-tale/40 bg-sun/15 px-6 py-2 text-center">
            <span className="text-xl font-black text-board">{me.name}</span>
            <span className="ml-2 text-sm text-ink/50">座號 {me.seat}</span>
          </div>
          <button onClick={() => nav(rep ? "/student/pets" : "/student/gacha")} className="rounded-xl bg-teal px-4 py-2 font-bold text-white shadow hover:bg-teal/90">
            {rep ? "更換代表寵物" : "去轉蛋抽寵物"}
          </button>
        </div>

        <CollectionBadgeShelf ownedPets={pets} />
      </div>
    </PageShell>
  );
}
