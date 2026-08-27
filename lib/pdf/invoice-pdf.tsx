import path from "node:path";

import {
  Document,
  Font,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";

import { formatPK } from "@/lib/dates";
import type { Invoice, InvoiceLine, Payment } from "@/lib/db/schema";
import { METHOD_LABEL } from "@/lib/invoices";
import { WORKSHOP_LOCATION, WORKSHOP_NAME, WORKSHOP_PHONE } from "@/lib/navigation";
import { formatPhone, formatReg } from "@/lib/phone";

/**
 * The invoice PDF.
 *
 * English only. Urdu Nastaliq does not shape correctly in this renderer —
 * the letters come out disconnected and the output is silently wrong, so
 * there is no Urdu here at all rather than broken Urdu.
 *
 * The font is bundled and registered by absolute path. Relying on a system
 * font would render differently on Vercel than it does locally, and nobody
 * would notice until a customer's copy looked wrong.
 */
const fontDir = path.join(process.cwd(), "assets", "fonts");

let registered = false;
function registerFonts() {
  if (registered) return;
  Font.register({
    family: "Roboto",
    fonts: [
      { src: path.join(fontDir, "Roboto-Regular.ttf"), fontWeight: 400 },
      { src: path.join(fontDir, "Roboto-Medium.ttf"), fontWeight: 500 },
      { src: path.join(fontDir, "Roboto-Bold.ttf"), fontWeight: 700 },
    ],
  });
  // Long descriptions must not be hyphenated mid-word on a document a
  // customer reads.
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}

const NAVY = "#0E213E";
const GOLD = "#FCBD10";
const INK = "#12233F";
const MUTED = "#6B7688";
const RULE = "#D9DEE7";

const s = StyleSheet.create({
  page: {
    fontFamily: "Roboto",
    fontSize: 9,
    color: INK,
    paddingTop: 32,
    paddingBottom: 40,
    paddingHorizontal: 34,
    position: "relative",
  },

  header: { flexDirection: "row", justifyContent: "space-between" },
  brandName: { fontSize: 20, fontWeight: 700, color: NAVY, letterSpacing: 0.5 },
  brandSub: { fontSize: 7, color: MUTED, letterSpacing: 1.6, marginTop: 2 },
  brandLine: { fontSize: 7.5, color: MUTED, marginTop: 4, maxWidth: 190 },

  docTitle: { fontSize: 16, fontWeight: 700, color: NAVY, textAlign: "right" },
  docNo: { fontSize: 11, fontWeight: 500, textAlign: "right", marginTop: 2 },
  docDate: { fontSize: 8, color: MUTED, textAlign: "right", marginTop: 2 },

  rule: { borderBottomWidth: 1.5, borderBottomColor: NAVY, marginVertical: 10 },
  thinRule: { borderBottomWidth: 0.5, borderBottomColor: RULE, marginVertical: 6 },

  metaRow: { flexDirection: "row", marginBottom: 3 },
  metaLabel: { width: 46, fontSize: 7.5, color: MUTED, textTransform: "uppercase", letterSpacing: 0.8 },
  metaValue: { flex: 1, fontSize: 9.5 },

  tableHead: {
    flexDirection: "row",
    backgroundColor: "#F1F3F7",
    paddingVertical: 5,
    paddingHorizontal: 4,
  },
  th: { fontSize: 7.5, color: MUTED, textTransform: "uppercase", letterSpacing: 0.8 },
  row: {
    flexDirection: "row",
    paddingVertical: 5,
    paddingHorizontal: 4,
    borderBottomWidth: 0.5,
    borderBottomColor: RULE,
  },
  cNum: { width: 18 },
  cDesc: { flex: 1, paddingRight: 6 },
  cQty: { width: 40, textAlign: "right" },
  cRate: { width: 64, textAlign: "right" },
  cAmt: { width: 70, textAlign: "right" },

  totals: { marginTop: 10, flexDirection: "row", justifyContent: "flex-end" },
  totalsBox: { width: 210 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2.5 },
  totalLabel: { fontSize: 9, color: MUTED },
  totalValue: { fontSize: 9, textAlign: "right" },
  grandRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: NAVY,
    paddingTop: 4,
    marginTop: 3,
  },
  grandLabel: { fontSize: 11, fontWeight: 700 },
  grandValue: { fontSize: 11, fontWeight: 700, textAlign: "right" },

  /* The balance is why the customer keeps the document. */
  balanceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: GOLD,
    paddingVertical: 5,
    paddingHorizontal: 6,
    marginTop: 5,
  },
  balanceLabel: { fontSize: 11, fontWeight: 700, color: INK },
  balanceValue: { fontSize: 11, fontWeight: 700, color: INK, textAlign: "right" },

  sectionTitle: {
    fontSize: 7.5,
    color: MUTED,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 4,
  },

  watermark: {
    position: "absolute",
    top: 330,
    left: 60,
    fontSize: 96,
    fontWeight: 700,
    color: "#E11D48",
    opacity: 0.16,
    transform: "rotate(-28deg)",
  },

  footer: {
    position: "absolute",
    bottom: 22,
    left: 34,
    right: 34,
    borderTopWidth: 0.5,
    borderTopColor: RULE,
    paddingTop: 6,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  footerText: { fontSize: 7, color: MUTED },
});

