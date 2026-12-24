import { Eye } from "lucide-react";
import { loadOr404 } from "@/lib/page-data";
import { requirePageUser } from "@/server/auth";
import { projectRole } from "@/server/members/service";
import { ownProject } from "@/server/ownership";

// Section navigation for a project lives in the sidebar (Overview / Install / Tours).
export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const user = await requirePageUser();
  await loadOr404(() => ownProject(user.id, projectId, "view"));
  const role = await projectRole(user.id, projectId);
  return (
    <>
      {role === "VIEWER" && (
        <p className="mb-6 flex items-center gap-2 rounded-lg border border-border bg-muted px-4 py-2.5 text-sm text-muted-foreground">
          <Eye className="size-4" aria-hidden /> View only: you can see this project&apos;s tours
          and analytics. Ask the owner for edit access to change anything.
        </p>
      )}
      {children}
    </>
  );
}
