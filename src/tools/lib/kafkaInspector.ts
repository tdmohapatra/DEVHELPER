export interface KafkaPartitionInfo {
  partition: number;
  leader: number;
  replicas: number[];
  isr: number[];
  highWatermark: number;
}

export interface KafkaTopicSummary {
  name: string;
  partitions: KafkaPartitionInfo[];
  cleanupPolicy: "delete" | "compact";
  retentionMs: number;
}

export interface KafkaConsumerGroupLag {
  groupId: string;
  topic: string;
  partition: number;
  currentOffset: number;
  logEndOffset: number;
  lag: number;
  state: "Stable" | "Rebalancing" | "Empty";
}

export interface KafkaRecordItem {
  id: string;
  topic: string;
  partition: number;
  offset: number;
  timestamp: number;
  key: string;
  format: "json" | "avro" | "string";
  headers: Record<string, string>;
  value: string;
}

export const SAMPLE_KAFKA_TOPICS: KafkaTopicSummary[] = [
  {
    name: "orders.events.v1",
    cleanupPolicy: "delete",
    retentionMs: 604800000,
    partitions: [
      { partition: 0, leader: 1, replicas: [1, 2], isr: [1, 2], highWatermark: 14820 },
      { partition: 1, leader: 2, replicas: [2, 3], isr: [2, 3], highWatermark: 14790 },
      { partition: 2, leader: 3, replicas: [3, 1], isr: [3, 1], highWatermark: 14805 },
    ],
  },
  {
    name: "fhir.patient.updates",
    cleanupPolicy: "compact",
    retentionMs: 2592000000,
    partitions: [
      { partition: 0, leader: 1, replicas: [1, 2], isr: [1, 2], highWatermark: 4120 },
      { partition: 1, leader: 2, replicas: [2, 1], isr: [2, 1], highWatermark: 4118 },
    ],
  },
  {
    name: "payments.dlq",
    cleanupPolicy: "delete",
    retentionMs: 1209600000,
    partitions: [{ partition: 0, leader: 1, replicas: [1], isr: [1], highWatermark: 19 }],
  },
];

export const SAMPLE_CONSUMER_LAGS: KafkaConsumerGroupLag[] = [
  { groupId: "billing-worker", topic: "orders.events.v1", partition: 0, currentOffset: 14815, logEndOffset: 14820, lag: 5, state: "Stable" },
  { groupId: "billing-worker", topic: "orders.events.v1", partition: 1, currentOffset: 14740, logEndOffset: 14790, lag: 50, state: "Stable" },
  { groupId: "analytics-etl", topic: "orders.events.v1", partition: 2, currentOffset: 14200, logEndOffset: 14805, lag: 605, state: "Rebalancing" },
  { groupId: "ehr-sync-cg", topic: "fhir.patient.updates", partition: 0, currentOffset: 4120, logEndOffset: 4120, lag: 0, state: "Stable" },
];

export function computeTotalConsumerLag(lags: KafkaConsumerGroupLag[], groupId?: string): number {
  return lags
    .filter((l) => !groupId || l.groupId === groupId)
    .reduce((sum, l) => sum + Math.max(0, l.logEndOffset - l.currentOffset), 0);
}

export function filterKafkaRecords(records: KafkaRecordItem[], search: string, partitionFilter: number | "all"): KafkaRecordItem[] {
  const q = search.trim().toLowerCase();
  return records.filter((r) => {
    if (partitionFilter !== "all" && r.partition !== partitionFilter) return false;
    if (!q) return true;
    return (
      r.key.toLowerCase().includes(q) ||
      r.value.toLowerCase().includes(q) ||
      Object.entries(r.headers).some(([k, v]) => `${k}:${v}`.toLowerCase().includes(q))
    );
  });
}
