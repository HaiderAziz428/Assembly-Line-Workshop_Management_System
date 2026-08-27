import fs from "node:fs";
import path from "node:path";

import {
  Document,
  Font,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";

import { formatPK } from "@/lib/dates";
import type { Invoice, InvoiceLine, Payment } from "@/lib/db/schema";
import { formatPhone, formatReg } from "@/lib/phone";
import { DEFAULT_SETTINGS, type ResolvedSettings } from "@/lib/settings";
import { BANK_ACCOUNTS } from "@/lib/workshop";

/**
 * The invoice PDF, laid out to match the workshop's printed pad: the gear
 * mark and stacked wordmark at the top left, INVOICE under a gold rule at
 * the right, a two-column meta block, then a single black-headed
 * DESCRIPTION / AMOUNT table, TOTAL in a box, bank details and the address.
 *
 * The pad has no Qty or Rate columns, so a quantity other than one is folded
 * into the description rather than given a column of its own.
 *
 * English only. Urdu Nastaliq does not shape correctly in this renderer —
 * the letters come out disconnected and the output is silently wrong, so
 * there is no Urdu here at all rather than broken Urdu.
 */
const assetDir = path.join(process.cwd(), "assets");
const fontDir = path.join(assetDir, "fonts");

/**
 * The mark is handed over as bytes rather than a path. An absolute Windows
 * path reads as a URL to the renderer and the image silently does not appear
 * — no error, just a blank space where the logo should be.
 */
let markData: Buffer | null = null;
function logoMark() {
  markData ??= fs.readFileSync(path.join(assetDir, "logo-mark.png"));
  return { data: markData, format: "png" as const };
}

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
  // A customer-facing document should not break "replacement" across a line.
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}

const GOLD = "#F2A81D";
const NAVY = "#1F3864";
const INK = "#111111";
const MUTED = "#666666";
const RULE = "#111111";

const s = StyleSheet.create({
  page: {
    fontFamily: "Roboto",
    fontSize: 9.5,
    color: INK,
    paddingTop: 34,
    // Room for the bank details and address, which are pinned to the foot.
    paddingBottom: 132,
    paddingHorizontal: 36,
    position: "relative",
  },

  /* ── masthead ─────────────────────────────────────────────────────── */
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  mark: { width: 62, height: 58 },
  wordmark: {
    fontSize: 19,
    fontWeight: 700,
    color: GOLD,
    lineHeight: 1.05,
    marginTop: 6,
    letterSpacing: 0.3,
  },
  trade: {
    fontSize: 9,
    color: NAVY,
    letterSpacing: 1.4,
    marginTop: 3,
  },

  invoiceWord: {
    fontSize: 26,
    fontWeight: 700,
    letterSpacing: 1,
    textAlign: "right",
  },
  /* The gold bar the word sits on. */
  invoiceBar: { height: 7, backgroundColor: GOLD, marginTop: -3 },

  /* ── meta ─────────────────────────────────────────────────────────── */
  meta: { flexDirection: "row", marginTop: 16 },
  metaCol: { flex: 1 },
  metaHeading: { fontSize: 9.5, fontWeight: 700, marginBottom: 3 },
  metaLine: { flexDirection: "row", marginBottom: 2.5 },
  metaKey: { fontSize: 9, width: 74 },
  metaKeyWide: { fontSize: 9, fontWeight: 700, width: 92 },
  metaVal: { fontSize: 10, flex: 1 },

  /* ── table ────────────────────────────────────────────────────────── */
  table: { marginTop: 12, borderWidth: 1, borderColor: RULE },
  thead: { flexDirection: "row", backgroundColor: "#333333" },
  th: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: 700,
    paddingVertical: 6,
    paddingHorizontal: 8,
    letterSpacing: 0.4,
  },
  colDesc: { flex: 1 },
  colAmount: { width: 122, textAlign: "right" },
  /* The pad rules a vertical line before the amount column. */
  tbody: { flexDirection: "row", minHeight: 210 },
  bodyDesc: { flex: 1, borderRightWidth: 1, borderRightColor: RULE },
  bodyAmount: { width: 122 },
  lineRow: { paddingVertical: 5, paddingHorizontal: 8 },
  lineAmount: {
    paddingVertical: 5,
    paddingHorizontal: 8,
    textAlign: "right",
  },
  lineQty: { fontSize: 8, color: MUTED },

  /* ── totals ───────────────────────────────────────────────────────── */
  belowTable: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginTop: 12,
  },
  thanks: { fontSize: 9.5, fontWeight: 700, marginTop: 12 },
  totalBox: { borderWidth: 1, borderColor: RULE, width: 232 },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 5,
    paddingHorizontal: 8,
  },
  totalLabel: { fontSize: 11, fontWeight: 700, letterSpacing: 0.4 },
  totalValue: { fontSize: 11, fontWeight: 700 },
  subRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderTopWidth: 0.5,
    borderTopColor: "#BBBBBB",
  },
  subLabel: { fontSize: 9, color: MUTED },
  subValue: { fontSize: 9 },
  balanceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 5,
    paddingHorizontal: 8,
    backgroundColor: GOLD,
  },
  balanceText: { fontSize: 11, fontWeight: 700, color: INK },

  /* ── bank block and footer, pinned to the foot like the printed pad ── */
  foot: { position: "absolute", left: 36, right: 36, bottom: 30 },
  bank: {},
  bankRow: { flexDirection: "row", marginBottom: 2.5 },
  bankKey: { width: 100, fontSize: 8.5, fontWeight: 700, letterSpacing: 0.3 },
  bankColon: { width: 8, fontSize: 8.5 },
  bankVal: { width: 118, fontSize: 8.5 },

  /* ── footer ───────────────────────────────────────────────────────── */
  footerRule: {
    borderTopWidth: 1.5,
    borderTopColor: RULE,
    marginTop: 12,
    paddingTop: 5,
  },
  footerText: { fontSize: 8.5, fontWeight: 500 },

  watermark: {
    position: "absolute",
    top: 340,
    left: 70,
    fontSize: 104,
    fontWeight: 700,
    color: "#E11D48",
    opacity: 0.15,
    transform: "rotate(-28deg)",
  },
});

