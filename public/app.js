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

  const data = new FormData();
  data.append("file", file);

  downloadBtn.disabled = true;
  setMessage("Processing sheet...");

  try {
    const response = await fetch("/api/process", {
      method: "POST",
      body: data,
    });
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Processing failed.");
    }

    processedCsv = result.csv;
    processedFilename = result.filename;

    setMetric("#uploadedRows", result.summary.uploadedRows);
    setMetric("#removedRows", result.summary.removedBusyKidsRows);
    setMetric("#exportedRows", result.summary.exportedRows);
    setMetric("#outputColumns", result.summary.outputColumns);

    renderPreview(result.headers, result.preview);
    previewNote.textContent = `Showing ${result.preview.length} of ${result.summary.exportedRows} rows`;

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
