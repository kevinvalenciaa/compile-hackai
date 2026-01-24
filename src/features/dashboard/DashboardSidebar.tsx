"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/lib/utils";
import Image from "next/image";
import { Layers, Settings, PanelLeft } from "lucide-react";
import { Button } from "@/shared/components/ui/button";

export function DashboardSidebar() {
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);

  return (
    <aside
      className={cn(
        "h-screen flex flex-col border-r border-sidebar-border bg-sidebar transition-all duration-300",
        isCollapsed ? "w-16" : "w-64",
      )}
    >
      {/* Logo & Toggle */}
      <div
        className={cn(
          "flex items-center px-4 py-6 mb-2",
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
            <h1 className="text-base font-bold tracking-tight text-sidebar-foreground">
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
      <nav className="flex-1 px-3 space-y-1">
        <Link
          href="/dashboard"
          className={cn(
            "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-all duration-200 group",
            pathname === "/dashboard"
              ? "bg-sidebar-accent text-sidebar-primary-foreground font-medium shadow-sm ring-1 ring-sidebar-border/50"
              : "text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent/50",
            isCollapsed && "justify-center px-2",
          )}
          title={isCollapsed ? "Projects" : undefined}
        >
          <Layers
            className={cn(
              "h-4 w-4 shrink-0 transition-colors",
              pathname === "/dashboard"
                ? "text-sidebar-primary-foreground"
                : "text-sidebar-foreground/50 group-hover:text-sidebar-foreground",
            )}
          />
          {!isCollapsed && <span>Projects</span>}
        </Link>
      </nav>

      {/* Bottom section */}
      <div className="p-3 mt-auto border-t border-sidebar-border/50">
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
      </div>
    </aside>
  );
}
