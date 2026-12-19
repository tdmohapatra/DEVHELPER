import { useMemo, useState } from "react";
import { Download, Play, Upload } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { toast } from "@/components/ui/toast";
import { executeRequest } from "@/lib/http";
import { invokeNative, isTauri } from "@/lib/platform";
import { buildGrpcurlCommand, buildSampleProtoPayload, parseProtoSchema } from "@/tools/lib/grpcProto";

const SAMPLE_PROTO = `syntax = "proto3";
package orders.v1;

service OrderService {
  rpc GetOrder (GetOrderRequest) returns (OrderResponse);
  rpc StreamOrderEvents (StreamRequest) returns (stream OrderEvent);
}

enum OrderStatus {
  ORDER_STATUS_UNSPECIFIED = 0;
  ORDER_STATUS_PAID = 1;
  ORDER_STATUS_SHIPPED = 2;
}

message GetOrderRequest {
  string order_id = 1;
  bool include_items = 2;
}

message StreamRequest {
  string account_id = 1;
}

message OrderItem {
  string sku = 1;
  int32 quantity = 2;
}

message OrderResponse {
  string order_id = 1;
  OrderStatus status = 2;
  repeated OrderItem items = 3;
}

message OrderEvent {
  string event_id = 1;
  string timestamp = 2;
}`;

