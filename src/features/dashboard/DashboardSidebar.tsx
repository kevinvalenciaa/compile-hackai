"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/lib/utils";
import Image from "next/image";
import { Layers, Settings, PanelLeft, LogOut } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Avatar, AvatarFallback } from "@/shared/components/ui/avatar";
import { Separator } from "@/shared/components/ui/separator";
import { useAuth } from "@/shared/hooks/useAuth";

export function DashboardSidebar() {
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const { user, signOut } = useAuth();

  const initials =
    user?.user_metadata?.full_name
      ?.split(" ")
      .map((n: string) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) ||
    user?.email?.[0]?.toUpperCase() ||
    "U";

  return (
    <aside
      className={cn(
        "h-screen flex flex-col border-r border-sidebar-border bg-sidebar transition-all duration-300 overflow-hidden",
        isCollapsed ? "w-16" : "w-64",
      )}
    >
      {/* Logo & Toggle */}
      <div
        className={cn(
          "flex items-center px-4 py-6 mb-2 shrink-0",
          isCollapsed ? "justify-center" : "justify-between",
        )}
      >
        {!isCollapsed && (
          <div className="flex items-center gap-2.5">
            {/* Using a simple div or just text if Image fails, but keeping Image for now */}
            {/* Assuming logo is white/suitable for dark mode */}
            <Image
              src="/compile-logo-white.svg"
              alt="Compile Logo"
              width={22}
              height={22}
              className="shrink-0 opacity-90"
            />
            <h1 className="text-xl font-bold tracking-tight text-sidebar-foreground">
              compile.
            </h1>
          </div>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-sidebar-foreground/50 hover:text-sidebar-foreground hover:bg-sidebar-accent"
          onClick={() => setIsCollapsed(!isCollapsed)}
        >
          <PanelLeft className="h-4 w-4" />
        </Button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 space-y-1 overflow-auto min-h-0">
        <Link
          href="/dashboard"
          className={cn(
            "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors group",
            pathname === "/dashboard"
              ? "bg-sidebar-accent text-sidebar-foreground"
              : "text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent/50",
            isCollapsed && "justify-center px-2",
          )}
          title={isCollapsed ? "Projects" : undefined}
        >
          <Layers
            className={cn(
              "h-4 w-4 shrink-0 transition-colors",
              pathname === "/dashboard"
                ? "text-sidebar-foreground"
                : "text-sidebar-foreground/50 group-hover:text-sidebar-foreground",
            )}
          />
          {!isCollapsed && <span>Projects</span>}
        </Link>
      </nav>

      {/* Bottom section */}
      <div className="p-4 space-y-2 shrink-0 mt-auto">
        <Link
          href="/dashboard/settings"
          className={cn(
            "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors group",
            pathname === "/dashboard/settings"
              ? "bg-sidebar-accent text-sidebar-foreground"
              : "text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent/50",
            isCollapsed && "justify-center px-2",
          )}
          title={isCollapsed ? "Settings" : undefined}
        >
          <Settings className="h-4 w-4 shrink-0 transition-colors text-sidebar-foreground/50 group-hover:text-sidebar-foreground" />
          {!isCollapsed && <span>Settings</span>}
        </Link>

        <Separator />

        {/* User section */}
        <div
          className={cn(
            "flex items-center gap-3 px-3 py-2",
            isCollapsed && "justify-center px-2",
          )}
        >
          <Avatar className="h-8 w-8 shrink-0">
            <AvatarFallback className="bg-primary text-primary-foreground text-xs">
              {initials}
            </AvatarFallback>
          </Avatar>
          {!isCollapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">
                {user?.user_metadata?.full_name || "User"}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {user?.email}
              </p>
            </div>
          )}
        </div>

        <button
          onClick={() => signOut()}
          className={cn(
            "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors w-full",
            "text-muted-foreground hover:bg-destructive/10 hover:text-destructive",
            isCollapsed && "justify-center px-2",
          )}
          title={isCollapsed ? "Sign out" : undefined}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!isCollapsed && <span>Sign out</span>}
        </button>
      </div>
    </aside>
  );
}
