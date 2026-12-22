"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAccount } from "@/components/app-shell";

// Each role starts on its own main page
export default function Home() {
  const account = useAccount();
  const router = useRouter();
  useEffect(() => {
    router.replace(account.role === "organizer" ? "/organizer/activities" : "/activities");
  }, [account, router]);
  return null;
}
