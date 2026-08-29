const REQUIRED_COLUMNS = [
  "Display Order Code",
  "Notification Mobile",
  "COD",
  "Shipping Address Name",
  "Shipping Address Line 1",
  "Shipping Address Line 2",
  "Shipping Address City",
  "Shipping Address State",
  "Shipping Address Country",
  "Shipping Address Pincode",
  "Item SKU Code",
  "Item Type Name",
  "Channel Name",
  "MRP",
  "Subtotal",
  "Discount",
  "Packet Number",
  "Dispatch Date",
];

const OUTPUT_HEADERS = [
  "Item SKU Code",
  "Item Type Name",
  "Display Order Code",
  "Channel Name",
  "",
  "Shipping Address Name",
  "Address",
  "Shipping Address City",
  "Shipping Address State",
  "Shipping Address Country",
  "Notification Mobile",
  "MRP",
  "Packet Number",
  "",
  "Payment Type",
  "Discount",
  "Dispatch Date",
  "Month",
  "",
  "",
];

const BUSY_KIDS_SKU = "NESTA-Act";
const BUSY_KIDS_NAME = "Busy Kids Mega Pack 1000+ Educational Activity Sheets";

const COMMISSION_BY_CHANNEL = {
  SHOPIFY: "0.04",
  FIRSTCRY: "0.25",
  NYKAA_FASHION: "0.35",
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        value += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        value += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(value);
      value = "";
    } else if (char === "\n") {
      row.push(value.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }

  if (value.length || row.length) {
    row.push(value.replace(/\r$/, ""));
    rows.push(row);
  }

  return rows.filter((csvRow) => csvRow.some((cell) => String(cell).trim() !== ""));
}

function escapeCsvCell(value) {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(rows) {
  return rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n") + "\r\n";
}

function normalize(value) {
  return String(value == null ? "" : value).trim();
}

function rowToObject(headers, row) {
  const object = {};
  headers.forEach((header, index) => {
    object[header] = row[index] == null ? "" : row[index];
  });
  return object;
}

function combineAddress(line1, line2, pincode) {
  return [line1, line2, pincode].map(normalize).filter(Boolean).join(", ");
}

function formatCountry(country) {
  const clean = normalize(country);
  return clean.toUpperCase() === "IN" ? "India" : clean;
}

function formatPaymentType(cod) {
  const clean = normalize(cod);
  if (clean === "1") return "COD";
  if (clean === "0") return "Prepaid";
  return clean;
}

function parseDispatchDate(value) {
  const clean = normalize(value);
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean);
  if (!match) return { formatted: clean, month: "", valid: false };

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return { formatted: clean, month: "", valid: false };
  }

  return {
    formatted: `${String(day).padStart(2, "0")}-${String(month).padStart(2, "0")}-${year}`,
    month: MONTHS[month - 1],
    valid: true,
  };
}

function validateHeaders(headers) {
  return REQUIRED_COLUMNS.filter((column) => !headers.includes(column));
}

function processSaleOrders(csvText) {
  const parsed = parseCsv(csvText);
  if (parsed.length < 2) {
    throw new Error("The uploaded file must include a header row and at least one data row.");
  }

  const headers = parsed[0].map((header) => header.replace(/^\uFEFF/, "").trim());
  const missingColumns = validateHeaders(headers);
  if (missingColumns.length) {
    throw new Error(`Missing required columns: ${missingColumns.join(", ")}`);
  }

  const warnings = [];
  const unknownChannels = new Set();
  const unknownPaymentValues = new Set();
  let invalidDispatchDates = 0;
  let removedBusyKidsRows = 0;

  const outputRows = [];
  for (const sourceRow of parsed.slice(1)) {
    const row = rowToObject(headers, sourceRow);
    const sku = normalize(row["Item SKU Code"]);
    const itemName = normalize(row["Item Type Name"]);

    if (sku === BUSY_KIDS_SKU || itemName === BUSY_KIDS_NAME) {
      removedBusyKidsRows += 1;
      continue;
    }

    const channel = normalize(row["Channel Name"]);
    const commission = COMMISSION_BY_CHANNEL[channel] || "";
    if (!commission) unknownChannels.add(channel || "(blank)");

    const paymentType = formatPaymentType(row.COD);
    if (paymentType !== "COD" && paymentType !== "Prepaid") {
      unknownPaymentValues.add(normalize(row.COD) || "(blank)");
    }

    const dispatch = parseDispatchDate(row["Dispatch Date"]);
    if (!dispatch.valid) invalidDispatchDates += 1;

    outputRows.push([
      sku,
      itemName,
      normalize(row["Display Order Code"]),
      channel,
      commission,
      normalize(row["Shipping Address Name"]),
      combineAddress(
        row["Shipping Address Line 1"],
        row["Shipping Address Line 2"],
        row["Shipping Address Pincode"]
      ),
      normalize(row["Shipping Address City"]),
      normalize(row["Shipping Address State"]),
      formatCountry(row["Shipping Address Country"]),
      normalize(row["Notification Mobile"]),
      normalize(row.MRP),
      normalize(row["Packet Number"]),
      "",
      paymentType,
      normalize(row.Discount),
      dispatch.formatted,
      dispatch.month,
      "0",
      "Shipped",
    ]);
  }

  if (unknownChannels.size) {
    warnings.push(`Unknown channel values found: ${Array.from(unknownChannels).join(", ")}`);
  }
  if (unknownPaymentValues.size) {
    warnings.push(`Unknown COD values found: ${Array.from(unknownPaymentValues).join(", ")}`);
  }
  if (invalidDispatchDates) {
    warnings.push(`${invalidDispatchDates} row(s) had an invalid or unexpected dispatch date.`);
  }

  return {
    headers: OUTPUT_HEADERS,
    rows: outputRows,
    csv: toCsv([OUTPUT_HEADERS, ...outputRows]),
    warnings,
    summary: {
      uploadedRows: parsed.length - 1,
      removedBusyKidsRows,
      exportedRows: outputRows.length,
      outputColumns: OUTPUT_HEADERS.length,
      unknownChannels: Array.from(unknownChannels),
      invalidDispatchDates,
    },
  };
}

module.exports = {
  REQUIRED_COLUMNS,
  OUTPUT_HEADERS,
  processSaleOrders,
  parseCsv,
  toCsv,
};
