const http = require("http");
const fs = require("fs");
const path = require("path");
const { processSaleOrders } = require("./src/processor");

const PORT = Number(process.env.PORT || 4175);
const PUBLIC_DIR = path.join(__dirname, "public");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(body);
}

function sendJson(res, status, value) {
  send(res, status, JSON.stringify(value), {
    "Content-Type": "application/json; charset=utf-8",
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 25 * 1024 * 1024) {
        reject(new Error("File is too large. Please upload a file under 25 MB."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function getBoundary(contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || "");
  return match ? match[1] || match[2] : "";
}

function extractMultipartFile(body, boundary) {
  const delimiter = Buffer.from(`--${boundary}`);
  const parts = [];
  let start = body.indexOf(delimiter);

  while (start !== -1) {
    const next = body.indexOf(delimiter, start + delimiter.length);
    if (next === -1) break;
    parts.push(body.subarray(start + delimiter.length, next));
    start = next;
  }

  for (const rawPart of parts) {
    let part = rawPart;
    if (part.subarray(0, 2).toString() === "\r\n") part = part.subarray(2);
    if (part.subarray(0, 2).toString() === "--") continue;

    const headerEnd = part.indexOf(Buffer.from("\r\n\r\n"));
    if (headerEnd === -1) continue;

    const headerText = part.subarray(0, headerEnd).toString("utf8");
    if (!/name="file"/i.test(headerText)) continue;

    const filenameMatch = /filename="([^"]*)"/i.exec(headerText);
    let content = part.subarray(headerEnd + 4);
    if (content.subarray(content.length - 2).toString() === "\r\n") {
      content = content.subarray(0, content.length - 2);
    }

    return {
      filename: filenameMatch ? filenameMatch[1] : "sale-orders.csv",
      text: content.toString("utf8").replace(/^\uFEFF/, ""),
    };
  }

  return null;
}

function safeStaticPath(urlPath) {
  const cleanPath = urlPath === "/" ? "/index.html" : decodeURIComponent(urlPath);
  const resolved = path.normalize(path.join(PUBLIC_DIR, cleanPath));
  return resolved.startsWith(PUBLIC_DIR) ? resolved : null;
}

async function handleProcess(req, res) {
  try {
    const boundary = getBoundary(req.headers["content-type"]);
    if (!boundary) {
      sendJson(res, 400, { error: "Upload must be sent as multipart form data." });
      return;
    }

    const body = await readBody(req);
    const upload = extractMultipartFile(body, boundary);
    if (!upload || !upload.text.trim()) {
      sendJson(res, 400, { error: "No readable CSV file was uploaded." });
      return;
    }

    const result = processSaleOrders(upload.text);
    const outputName = upload.filename.replace(/\.[^.]+$/, "") + "_processed.csv";
    sendJson(res, 200, {
      filename: outputName,
      csv: result.csv,
      summary: result.summary,
      preview: result.rows.slice(0, 25),
      headers: result.headers,
      warnings: result.warnings,
    });
  } catch (error) {
    sendJson(res, 422, { error: error.message || "Unable to process file." });
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === "POST" && url.pathname === "/api/process") {
    handleProcess(req, res);
    return;
  }

  if (req.method !== "GET") {
    send(res, 405, "Method not allowed", { Allow: "GET, POST" });
    return;
  }

  const filePath = safeStaticPath(url.pathname);
  if (!filePath) {
    send(res, 403, "Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      send(res, 404, "Not found");
      return;
    }
    send(res, 200, content, {
      "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream",
    });
  });
});

server.listen(PORT, () => {
  console.log(`OrderFlow Cleanser is running at http://127.0.0.1:${PORT}`);
});
