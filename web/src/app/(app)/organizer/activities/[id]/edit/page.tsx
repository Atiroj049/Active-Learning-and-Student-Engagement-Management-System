"use client";

import { useParams } from "next/navigation";
import { ActivityForm } from "@/components/activity-form";

export default function EditActivityPage() {
  return <ActivityForm id={useParams<{ id: string }>().id} />;
}
