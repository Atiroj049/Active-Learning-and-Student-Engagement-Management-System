"use client";

import { useRouter } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function LoginPage() {
  const router = useRouter();
  return (
    <main className="flex flex-1 items-center justify-center bg-muted p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>เข้าสู่ระบบ</CardTitle>
          <CardDescription>ระบบบริหารกิจกรรมการเรียนรู้เชิงรุก (P5)</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm onDone={() => router.replace("/")} />
        </CardContent>
      </Card>
    </main>
  );
}
