"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { IS_MOCK_MODE } from "@/config/data";
import { Button } from "@/shared/components/ui/button";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shared/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { LogOut, Settings, User as UserIcon } from "lucide-react";
import { toast } from "sonner";

// Support both Supabase User and mock user
interface MockUser {
  id: string;
  email: string;
  full_name: string;
  avatar_url?: string;
}

interface DashboardHeaderProps {
  user:
    | MockUser
    | {
        email?: string | null;
        user_metadata?: {
          full_name?: string;
          avatar_url?: string;
        };
      };
}

export function DashboardHeader({ user }: DashboardHeaderProps) {
  const router = useRouter();
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Extract user info regardless of type
  const email = "email" in user ? user.email : null;
  const fullName =
    "full_name" in user
      ? user.full_name
      : (user as { user_metadata?: { full_name?: string } }).user_metadata
          ?.full_name;
  const avatarUrl =
    "avatar_url" in user
      ? user.avatar_url
      : (user as { user_metadata?: { avatar_url?: string } }).user_metadata
          ?.avatar_url;

  const handleLogout = async () => {
    if (IS_MOCK_MODE) {
      toast.success("Logged out (mock mode)");
      router.push("/login");
      return;
    }

    const { createClient } = await import("@/database/client");
    const supabase = createClient();
    const { error } = await supabase.auth.signOut();

    if (error) {
      toast.error("Failed to log out");
      return;
    }

    router.push("/login");
    router.refresh();
  };

  const initials =
    fullName
      ?.split(" ")
      .map((n: string) => n[0])
      .join("")
      .toUpperCase() ||
    email?.[0].toUpperCase() ||
    "?";

  return (
    <header className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto flex h-16 items-center justify-between px-4">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <Image
              src="/compile-logo-white.svg"
              alt="Compile Logo"
              width={26}
              height={26}
              className="shrink-0"
            />
            <h1 className="text-xl font-bold tracking-tight">compile.</h1>
          </div>
        </div>

        {isMounted ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="relative h-9 w-9 rounded-full">
                <Avatar className="h-9 w-9">
                  <AvatarImage src={avatarUrl} alt={fullName || "User"} />
                  <AvatarFallback>{initials}</AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-56" align="end">
              <DropdownMenuLabel>
                <div className="flex flex-col space-y-1">
                  <p className="text-sm font-medium leading-none">
                    {fullName || "User"}
                  </p>
                  <p className="text-xs leading-none text-muted-foreground">
                    {email}
                  </p>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled>
                <UserIcon className="mr-2 h-4 w-4" />
                Profile
              </DropdownMenuItem>
              <DropdownMenuItem disabled>
                <Settings className="mr-2 h-4 w-4" />
                Settings
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleLogout}>
                <LogOut className="mr-2 h-4 w-4" />
                Log out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Button variant="ghost" className="relative h-9 w-9 rounded-full">
            <Avatar className="h-9 w-9">
              <AvatarImage src={avatarUrl} alt={fullName || "User"} />
              <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
          </Button>
        )}
      </div>
    </header>
  );
}
