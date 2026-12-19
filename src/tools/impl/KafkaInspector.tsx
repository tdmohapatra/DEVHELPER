import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Send, Search } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { AddToDebug } from "@/components/AddToDebug";
import { usePlatformStore } from "@/stores/usePlatformStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { executeRequest } from "@/lib/http";
import {
  computeTotalConsumerLag,
  filterKafkaRecords,
  SAMPLE_CONSUMER_LAGS,
  SAMPLE_KAFKA_TOPICS,
  type KafkaRecordItem,
  type KafkaTopicSummary,
} from "@/tools/lib/kafkaInspector";

export function KafkaInspector() {
  const [restProxyUrl, setRestProxyUrl] = useState("http://localhost:8082");
  const [connectionMode, setConnectionMode] = useState<"sample" | "live">("sample");
  const [topics, setTopics] = useState<KafkaTopicSummary[]>(SAMPLE_KAFKA_TOPICS);
  const [selectedTopic, setSelectedTopic] = useState(SAMPLE_KAFKA_TOPICS[0].name);
  const [lags] = useState(SAMPLE_CONSUMER_LAGS);
  const [records, setRecords] = useState<KafkaRecordItem[]>([
    {
      id: "k1",
      topic: "orders.events.v1",
      partition: 0,
      offset: 14819,
      timestamp: Date.now() - 12000,
      key: "ord_1042",
      format: "json",
      headers: { "x-correlation-id": "corr-9981", source: "orders-api" },
      value: '{"eventType":"OrderPaid","orderId":"ord_1042","amount":149.50}',
    },
    {
      id: "k2",
      topic: "fhir.patient.updates",
      partition: 0,
      offset: 4119,
      timestamp: Date.now() - 4000,
      key: "Patient/syn-1042",
      format: "json",
      headers: { standard: "FHIR-R4" },
      value: '{"resourceType":"Patient","id":"syn-1042","action":"updated"}',
    },
  ]);

  const [search, setSearch] = useState("");
  const [partitionFilter, setPartitionFilter] = useState<number | "all">("all");
  const [pubKey, setPubKey] = useState("ord_1099");
  const [pubFormat, setPubFormat] = useState<"json" | "avro" | "string">("json");
  const [pubHeaders, setPubHeaders] = useState('{"source":"devhelper"}');
  const [pubValue, setPubValue] = useState('{\n  "eventType": "OrderCreated",\n  "orderId": "ord_1099"\n}');

  const fetchLiveTopics = async () => {
    try {
      const res = await executeRequest({
        method: "GET",
        url: `${restProxyUrl.replace(/\/$/, "")}/topics`,
        headers: { Accept: "application/vnd.kafka.v2+json" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const names = JSON.parse(res.body) as string[];
      const mapped: KafkaTopicSummary[] = names
        .filter((n) => !n.startsWith("_"))
        .slice(0, 40)
        .map((n) => ({
          name: n,
          cleanupPolicy: "delete",
          retentionMs: 604800000,
          partitions: [{ partition: 0, leader: 0, replicas: [0], isr: [0], highWatermark: 0 }],
        }));
      if (mapped.length > 0) {
        setTopics(mapped);
        setSelectedTopic(mapped[0].name);
        setConnectionMode("live");
      }
      toast.success(`Loaded ${mapped.length} Kafka topics via REST Proxy`);
    } catch (e) {
      toast.error(`REST Proxy unreachable (${(e as Error).message}); keeping inspection workspace.`);
    }
  };

  const publishEvent = async () => {
    let hdrs: Record<string, string> = {};
    try {
      hdrs = JSON.parse(pubHeaders || "{}");
    } catch {
      return toast.error("Headers must be valid JSON");
    }

    if (connectionMode === "live") {
      try {
        await executeRequest({
          method: "POST",
          url: `${restProxyUrl.replace(/\/$/, "")}/topics/${encodeURIComponent(selectedTopic)}`,
          headers: { "Content-Type": "application/vnd.kafka.json.v2+json" },
          body: JSON.stringify({ records: [{ key: pubKey, value: pubFormat === "json" ? JSON.parse(pubValue) : pubValue }] }),
        });
        toast.success(`Published to live Kafka topic ${selectedTopic}`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
      }
    }

    setRecords((prev) => [
      {
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
        topic: selectedTopic,
        partition: 0,
        offset: prev.length + 15000,
        timestamp: Date.now(),
        key: pubKey,
        format: pubFormat,
        headers: hdrs,
        value: pubValue,
      },
      ...prev,
    ]);
  };

  const activeTopicObj = topics.find((t) => t.name === selectedTopic) ?? topics[0];
  const filteredRecords = useMemo(
    () =>
      filterKafkaRecords(
        records.filter((r) => r.topic === selectedTopic),
        search,
        partitionFilter
      ),
    [records, selectedTopic, search, partitionFilter]
  );

  const totalLag = useMemo(() => computeTotalConsumerLag(lags), [lags]);
  const setToolSnapshot = usePlatformStore((s) => s.setToolSnapshot);

  useEffect(() => {
    setToolSnapshot("kafka-inspector", {
      summary: `Kafka (${connectionMode}) · ${selectedTopic} · total lag ${totalLag}`,
      payload: JSON.stringify({ selectedTopic, totalLag, recordCount: filteredRecords.length }),
    });
  }, [connectionMode, selectedTopic, totalLag, filteredRecords.length, setToolSnapshot]);

  return (
    <ToolShell
      toolId="kafka-inspector"
      title="Apache Kafka Inspector"
      description="Browse topics & partitions, inspect headers/messages, publish serialized events, and monitor consumer group lag"
      actions={
        <div className="flex items-center gap-2">
          <Badge variant={connectionMode === "live" ? "success" : "warning"}>
            {connectionMode === "live" ? "Live Kafka REST Proxy" : "Simulated Cluster"}
          </Badge>
          <Badge variant="outline">Total Lag: {totalLag}</Badge>
          <AddToDebug
            label="Debug"
            variant="ghost"
            makeEvent={() => {
              const latest = filteredRecords[0];
              const corr = latest?.headers?.["x-correlation-id"] || latest?.headers?.["correlation-id"];
              return {
                source: "kafka",
                status: totalLag > 100 ? "warn" : "ok",
                title: `Kafka ${selectedTopic} (lag ${totalLag})`,
                service: "kafka",
                correlationId: corr,
                payload: JSON.stringify(latest ?? { selectedTopic, totalLag }),
              };
            }}
          />
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={restProxyUrl}
            onChange={(e) => setRestProxyUrl(e.target.value)}
            placeholder="http://localhost:8082 (Kafka REST Proxy)"
            className="flex-1 font-mono text-xs"
          />
          <Button size="sm" onClick={fetchLiveTopics}>
            <RefreshCw className="mr-1 size-3.5" /> Connect REST Proxy
          </Button>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-3 space-y-3">
            <div className="rounded-lg border border-border bg-card p-3 space-y-1.5 text-xs">
              <div className="font-semibold">Topics ({topics.length})</div>
              {topics.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => setSelectedTopic(t.name)}
                  className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left ${selectedTopic === t.name ? "bg-primary/15 text-foreground font-medium" : "hover:bg-muted"}`}
                >
                  <span className="truncate font-mono">{t.name}</span>
                  <Badge variant="outline" className="text-[10px]">{t.partitions.length}p</Badge>
                </button>
              ))}
            </div>

            <div className="rounded-lg border border-border bg-card p-3 space-y-2 text-xs">
              <div className="font-semibold">Consumer Group Lag</div>
              {lags.map((l, i) => (
                <div key={i} className="rounded border border-border/60 p-2">
                  <div className="flex items-center justify-between font-medium">
                    <span>{l.groupId}</span>
                    <Badge variant={l.lag > 100 ? "destructive" : "success"}>Lag {l.lag}</Badge>
                  </div>
                  <div className="mt-0.5 text-[10px] text-muted-foreground font-mono">
                    {l.topic}[p{l.partition}] · {l.currentOffset}/{l.logEndOffset}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-9 space-y-4">
            <div className="rounded-lg border border-border bg-card p-3">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                <span>Topic Partitions: {activeTopicObj?.name}</span>
                <span className="text-muted-foreground">Cleanup: {activeTopicObj?.cleanupPolicy}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {activeTopicObj?.partitions.map((p) => (
                  <div key={p.partition} className="rounded border border-border/80 bg-background/60 px-2.5 py-1.5 text-[11px] font-mono">
                    Partition {p.partition} · Leader {p.leader} · HWM {p.highWatermark}
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card p-3 space-y-2 text-xs">
              <div className="font-semibold">Publish Test Event to {selectedTopic}</div>
              <div className="grid gap-2 sm:grid-cols-3">
                <Input value={pubKey} onChange={(e) => setPubKey(e.target.value)} placeholder="Record Key" className="h-8 text-xs font-mono" />
                <select
                  value={pubFormat}
                  onChange={(e) => setPubFormat(e.target.value as "json" | "avro" | "string")}
                  className="h-8 rounded border border-border bg-background px-2 text-xs"
                >
                  <option value="json">JSON</option>
                  <option value="avro">Avro JSON</option>
                  <option value="string">Plain String</option>
                </select>
                <Input value={pubHeaders} onChange={(e) => setPubHeaders(e.target.value)} placeholder='Headers JSON {"k":"v"}' className="h-8 text-xs font-mono" />
              </div>
              <Textarea mono value={pubValue} onChange={(e) => setPubValue(e.target.value)} className="h-24 text-xs" />
              <Button size="sm" onClick={publishEvent}>
                <Send className="mr-1 size-3.5" /> Produce Record
              </Button>
            </div>

            <div className="rounded-lg border border-border bg-card p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
                  <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter key, value, or header..." className="h-8 pl-8 text-xs" />
                </div>
                <select
                  value={partitionFilter}
                  onChange={(e) => setPartitionFilter(e.target.value === "all" ? "all" : Number(e.target.value))}
                  className="h-8 rounded border border-border bg-background px-2 text-xs"
                >
                  <option value="all">All Partitions</option>
                  {activeTopicObj?.partitions.map((p) => (
                    <option key={p.partition} value={p.partition}>Partition {p.partition}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2 max-h-60 overflow-auto">
                {filteredRecords.map((r) => (
                  <div key={r.id} className="rounded border border-border/70 bg-background/60 p-2 text-xs font-mono">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>key={r.key} · p{r.partition} @ offset {r.offset}</span>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className="text-[9px] uppercase">{r.format}</Badge>
                        <AddToDebug
                          label="Trace"
                          variant="ghost"
                          className="h-5 px-1.5 text-[10px]"
                          makeEvent={() => ({
                            source: "kafka",
                            status: "info",
                            title: `Kafka ${r.topic}[p${r.partition}@${r.offset}] (${r.key})`,
                            service: "kafka",
                            correlationId: r.headers?.["x-correlation-id"] || r.headers?.["correlation-id"],
                            payload: r.value,
                          })}
                        />
                      </div>
                    </div>
                    <pre className="mt-1 whitespace-pre-wrap text-[11px]">{r.value}</pre>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </ToolShell>
  );
}
