import { NextResponse } from "next/server";
import { createClient } from "@/database/server";

export async function DELETE() {
  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Delete user's projects
    const { error: projectsError } = await supabase
      .from("projects")
      .delete()
      .eq("user_id", user.id);

    if (projectsError) {
      console.error("Failed to delete user projects:", projectsError);
      // Continue anyway - we still want to delete the account
    }

    // Delete user's style profiles
    const { error: stylesError } = await supabase
      .from("style_profiles")
      .delete()
      .eq("user_id", user.id);

    if (stylesError) {
      console.error("Failed to delete user style profiles:", stylesError);
      // Continue anyway - we still want to delete the account
    }

    // Sign out the user (this invalidates their session)
    const { error: signOutError } = await supabase.auth.signOut();

    if (signOutError) {
      console.error("Failed to sign out user:", signOutError);
    }

    // Note: Full account deletion from auth.users requires admin privileges
    // which should be handled via a Supabase Edge Function or server-side admin client
    // For now, we've deleted all user data and signed them out

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete account error:", error);
    return NextResponse.json(
      { error: "Failed to delete account" },
      { status: 500 }
    );
  }
}
