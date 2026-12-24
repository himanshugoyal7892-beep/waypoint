import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StepForm } from "@/components/forms/step-form";
import { PageHeader } from "@/components/layout";
import { loadOr404 } from "@/lib/page-data";
import { siteOrigin, tipOf } from "@/lib/tip";
import { requirePageUser } from "@/server/auth";
import { getTour } from "@/server/services/tours";

export const metadata: Metadata = { title: "Add step" };

export default async function NewStepPage({
  params,
}: {
  params: Promise<{ projectId: string; tourId: string }>;
}) {
  const { projectId, tourId } = await params;
  const user = await requirePageUser();
  const tour = await loadOr404(() => getTour(user.id, tourId));
  if (tour.projectId !== projectId) notFound();
  const tourHref = `/dashboard/projects/${projectId}/tours/${tourId}`;
  const last = tour.steps.at(-1);
  const nextOrder = tour.steps.length + 1;

  return (
    <div>
      <PageHeader
        title={`Add step ${nextOrder}`}
        description={`To “${tour.name}”`}
        breadcrumbs={[
          { href: `/dashboard/projects/${projectId}/tours`, label: "Tours" },
          { href: tourHref, label: tour.name },
        ]}
      />
      <StepForm
        mode="create"
        tourId={tourId}
        backHref={tourHref}
        preview={{
          tip: tipOf(tour.project),
          brand: tour.project.themeColor,
          origin: siteOrigin(tour.project.allowedOrigins),
          total: tour.steps.length + 1,
        }}
        maxOrder={nextOrder}
        tour={{ kind: tour.kind, abTest: tour.abTest }}
        initial={{
          stepOrder: nextOrder,
          // New steps usually continue on the same page as the previous one.
          pageUrl: last?.pageUrl ?? (tour.startUrl.includes("*") ? "/" : tour.startUrl),
          // Banners sit on the page itself, not on one element.
          cssSelector: tour.kind === "BANNER" ? "body" : "",
          title: "",
          description: "",
          placement: "AUTO",
          nextButtonLabel: "Next",
          backButtonLabel: "Back",
          allowSkip: true,
          advanceOnClick: false,
          device: "ANY",
          titleB: "",
          descriptionB: "",
          titleAr: "",
          descriptionAr: "",
          linkUrl: "",
        }}
      />
    </div>
  );
}
