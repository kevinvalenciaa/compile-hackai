import { IS_MOCK_MODE } from "@/config/data";
import { createClient } from "@/database/server";
import { redirect } from "next/navigation";
import { SettingsContent } from "@/features/dashboard/SettingsContent";

export default async function SettingsPage() {
  if (!IS_MOCK_MODE) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      redirect("/login");
    }
  }

  return (
    <div className="h-full w-full">
      <div className="p-8 max-w-[800px] mx-auto">
        <div className="mb-10">
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            Settings
          </h2>
          <p className="text-muted-foreground text-sm mt-1">
            Manage your account settings
          </p>
        </div>

        <SettingsContent />
      </div>
    </div>
  );
}
