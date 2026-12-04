import { FamilyHeader } from "@/components/FamilyHeader";
import { requireFamily } from "@/lib/session";

export default async function FamilyLayout({ children }: LayoutProps<"/">) {
  const family = await requireFamily();
  return (
    <>
      <FamilyHeader family={family} />
      {children}
    </>
  );
}
