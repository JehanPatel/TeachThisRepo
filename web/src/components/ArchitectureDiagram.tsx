import { ArrowRight } from "lucide-react";
import type { ReadingTourStop } from "../types";

interface ArchitectureDiagramProps {
  entryPoint: string;
  stops: ReadingTourStop[];
  activeStopIndex: number;
  onSelectStop: (idx: number) => void;
}

function shortFile(path: string): string {
  const parts = path.split("/");
  return parts.length > 2 ? `${parts[parts.length - 2]}/${parts[parts.length - 1]}` : path;
}

export function ArchitectureDiagram({
  entryPoint,
  stops,
  activeStopIndex,
  onSelectStop,
}: ArchitectureDiagramProps) {
  if (!stops.length) return null;

  return (
    <div className="arch-strip" aria-label="Architecture flow diagram">
      <div className="arch-label">ARCHITECTURE FLOW</div>
      <div className="arch-nodes">
        {stops.map((stop, idx) => {
          const isEntry = stop.file === entryPoint;
          const isActive = idx === activeStopIndex;
          return (
            <div className="arch-node-wrap" key={`${stop.file}-${idx}`}>
              <button
                type="button"
                className={`arch-node ${isActive ? "active" : ""}`}
                onClick={() => onSelectStop(idx)}
                title={`${stop.file} — ${stop.title}`}
              >
                <span className="arch-node-num">
                  {idx + 1}
                  {isEntry ? " · ENTRY" : ""}
                </span>
                <span className="arch-node-file">{shortFile(stop.file)}</span>
              </button>
              {idx < stops.length - 1 && (
                <ArrowRight size={13} className="arch-arrow" aria-hidden="true" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
