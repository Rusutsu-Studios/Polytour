import { useEffect, useState } from "react";
import "./QrCode.css";

/** One path for all the dark squares, so no seam shows between them. */
function darkPath(rows: readonly (readonly boolean[])[]): string {
  return rows
    .map((row, y) => {
      let path = "";
      for (let x = 0; x < row.length; x += 1) {
        if (!row[x]) continue;
        const from = x;
        while (row[x + 1]) x += 1;
        path += `M${from} ${y}h${x - from + 1}v1h${from - x - 1}z`;
      }
      return path;
    })
    .join("");
}

/**
 * A code to scan with a phone. Always dark on white, with the quiet margin that
 * cameras need, whatever surrounds it. The encoder loads with the first one.
 */
export default function QrCode({
  value,
  label,
}: {
  value: string;
  /** What scanning it does, for someone who cannot see it. */
  label: string;
}) {
  const [code, setCode] = useState<{ size: number; path: string } | null>(null);
  useEffect(() => {
    let current = true;
    import("qr").then(
      ({ encodeQR }) => {
        const rows = encodeQR(value, "raw", { ecc: "medium", border: 3 });
        if (current) setCode({ size: rows.length, path: darkPath(rows) });
      },
      () => {
        // The address or the room code beside it still leads there.
      },
    );
    return () => {
      current = false;
    };
  }, [value]);
  return (
    <svg
      className="qr-code"
      role="img"
      aria-label={label}
      data-ready={code !== null}
      viewBox={`0 0 ${code?.size ?? 1} ${code?.size ?? 1}`}
      shapeRendering="crispEdges"
    >
      {code && <path d={code.path} />}
    </svg>
  );
}
