// ─────────────────────────────────────────────────────────────────────────────
// Elasticsearch Client Configuration
// ─────────────────────────────────────────────────────────────────────────────

import { Client } from "@elastic/elasticsearch";
import { env } from "./env";
import { logger } from "../lib/logger";

export const esClient = new Client({
  node: env.ELASTICSEARCH_URL,
});

/**
 * Initialize the Elasticsearch "emails" index with proper mappings.
 * Called once at server startup. Uses PUT with `ignore: [400]` so it's
 * idempotent — safe to call on every restart.
 */
export async function initializeElasticsearchIndex(): Promise<void> {
  try {
    const indexExists = await esClient.indices.exists({ index: "emails" });

    if (!indexExists) {
      await esClient.indices.create({
        index: "emails",
        body: {
          mappings: {
            properties: {
              campaign_id: { type: "keyword" },
              sender_id: { type: "keyword" },
              user_id: { type: "keyword" },
              recipient_email: { type: "keyword" },
              recipient_name: { type: "text" },
              subject: { type: "text", analyzer: "standard" },
              body: { type: "text", analyzer: "standard" },
              sender_email: { type: "keyword" },
              status: { type: "keyword" },
              sent_at: { type: "date" },
              created_at: { type: "date" },
              indexed_at: { type: "date" },
            },
          },
          settings: {
            number_of_shards: 1,
            number_of_replicas: 0, // Single node, no replicas needed
          },
        },
      });

      logger.info("Created Elasticsearch 'emails' index");
    } else {
      logger.info("Elasticsearch 'emails' index already exists");
    }
  } catch (error) {
    logger.error({ error }, "Failed to initialize Elasticsearch index");
    // Don't crash the server — ES is a search optimization, not critical path
  }
}
