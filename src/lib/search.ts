import { Client } from "@elastic/elasticsearch";
import { env } from "@/lib/env";

const client = env.ELASTICSEARCH_NODE
  ? new Client({ node: env.ELASTICSEARCH_NODE, auth: env.ELASTICSEARCH_API_KEY ? { apiKey: env.ELASTICSEARCH_API_KEY } : undefined })
  : null;

export async function indexDelivery(document: Record<string, unknown>) {
  if (!client) return;
  await client.index({ index: "email-deliveries", id: String(document.id), document });
}
