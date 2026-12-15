import CollectionBook from "../../components/CollectionBook";
import PageShell from "../../components/PageShell";
import { useStore, store } from "../../lib/store";

export default function Pets() {
  const myPets = useStore((s) => s.pets);

  return (
    <PageShell title="五大萌伴圖鑑" wide>
      <CollectionBook pets={myPets} onSetRepresentative={(petId) => store.setRepresentative(petId)} />
    </PageShell>
  );
}
