import { Suspense } from "react";
import { describe, expect, it, vi, beforeAll } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { TOOLS, getTool, searchTools, toolsByCategory } from "./registry";
import { getToolCapabilities } from "./toolCapabilities";
import { resolveToolVisual } from "@/components/ToolBackgroundVisualization";
import { CATEGORIES } from "./types";

vi.mock("@/components/MonacoEditor", () => ({
  default: () => <div data-testid="mock-monaco" />,
}));

vi.mock("leaflet", () => {
  const noop = () => mapMock;
  const mapMock = {
    setView: noop,
    remove: () => {},
    on: noop,
    off: noop,
    invalidateSize: () => {},
    fitBounds: () => {},
    addLayer: noop,
  };
  return {
    default: {
      map: () => mapMock,
      tileLayer: () => ({ addTo: noop }),
      marker: () => ({ addTo: noop, bindPopup: noop, setLatLng: noop }),
      polyline: () => ({ addTo: noop, getBounds: () => ({}) }),
      layerGroup: () => ({ addTo: noop, clearLayers: () => {} }),
      divIcon: () => ({}),
      icon: () => ({}),
    },
  };
});

beforeAll(() => {
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
  if (!window.ResizeObserver) {
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (!window.matchMedia) {
    window.matchMedia = () =>
      ({
        matches: false,
        media: "",
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList;
  }
});

describe("Tool Registry Integrity & 96-Tool Smoke Suite", () => {
  it("registers all 96 tools with unique ids, unique routes, valid categories, and hover capabilities", () => {
    expect(TOOLS.length).toBe(96);
    const ids = new Set(TOOLS.map((t) => t.id));
    const routes = new Set(TOOLS.map((t) => t.route));
    const validCategories = new Set<string>(CATEGORIES.map((c) => c.id));

    expect(ids.size).toBe(TOOLS.length);
    expect(routes.size).toBe(TOOLS.length);
    for (const tool of TOOLS) {
      expect(validCategories.has(tool.category)).toBe(true);
      expect(tool.keywords.length).toBeGreaterThan(0);
      expect(getToolCapabilities(tool).length).toBeGreaterThan(0);
      expect(resolveToolVisual(tool.id, tool.category).label.length).toBeGreaterThan(0);
      expect(getTool(tool.id)).toBe(tool);
    }
    expect(toolsByCategory("quick").length).toBeGreaterThan(0);
    expect(searchTools("json").length).toBeGreaterThan(0);
  });

  it.each(TOOLS.map((t) => [t.id, t] as const))(
    "renders %s cleanly without throwing into ErrorBoundary",
    async (_id, tool) => {
      const Component = tool.component;
      const { container } = render(
        <ErrorBoundary onHome={() => {}}>
          <Suspense fallback={<div>Loading tool…</div>}>
            <Component />
          </Suspense>
        </ErrorBoundary>,
      );

      await waitFor(
        () => {
          expect(screen.queryByText("Loading tool…")).not.toBeInTheDocument();
        },
        { timeout: 5000 },
      );

      expect(container.textContent).not.toContain("Something went wrong");
    },
  );
});
