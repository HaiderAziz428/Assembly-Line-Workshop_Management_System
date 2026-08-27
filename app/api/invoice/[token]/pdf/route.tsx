import { renderToBuffer } from "@react-pdf/renderer";

import { getInvoiceByToken } from "@/lib/actions/invoices";
import { InvoicePdf } from "@/lib/pdf/invoice-pdf";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings-db";

/** The renderer needs Node — it reads font files from disk. */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: RouteContext<"/api/invoice/[token]/pdf">,
) {
  const limited = rateLimit(`pdf:${clientKey(request.headers)}`, {
    limit: 20,
    windowMs: 60_000,
  });
  if (!limited.ok) {
    return new Response("Too many requests", {
      status: 429,
      headers: { "Retry-After": String(limited.retryAfterSeconds) },
    });
  }

  const { token } = await params;
  const [record, settings] = await Promise.all([
    getInvoiceByToken(token),
    getSettings(),
  ]);

  // Same response either way: a wrong token must not reveal whether an
  // invoice exists behind it.
  if (!record) return new Response("Not found", { status: 404 });

  const buffer = await renderToBuffer(
    <InvoicePdf
      invoice={record.invoice}
      lines={record.lines}
      payments={record.payments}
      paidPaisa={record.paidPaisa}
      balancePaisa={record.balancePaisa}
      settings={settings}
    />,
  );

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${record.invoice.invoiceNo}.pdf"`,
      "X-Robots-Tag": "noindex, nofollow",
      "Cache-Control": "private, no-store",
    },
  });
}