/** Whole rupees, grouped. Storage stays exact; the document reads cleanly. */
const rs = (paisa: number) =>
  `Rs ${Math.round(paisa / 100).toLocaleString("en-PK")}`;

export type InvoicePdfData = {
  invoice: Invoice;
  lines: InvoiceLine[];
  payments: Payment[];
  paidPaisa: number;
  balancePaisa: number;
};

export function InvoicePdf({
  invoice,
  lines,
  payments,
  paidPaisa,
  balancePaisa,
}: InvoicePdfData) {
  registerFonts();

  const voided = Boolean(invoice.voidedAt);

  return (
    <Document
      title={`${invoice.invoiceNo} — ${WORKSHOP_NAME}`}
      author={WORKSHOP_NAME}
      subject={`Invoice for ${invoice.vehicleReg}`}
    >
      <Page size="A4" style={s.page}>
        {voided ? <Text style={s.watermark}>VOID</Text> : null}

        <View style={s.header}>
          <View>
            <Text style={s.brandName}>{WORKSHOP_NAME.toUpperCase()}</Text>
            <Text style={s.brandSub}>CAR WORKSHOP — MULTAN</Text>
            <Text style={s.brandLine}>{WORKSHOP_LOCATION}</Text>
            <Text style={s.brandLine}>{WORKSHOP_PHONE}</Text>
          </View>
          <View>
            <Text style={s.docTitle}>INVOICE</Text>
            <Text style={s.docNo}>{invoice.invoiceNo}</Text>
            <Text style={s.docDate}>{formatPK(invoice.issuedAt)}</Text>
            {voided ? (
              <Text style={{ ...s.docDate, color: "#E11D48", fontWeight: 700 }}>
                VOIDED {invoice.voidedAt ? formatPK(invoice.voidedAt) : ""}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={s.rule} />

        <View style={s.metaRow}>
          <Text style={s.metaLabel}>Bill to</Text>
          <Text style={s.metaValue}>
            {invoice.customerName} · {formatPhone(invoice.customerPhone)}
          </Text>
        </View>
        <View style={s.metaRow}>
          <Text style={s.metaLabel}>Vehicle</Text>
          <Text style={s.metaValue}>
            {formatReg(invoice.vehicleReg)} · {invoice.vehicleDesc}
            {invoice.odometerKm
              ? ` · ${invoice.odometerKm.toLocaleString("en-PK")} km`
              : ""}
          </Text>
        </View>

        <View style={s.thinRule} />

        <View style={s.tableHead}>
          <Text style={{ ...s.th, ...s.cNum }}>#</Text>
          <Text style={{ ...s.th, ...s.cDesc }}>Description</Text>
          <Text style={{ ...s.th, ...s.cQty }}>Qty</Text>
          <Text style={{ ...s.th, ...s.cRate }}>Rate</Text>
          <Text style={{ ...s.th, ...s.cAmt }}>Amount</Text>
        </View>

        {lines.map((line, i) => (
          <View key={line.id} style={s.row} wrap={false}>
            <Text style={s.cNum}>{i + 1}</Text>
            <Text style={s.cDesc}>{line.description}</Text>
            <Text style={s.cQty}>{Number(line.qty)}</Text>
            <Text style={s.cRate}>{rs(line.unitPricePaisa)}</Text>
            <Text style={s.cAmt}>{rs(line.lineTotalPaisa)}</Text>
          </View>
        ))}

        <View style={s.totals}>
          <View style={s.totalsBox}>
            <View style={s.totalRow}>
              <Text style={s.totalLabel}>Subtotal</Text>
              <Text style={s.totalValue}>{rs(invoice.subtotalPaisa)}</Text>
            </View>

            {invoice.discountPaisa > 0 ? (
              <View style={s.totalRow}>
                <Text style={s.totalLabel}>Discount</Text>
                <Text style={s.totalValue}>− {rs(invoice.discountPaisa)}</Text>
              </View>
            ) : null}

            {invoice.taxPaisa > 0 ? (
              <View style={s.totalRow}>
                <Text style={s.totalLabel}>Tax</Text>
                <Text style={s.totalValue}>{rs(invoice.taxPaisa)}</Text>
              </View>
            ) : null}

            <View style={s.grandRow}>
              <Text style={s.grandLabel}>TOTAL</Text>
              <Text style={s.grandValue}>{rs(invoice.totalPaisa)}</Text>
            </View>

            {paidPaisa > 0 ? (
              <View style={s.totalRow}>
                <Text style={s.totalLabel}>Paid</Text>
                <Text style={s.totalValue}>{rs(paidPaisa)}</Text>
              </View>
            ) : null}

            {!voided && balancePaisa > 0 ? (
              <View style={s.balanceRow}>
                <Text style={s.balanceLabel}>BALANCE DUE</Text>
                <Text style={s.balanceValue}>{rs(balancePaisa)}</Text>
              </View>
            ) : null}

            {!voided && balancePaisa === 0 ? (
              <View style={s.totalRow}>
                <Text style={{ ...s.totalLabel, fontWeight: 700 }}>
                  Paid in full
                </Text>
                <Text style={s.totalValue} />
              </View>
            ) : null}
          </View>
        </View>

        {payments.length > 0 ? (
          <View style={{ marginTop: 14 }}>
            <Text style={s.sectionTitle}>Payments</Text>
            {payments.map((p) => (
              <View key={p.id} style={{ flexDirection: "row", paddingVertical: 1.5 }}>
                <Text style={{ width: 80 }}>{formatPK(p.receivedAt)}</Text>
                <Text style={{ width: 90 }}>{METHOD_LABEL[p.method]}</Text>
                <Text style={{ width: 80 }}>{rs(p.amountPaisa)}</Text>
                <Text style={{ flex: 1, color: MUTED }}>{p.reference ?? ""}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {voided && invoice.voidReason ? (
          <View style={{ marginTop: 14 }}>
            <Text style={s.sectionTitle}>Void reason</Text>
            <Text>{invoice.voidReason}</Text>
          </View>
        ) : null}

        {invoice.notes ? (
          <View style={{ marginTop: 14 }}>
            <Text style={s.sectionTitle}>Notes</Text>
            <Text>{invoice.notes}</Text>
          </View>
        ) : null}

        <View style={s.footer} fixed>
          <Text style={s.footerText}>
            {WORKSHOP_NAME} · {WORKSHOP_PHONE}
          </Text>
          <Text
            style={s.footerText}
            render={({ pageNumber, totalPages }) =>
              totalPages > 1 ? `Page ${pageNumber} of ${totalPages}` : ""
            }
          />
        </View>
      </Page>
    </Document>
  );
}
