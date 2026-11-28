import { beforeEach, describe, expect, it } from "vitest";
import { useApiStore } from "./useApiStore";
import type { ApiRequest } from "@/tools/lib/apiTypes";

function makeReq(id: string, name: string): ApiRequest {
  return {
    id,
    name,
    method: "GET",
    url: `https://api.example.com/${id}`,
    headers: [],
    query: [],
    bodyType: "none",
    body: "",
    auth: { type: "none" },
  };
}

describe("useApiStore collections & cascading deletion", () => {
  beforeEach(() => {
    useApiStore.setState({
      collections: [],
      folders: [],
      requests: {},
      environments: [],
      activeEnvId: null,
      history: [],
    });
  });

  it("creates, renames, duplicates, moves, and cleanly deletes folders and collections with associated requests", () => {
    const s = useApiStore.getState();
    const colId = s.addCollection("Payments API");
    s.renameCollection(colId, "Payments v2");
    expect(useApiStore.getState().collections[0].name).toBe("Payments v2");

    const f1 = s.addFolder("Auth", colId);
    const f2 = s.addFolder("Charges", colId);

    const req1 = makeReq("r-1", "Login");
    const req2 = makeReq("r-2", "RootPing");
    s.saveRequest(req1);
    s.saveRequest(req2);
    s.assignRequestToFolder("r-1", f1);
    s.assignRequestToCollection("r-2", colId);

    const copyId = s.duplicateRequest("r-1");
    expect(copyId).toBeTruthy();
    expect(useApiStore.getState().requests[copyId!].name).toBe("Login (copy)");
    expect(useApiStore.getState().folders.find((f) => f.id === f1)?.requestIds).toContain(copyId);

    // Move original request from Auth -> Charges
    s.assignRequestToFolder("r-1", f2);
    expect(useApiStore.getState().folders.find((f) => f.id === f1)?.requestIds).not.toContain("r-1");
    expect(useApiStore.getState().folders.find((f) => f.id === f2)?.requestIds).toContain("r-1");

    // Delete folder Auth -> cleans up copyId, preserves r-1 in Charges and r-2 in collection root
    s.deleteFolder(f1);
    const afterFolderDelete = useApiStore.getState();
    expect(afterFolderDelete.folders.some((f) => f.id === f1)).toBe(false);
    expect(afterFolderDelete.requests[copyId!]).toBeUndefined();
    expect(afterFolderDelete.requests["r-1"]).toBeDefined();
    expect(afterFolderDelete.requests["r-2"]).toBeDefined();

    // Delete collection Payments v2 -> cascades to folder Charges, r-1, and r-2
    s.deleteCollection(colId);
    const afterCollectionDelete = useApiStore.getState();
    expect(afterCollectionDelete.collections).toHaveLength(0);
    expect(afterCollectionDelete.folders).toHaveLength(0);
    expect(Object.keys(afterCollectionDelete.requests)).toHaveLength(0);
  });
});
