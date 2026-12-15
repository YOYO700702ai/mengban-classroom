import PageShell from "../../components/PageShell";
import ClassmateShowcase from "../../components/ClassmateShowcase";
import { useStore } from "../../lib/store";

export default function Ranking() {
  const classmates = useStore((s) => s.classmates);

  return (
    <PageShell title="班級萌伴展示牆" wide>
      <ClassmateShowcase classmates={classmates} />
    </PageShell>
  );
}
