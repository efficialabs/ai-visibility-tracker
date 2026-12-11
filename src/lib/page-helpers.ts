import { notFound } from "next/navigation";
import { getClient } from "./repo";

export async function loadClient(params: Promise<{ slug: string }>) {
  const { slug } = await params;
  const client = getClient(slug);
  if (!client) notFound();
  return client;
}

export type SP = Promise<Record<string, string | undefined>>;
