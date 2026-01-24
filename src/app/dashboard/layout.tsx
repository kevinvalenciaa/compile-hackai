import { redirect } from "next/navigation";
import { DashboardSidebar } from "@/features/dashboard/DashboardSidebar";
import { IS_MOCK_MODE } from "@/config/data";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!IS_MOCK_MODE) {
    // Real mode - check auth with Supabase
    const { createClient } = await import("@/database/server");
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      redirect("/login");
    }
  }

  return (
    <div className="flex h-screen bg-background text-foreground overflow-hidden">
      <DashboardSidebar />
      <main className="flex-1 overflow-auto">{children}</main>
    </div>
  );
}
