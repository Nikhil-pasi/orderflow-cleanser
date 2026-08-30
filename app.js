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

const BUSY_KIDS_SKU = "NESTA-Act";
const BUSY_KIDS_NAME = "Busy Kids Mega Pack 1000+ Educational Activity Sheets";

const form = document.querySelector("#uploadForm");
const fileInput = document.querySelector("#fileInput");
const fileLabel = document.querySelector("#fileLabel");
const message = document.querySelector("#message");
const downloadBtn = document.querySelector("#downloadBtn");
const previewNote = document.querySelector("#previewNote");
const previewHead = document.querySelector("#previewTable thead");
const previewBody = document.querySelector("#previewTable tbody");

let processedCsv = "";
let processedFilename = "processed_sale_orders.csv";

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

function processSaleOrders(csvText) {
  const parsed = parseCsv(csvText.replace(/^\uFEFF/, ""));
  if (parsed.length < 2) {
    throw new Error("The uploaded file must include a header row and at least one data row.");
  }

  const headers = parsed[0].map((header) => header.replace(/^\uFEFF/, "").trim());
  const missingColumns = REQUIRED_COLUMNS.filter((column) => !headers.includes(column));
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
    },
  };
}

function setMetric(id, value) {
  document.querySelector(id).textContent = String(value);
}

function setMessage(text, type = "") {
  message.className = type ? `message ${type}` : "message";
  message.textContent = text;
}

function renderPreview(headers, rows) {
  previewHead.innerHTML = "";
  previewBody.innerHTML = "";

  const headRow = document.createElement("tr");
  headers.forEach((header, index) => {
    const th = document.createElement("th");
    th.textContent = header || `Blank ${index + 1}`;
    headRow.appendChild(th);
  });
  previewHead.appendChild(headRow);

  rows.forEach((row) => {
    const tr = document.createElement("tr");
    row.forEach((value) => {
      const td = document.createElement("td");
      td.textContent = value;
      tr.appendChild(td);
    });
    previewBody.appendChild(tr);
  });
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Unable to read the selected file."));
    reader.readAsText(file);
  });
}

fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  fileLabel.textContent = file ? `${file.name} (${Math.ceil(file.size / 1024)} KB)` : "CSV files up to 25 MB";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const file = fileInput.files[0];
  if (!file) {
    setMessage("Choose the sale order CSV first.", "error");
    return;
  }

  downloadBtn.disabled = true;
  setMessage("Processing sheet...");

  try {
    const csvText = await readFileAsText(file);
    const result = processSaleOrders(csvText);

    processedCsv = result.csv;
    processedFilename = file.name.replace(/\.[^.]+$/, "") + "_processed.csv";

    setMetric("#uploadedRows", result.summary.uploadedRows);
    setMetric("#removedRows", result.summary.removedBusyKidsRows);
    setMetric("#exportedRows", result.summary.exportedRows);
    setMetric("#outputColumns", result.summary.outputColumns);

    const previewRows = result.rows.slice(0, 25);
    renderPreview(result.headers, previewRows);
    previewNote.textContent = `Showing ${previewRows.length} of ${result.summary.exportedRows} rows`;

    const warningText = result.warnings.length ? ` Warnings: ${result.warnings.join(" ")}` : "";
    setMessage(`Processed successfully.${warningText}`, result.warnings.length ? "" : "success");
    downloadBtn.disabled = false;
  } catch (error) {
    setMessage(error.message, "error");
  }
});

downloadBtn.addEventListener("click", () => {
  if (!processedCsv) return;

  const blob = new Blob([processedCsv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = processedFilename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
});
