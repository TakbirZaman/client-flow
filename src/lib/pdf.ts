// src/lib/pdf.ts
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { formatMoney } from "@/lib/money";

export interface InvoicePdfData {
  number: string;
  currency: string;
  issueDate: Date;
  dueDate: Date;
  clientName: string;
  workspaceName: string;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  items: { description: string; quantity: number; unitPriceCents: number }[];
}

export async function renderInvoicePdf(
  data: InvoicePdfData,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.1, 0.15);
  const fmt = (c: number): string => formatMoney(c, data.currency);

  let y = 790;
  const text = (s: string, x: number, size = 11, f = font): void => {
    page.drawText(s, { x, y, size, font: f, color: ink });
  };

  text(data.workspaceName, 50, 18, bold);
  y -= 30;
  text(`Invoice ${data.number}`, 50, 14, bold);
  y -= 20;
  text(`Billed to: ${data.clientName}`, 50);
  y -= 16;
  text(
    `Issued: ${data.issueDate.toISOString().slice(0, 10)}    Due: ${data.dueDate.toISOString().slice(0, 10)}`,
    50,
  );
  y -= 40;
  text("Description", 50, 11, bold);
  text("Qty", 340, 11, bold);
  text("Unit", 400, 11, bold);
  text("Amount", 490, 11, bold);
  y -= 18;

  for (const item of data.items) {
    text(item.description.slice(0, 55), 50);
    text(String(item.quantity), 340);
    text(fmt(item.unitPriceCents), 400);
    text(fmt(Math.round(item.quantity * item.unitPriceCents)), 490);
    y -= 16;
  }

  y -= 20;
  text(`Subtotal: ${fmt(data.subtotalCents)}`, 400);
  y -= 16;
  text(`Tax: ${fmt(data.taxCents)}`, 400);
  y -= 18;
  text(`Total: ${fmt(data.totalCents)}`, 400, 13, bold);

  return doc.save();
}

export interface ContractPdfData {
  workspaceName: string;
  clientName: string;
  title: string;
  currency: string;
  totalCents: number;
  content: {
    sections: { heading: string; body: string }[];
    items: { description: string; quantity: number; unitPriceCents: number }[];
  };
  signedAt: Date;
  signerName: string;
  signerEmail: string;
  documentHash: string;
}

/** Signed contract with a certificate page: who, when, and the hash of what was signed. */
export async function renderContractPdf(
  data: ContractPdfData,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.1, 0.15);
  const margin = 50;
  const maxWidth = 495;
  let page = doc.addPage([595, 842]);
  let y = 790;

  const ensure = (needed: number): void => {
    if (y - needed < 60) {
      page = doc.addPage([595, 842]);
      y = 790;
    }
  };
  const line = (s: string, size = 11, f = font): void => {
    ensure(size + 6);
    page.drawText(s, { x: margin, y, size, font: f, color: ink });
    y -= size + 5;
  };
  const wrapped = (s: string, size = 11): void => {
    for (const paragraph of s.split("\n")) {
      let current = "";
      for (const word of paragraph.split(/\s+/)) {
        const attempt = current ? `${current} ${word}` : word;
        if (font.widthOfTextAtSize(attempt, size) > maxWidth && current) {
          line(current, size);
          current = word;
        } else {
          current = attempt;
        }
      }
      line(current, size);
    }
  };
  const fmt = (c: number): string => formatMoney(c, data.currency);

  line(data.title, 18, bold);
  y -= 6;
  line(`${data.workspaceName}  ->  ${data.clientName}`, 11);
  y -= 10;
  for (const section of data.content.sections) {
    line(section.heading, 13, bold);
    wrapped(section.body);
    y -= 8;
  }
  line("Fees", 13, bold);
  for (const item of data.content.items) {
    wrapped(
      `${item.quantity} x ${item.description} @ ${fmt(item.unitPriceCents)} = ${fmt(Math.round(item.quantity * item.unitPriceCents))}`,
    );
  }
  y -= 4;
  line(
    `Total (before tax where applicable): ${fmt(data.totalCents)}`,
    12,
    bold,
  );

  ensure(170);
  y -= 24;
  line("Electronic signature certificate", 14, bold);
  line(`Signed by: ${data.signerName} <${data.signerEmail}>`);
  line(`Signed at: ${data.signedAt.toISOString()}`);
  line("SHA-256 of signed document:");
  line(data.documentHash, 9);
  line(
    "Full audit trail (IP address, user agent) is retained in the workspace record.",
    9,
  );

  return doc.save();
}