export function GrpcStudio() {
  const [protoSrc, setProtoSrc] = useState(SAMPLE_PROTO);
  const [endpoint, setEndpoint] = useState("localhost:50051");
  const [plaintext, setPlaintext] = useState(true);
  const [selectedSvcIdx, setSelectedSvcIdx] = useState(0);
  const [selectedRpcIdx, setSelectedRpcIdx] = useState(0);
  const [metadataJson, setMetadataJson] = useState('{\n  "authorization": "Bearer dev-token"\n}');
  const [requestJson, setRequestJson] = useState('{\n  "order_id": "ORD-1001",\n  "include_items": true\n}');
  const [responseText, setResponseText] = useState("");

  const parsed = useMemo(() => parseProtoSchema(protoSrc), [protoSrc]);
  const activeService = parsed.services[selectedSvcIdx] ?? parsed.services[0];
  const activeRpc = activeService?.rpcs[selectedRpcIdx] ?? activeService?.rpcs[0];

  const generateSample = () => {
    if (!activeRpc) return;
    const obj = buildSampleProtoPayload(parsed, activeRpc.requestType);
    setRequestJson(JSON.stringify(obj, null, 2));
  };

  const cmdPreview = useMemo(() => {
    let hdrs: Record<string, string> = {};
    try {
      hdrs = JSON.parse(metadataJson || "{}");
    } catch {
      hdrs = {};
    }
    if (!activeService || !activeRpc) return "# Define at least one service & rpc in .proto";
    return buildGrpcurlCommand({
      endpoint,
      plaintext,
      packageName: parsed.packageName,
      service: activeService.name,
      rpc: activeRpc.name,
      headers: hdrs,
      jsonPayload: requestJson,
    });
  }, [endpoint, plaintext, parsed.packageName, activeService, activeRpc, metadataJson, requestJson]);

  const invokeTranscoded = async () => {
    if (!activeService || !activeRpc) return;
    const fq = parsed.packageName ? `${parsed.packageName}.${activeService.name}` : activeService.name;
    const scheme = plaintext ? "http" : "https";
    const targetUrl = `${scheme}://${endpoint.replace(/^https?:\/\//, "")}/${fq}/${activeRpc.name}`;
    try {
      const hdrs = JSON.parse(metadataJson || "{}") as Record<string, string>;
      const res = await executeRequest({
        method: "POST",
        url: targetUrl,
        headers: { "Content-Type": "application/json", ...hdrs },
        body: requestJson,
      });
      setResponseText(`HTTP ${res.status} (${res.timeMs} ms)\n${res.body}`);
    } catch (e) {
      setResponseText(
        `gRPC-JSON / HTTP call failed (${(e as Error).message}).\nNote: Raw HTTP/2 protobuf binary endpoints require grpcurl or Envoy gRPC-JSON transcoding:\n\n${cmdPreview}`
      );
    }
  };

  const invokeNativeGrpcurl = async () => {
    if (!isTauri()) return toast.error("Native grpcurl execution requires DevHelper Desktop (Tauri).");
    if (!activeService || !activeRpc) return;
    const fq = parsed.packageName ? `${parsed.packageName}.${activeService.name}` : activeService.name;
    const args: string[] = [];
    if (plaintext) args.push("-plaintext");
    try {
      const hdrs = JSON.parse(metadataJson || "{}") as Record<string, string>;
      for (const [k, v] of Object.entries(hdrs)) {
        args.push("-H", `${k}: ${v}`);
      }
    } catch {
      // ignore invalid metadata JSON
    }
    args.push("-d", requestJson.replace(/\r?\n/g, " "));
    args.push(endpoint.trim(), `${fq}/${activeRpc.name}`);
    try {
      const res = await invokeNative<{ ok: boolean; exit_code: number; stdout: string; stderr: string; duration_ms: number }>(
        "exec_cli_tool",
        { tool: "grpcurl", args, cwd: null },
      );
      setResponseText(
        `grpcurl exit ${res.exit_code} (${res.duration_ms} ms)\n\n${res.stdout || res.stderr || "(no output)"}`,
      );
      if (res.ok) toast.success(`grpcurl succeeded (${res.duration_ms} ms)`);
      else toast.error(`grpcurl failed (exit ${res.exit_code})`);
    } catch (e) {
      setResponseText(e instanceof Error ? e.message : String(e));
    }
  };

  const importProto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    f.text().then((txt) => {
      setProtoSrc(txt);
      setSelectedSvcIdx(0);
      setSelectedRpcIdx(0);
      toast.success(`Loaded ${f.name}`);
    });
  };

  const exportCollection = () => {
    const blob = new Blob(
      [JSON.stringify({ endpoint, plaintext, packageName: parsed.packageName, services: parsed.services, sampleRequest: requestJson }, null, 2)],
      { type: "application/json" }
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${parsed.packageName || "grpc"}-collection.json`;
    a.click();
  };

  return (
    <ToolShell
      toolId="grpc-studio"
      title="gRPC & Protobuf Studio"
      description="Parse .proto files, discover services & streaming RPCs, generate JSON payloads, build grpcurl commands, and invoke transcoded endpoints"
      actions={
        <div className="flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-muted">
            <Upload className="size-3.5" /> Import .proto
            <input type="file" accept=".proto,.txt" className="hidden" onChange={importProto} />
          </label>
          <Button size="sm" variant="outline" onClick={exportCollection}>
            <Download className="mr-1 size-3.5" /> Export
          </Button>
          <Button size="sm" variant="outline" onClick={() => void invokeNativeGrpcurl()} title="Execute natively using grpcurl CLI">
            <Play className="mr-1 size-3.5 text-emerald-400" /> Native grpcurl
          </Button>
          <Button size="sm" onClick={invokeTranscoded}>
            <Play className="mr-1 size-3.5" /> Invoke JSON/gRPC-Web
          </Button>
        </div>
      }
    >
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold">Protobuf Definition ({parsed.syntax})</span>
            <Badge variant="outline">{parsed.services.length} services · {parsed.messages.length} msgs</Badge>
          </div>
          <Textarea mono value={protoSrc} onChange={(e) => setProtoSrc(e.target.value)} className="h-[340px] text-xs" />
          <div className="rounded-lg border border-border bg-card p-3 space-y-2 text-xs">
            <div className="font-semibold">Discovered Services & Methods</div>
            {parsed.services.map((svc, sIdx) => (
              <div key={svc.name} className="space-y-1">
                <div className="font-mono font-medium text-primary">{svc.name}</div>
                {svc.rpcs.map((rpc, rIdx) => (
                  <button
                    key={rpc.name}
                    type="button"
                    onClick={() => {
                      setSelectedSvcIdx(sIdx);
                      setSelectedRpcIdx(rIdx);
                    }}
                    className={`flex w-full items-center justify-between rounded px-2 py-1 text-left ${activeRpc?.name === rpc.name ? "bg-primary/15 text-foreground" : "hover:bg-muted"}`}
                  >
                    <span className="font-mono">{rpc.name}</span>
                    <span className="text-[10px] text-muted-foreground">
                      {rpc.clientStreaming || rpc.serverStreaming ? "stream" : "unary"} · {rpc.requestType} → {rpc.responseType}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3">
            <Input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="localhost:50051" className="flex-1 font-mono text-xs" />
            <label className="flex items-center gap-1.5 text-xs">
              <input type="checkbox" checked={plaintext} onChange={(e) => setPlaintext(e.target.checked)} />
              Plaintext
            </label>
            <Button size="sm" variant="secondary" onClick={generateSample}>
              Auto-Build Payload
            </Button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-muted-foreground">Request Message ({activeRpc?.requestType ?? "—"})</label>
              <Textarea mono value={requestJson} onChange={(e) => setRequestJson(e.target.value)} className="mt-1 h-44 text-xs" />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">gRPC Metadata / Bearer Auth</label>
              <Textarea mono value={metadataJson} onChange={(e) => setMetadataJson(e.target.value)} className="mt-1 h-44 text-xs" />
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>Generated grpcurl CLI Command</span>
              <CopyButton value={cmdPreview} />
            </div>
            <pre className="overflow-x-auto rounded bg-muted/60 p-2 font-mono text-[11px]">{cmdPreview}</pre>
          </div>

          <div className="rounded-lg border border-border bg-card p-3 space-y-1.5">
            <div className="text-xs font-semibold">Response Inspector ({activeRpc?.responseType ?? "—"})</div>
            <pre className="min-h-[120px] max-h-60 overflow-auto rounded bg-muted/40 p-2.5 font-mono text-xs">
              {responseText || "Click 'Invoke JSON/gRPC-Web' to call a transcoded endpoint or run the grpcurl command above."}
            </pre>
          </div>
        </div>
      </div>
    </ToolShell>
  );
}
