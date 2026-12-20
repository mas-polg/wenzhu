"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import PropertyDetail from "../properties/[id]/property-detail";

function SharedProperty() {
  const query = useSearchParams();
  return <PropertyDetail id={query.get("id") ?? ""} />;
}

export default function PropertyPage() {
  return <Suspense fallback={null}><SharedProperty /></Suspense>;
}
