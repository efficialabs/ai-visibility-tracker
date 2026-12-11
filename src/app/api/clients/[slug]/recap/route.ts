import { recapMarkdown } from "@/lib/export/markdown";
import { getClient } from "@/lib/repo";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const client = getClient(slug);
  if (!client) return new Response("Not found", { status: 404 });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(recapMarkdown(client.id), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${client.slug}-recap-${date}.md"`,
    },
  });
}