/** Whole rupees with grouping, as written on the pad. */
const amount = (paisa: number) =>
  Math.round(paisa / 100).toLocaleString("en-PK");

export type InvoicePdfData = {
  invoice: Invoice;
  lines: InvoiceLine[];
  payments: Payment[];
  paidPaisa: number;
  balancePaisa: number;
  /**
   * The workshop's own details, from Settings. Optional so a test or a
   * script can render an invoice without a database; it then prints the
   * details from the physical pad, which is what it printed before
   * Settings existed.
   */
  settings?: ResolvedSettings;
};

export function InvoicePdf({
  invoice,
  lines,
  paidPaisa,
  balancePaisa,
  settings = DEFAULT_SETTINGS,
}: InvoicePdfData) {
  registerFonts();

  /*
   * The wordmark is drawn as two stacked lines of the workshop name. A
   * one-word name gets one line rather than an empty second one.
   */
  const nameLines = settings.workshopName.trim().split(/\s+/);
  const wordmark =
    nameLines.length > 1
      ? [nameLines[0], nameLines.slice(1).join(" ")].join("\n")
      : settings.workshopName;

  const voided = Boolean(invoice.voidedAt);

  return (
    <Document
      title={`${invoice.invoiceNo} — ${settings.workshopName}`}
      author={settings.workshopName}
      subject={`Invoice for ${invoice.vehicleReg}`}
    >
      <Page size="A4" style={s.page}>
        {voided ? <Text style={s.watermark}>VOID</Text> : null}

        <View style={s.header}>
          <View>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- this is
                @react-pdf/renderer's Image, not an HTML img; it has no alt
                prop and a PDF carries no alternative text. */}
            <Image style={s.mark} src={logoMark()} />
            <Text style={s.wordmark}>{wordmark.toUpperCase()}</Text>
            <Text style={s.trade}>{settings.workshopTrade.toUpperCase()}</Text>
          </View>

          <View style={{ width: 200 }}>
            <Text style={s.invoiceWord}>INVOICE</Text>
            <View style={s.invoiceBar} />
          </View>
        </View>

        <View style={s.meta}>
          <View style={s.metaCol}>
            <Text style={s.metaHeading}>INVOICE TO</Text>
            <View style={s.metaLine}>
              <Text style={s.metaKey}>Name:</Text>
              <Text style={s.metaVal}>{invoice.customerName}</Text>
            </View>
            <View style={s.metaLine}>
              <Text style={s.metaKey}>Phone:</Text>
              <Text style={s.metaVal}>{formatPhone(invoice.customerPhone)}</Text>
            </View>
          </View>

          <View style={s.metaCol}>
            <View style={s.metaLine}>
              <Text style={s.metaKeyWide}>INVOICE NO.</Text>
              <Text style={s.metaVal}>{invoice.invoiceNo}</Text>
            </View>
            <View style={s.metaLine}>
              <Text style={s.metaKeyWide}>VEHICLE NO.</Text>
              <Text style={s.metaVal}>{formatReg(invoice.vehicleReg)}</Text>
            </View>
            <View style={s.metaLine}>
              <Text style={s.metaKeyWide}>DATE OF SERVICE :</Text>
              <Text style={s.metaVal}>{formatPK(invoice.issuedAt)}</Text>
            </View>
          </View>
        </View>

        <View style={s.table}>
          <View style={s.thead}>
            <Text style={{ ...s.th, ...s.colDesc }}>DESCRIPTION</Text>
            <Text style={{ ...s.th, ...s.colAmount }}>AMOUNT</Text>
          </View>

          {/* Two parallel columns rather than rows, so the vertical rule runs
              the full height of the box the way it does on the pad. */}
          <View style={s.tbody}>
            <View style={s.bodyDesc}>
              {lines.map((line) => (
                <View key={line.id} style={s.lineRow} wrap={false}>
                  <Text>
                    {line.description}
                    {Number(line.qty) !== 1 ? (
                      <Text style={s.lineQty}>{`  × ${Number(line.qty)}`}</Text>
                    ) : null}
                  </Text>
                </View>
              ))}
            </View>

            <View style={s.bodyAmount}>
              {lines.map((line) => (
                <Text key={line.id} style={s.lineAmount}>
                  {amount(line.lineTotalPaisa)}
                </Text>
              ))}
            </View>
          </View>
        </View>

        <View style={s.belowTable}>
          <Text style={s.thanks}>{settings.invoiceFooter}</Text>

          <View style={s.totalBox}>
            {invoice.discountPaisa > 0 ? (
              <>
                <View style={s.totalRow}>
                  <Text style={s.subLabel}>Subtotal</Text>
                  <Text style={s.subValue}>{amount(invoice.subtotalPaisa)}</Text>
                </View>
                <View style={s.subRow}>
                  <Text style={s.subLabel}>Discount</Text>
                  <Text style={s.subValue}>− {amount(invoice.discountPaisa)}</Text>
                </View>
              </>
            ) : null}

            {invoice.taxPaisa > 0 ? (
              <View style={s.subRow}>
                <Text style={s.subLabel}>Tax</Text>
                <Text style={s.subValue}>{amount(invoice.taxPaisa)}</Text>
              </View>
            ) : null}

            <View
              style={
                invoice.discountPaisa > 0 || invoice.taxPaisa > 0
                  ? { ...s.totalRow, ...s.subRow }
                  : s.totalRow
              }
            >
              <Text style={s.totalLabel}>TOTAL</Text>
              <Text style={s.totalValue}>Rs {amount(invoice.totalPaisa)}</Text>
            </View>

            {/* The pad has no instalments, but this system does — a customer
                who has part paid must be able to see what is left. */}
            {paidPaisa > 0 ? (
              <View style={s.subRow}>
                <Text style={s.subLabel}>Paid</Text>
                <Text style={s.subValue}>{amount(paidPaisa)}</Text>
              </View>
            ) : null}

            {!voided && paidPaisa > 0 && balancePaisa > 0 ? (
              <View style={s.balanceRow}>
                <Text style={s.balanceText}>BALANCE</Text>
                <Text style={s.balanceText}>Rs {amount(balancePaisa)}</Text>
              </View>
            ) : null}

            {!voided && paidPaisa > 0 && balancePaisa === 0 ? (
              <View style={s.subRow}>
                <Text style={{ ...s.subLabel, fontWeight: 700, color: INK }}>
                  PAID IN FULL
                </Text>
                <Text style={s.subValue} />
              </View>
            ) : null}
          </View>
        </View>

        {voided && invoice.voidReason ? (
          <Text style={{ marginTop: 10, fontSize: 9, color: "#E11D48" }}>
            VOIDED — {invoice.voidReason}
          </Text>
        ) : null}

        <View style={s.foot} fixed>
          <View style={s.bank}>
          <View style={s.bankRow}>
            <Text style={s.bankKey}>BANK NAME</Text>
            <Text style={s.bankColon}>:</Text>
            {BANK_ACCOUNTS.map((a) => (
              <Text key={a.bank} style={s.bankVal}>
                {a.bank}
              </Text>
            ))}
          </View>
          <View style={s.bankRow}>
            <Text style={s.bankKey}>ACCOUNT NUMBER</Text>
            <Text style={s.bankColon}>:</Text>
            {BANK_ACCOUNTS.map((a) => (
              <Text key={a.bank} style={s.bankVal}>
                {a.number}
              </Text>
            ))}
          </View>
          <View style={s.bankRow}>
            <Text style={s.bankKey}>ACCOUNT NAME</Text>
            <Text style={s.bankColon}>:</Text>
            {BANK_ACCOUNTS.map((a) => (
              <Text key={a.bank} style={s.bankVal}>
                {a.name}
              </Text>
            ))}
          </View>
          </View>

          <View style={s.footerRule}>
            <Text style={s.footerText}>{settings.workshopPhone}</Text>
            <Text style={s.footerText}>{settings.workshopAddress.toUpperCase()}</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}
