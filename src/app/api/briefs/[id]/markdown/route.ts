import { briefMarkdown } from "@/lib/export/markdown";
import { getBrief, getClient } from "@/lib/repo";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const brief = getBrief(id);
  if (!brief) return new Response("Not found", { status: 404 });
  const client = getClient(brief.clientId)!;
  return new Response(briefMarkdown(id), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${client.slug}-brief-${brief.id}.md"`,
    },
  });
}
