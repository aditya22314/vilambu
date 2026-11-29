"use client";

/* Root-layout failures. Must render its own <html>; no app CSS/fonts are guaranteed here. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="ml">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#fbf8f1",
          color: "#142219",
          fontFamily: "system-ui, sans-serif",
          textAlign: "center",
          padding: 24,
        }}
      >
        <div>
          <h1 style={{ fontSize: 22 }}>എന്തോ പ്രശ്നമുണ്ടായി · Something went wrong</h1>
          <button
            onClick={() => retry()}
            style={{
              marginTop: 16,
              height: 48,
              padding: "0 24px",
              borderRadius: 12,
              border: 0,
              background: "#146d34",
              color: "#fff",
              fontSize: 16,
              fontWeight: 600,
            }}
          >
            വീണ്ടും ശ്രമിക്കുക · Try again
          </button>
        </div>
      </body>
    </html>
  );
}
