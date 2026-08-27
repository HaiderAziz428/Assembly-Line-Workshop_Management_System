"use client";

/**
 * The last resort: an error in the root layout itself, where nothing —
 * not the shell, not the fonts, not the theme — can be assumed to have
 * rendered. It has to supply its own <html> and <body>.
 *
 * Deliberately styled inline rather than with Tailwind classes: if the
 * stylesheet is what failed, class names buy nothing.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          display: "grid",
          placeItems: "center",
          minHeight: "100vh",
          margin: 0,
          padding: "1.5rem",
          background: "#0b0b0c",
          color: "#f4f4f5",
        }}
      >
        <div style={{ maxWidth: "28rem", textAlign: "center" }}>
          <h1 style={{ fontSize: "1.125rem", marginBottom: "0.5rem" }}>
            Assembly Line could not start
          </h1>
          <p style={{ fontSize: "0.875rem", opacity: 0.7, lineHeight: 1.5 }}>
            Nothing has been lost. Reload the page — if it keeps happening,
            check your internet connection first, then note the reference
            below.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: "1.25rem",
              padding: "0.625rem 1.25rem",
              fontSize: "0.875rem",
              borderRadius: "0.5rem",
              border: "1px solid #3f3f46",
              background: "#e8b53e",
              color: "#18181b",
              cursor: "pointer",
            }}
          >
            Reload
          </button>
          {error.digest ? (
            <p style={{ marginTop: "1rem", fontSize: "0.75rem", opacity: 0.5 }}>
              Reference {error.digest}
            </p>
          ) : null}
        </div>
      </body>
    </html>
  );
}
