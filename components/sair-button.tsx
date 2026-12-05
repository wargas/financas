"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth-client";

export function SairButton() {
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      title="Sair"
      aria-label="Sair"
      onClick={async () => {
        await signOut();
        router.push("/login");
        router.refresh();
      }}
    >
      <LogOut />
    </Button>
  );
}
