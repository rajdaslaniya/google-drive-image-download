const express = require("express");
const axios = require("axios");
const archiver = require("archiver");
const cors = require("cors");

const app = express();

// ✅ Enable CORS
app.use(cors({ origin: "*" }));

// ✅ Parse JSON
app.use(express.json());

/**
 * Extract fileId from Google Drive URL
 */
function extractFileId(url) {
  const match = url.match(/\/d\/(.*?)\//);
  return match ? match[1] : null;
}

/**
 * Better Google Drive download URL
 */
function getDownloadUrl(fileId) {
  return `https://drive.usercontent.google.com/download?id=${fileId}&export=download`;
}

/**
 * Extract filename from headers
 */
function getFileNameFromHeaders(headers, index) {
  const disposition = headers["content-disposition"];

  if (disposition && disposition.includes("filename=")) {
    let filename = disposition.split("filename=")[1].replace(/"/g, "").trim();

    return filename;
  }

  return `file_${index}`;
}

/**
 * Get file extension from content-type
 */
function getFileExtension(contentType) {
  if (!contentType) return "";

  if (contentType.includes("pdf")) return ".pdf";
  if (contentType.includes("jpeg")) return ".jpg";
  if (contentType.includes("png")) return ".png";
  if (contentType.includes("zip")) return ".zip";
  if (contentType.includes("json")) return ".json";
  if (contentType.includes("msword")) return ".doc";
  if (contentType.includes("spreadsheet")) return ".xlsx";

  return "";
}

/**
 * POST /download-zip
 */
app.post("/download-zip", async (req, res) => {
  try {
    let { files } = req.body;

    if (!files || !files.length) {
      return res.status(400).json({ message: "No files provided" });
    }

    // ✅ Remove duplicates using fileId
    const uniqueMap = new Map();

    files.forEach((url) => {
      const id = extractFileId(url);
      if (id && !uniqueMap.has(id)) {
        uniqueMap.set(id, url);
      }
    });

    files = Array.from(uniqueMap.values());

    console.log("✅ Unique files:", files.length);

    // ✅ Set ZIP headers
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", "attachment; filename=files.zip");

    const archive = archiver("zip", {
      zlib: { level: 9 },
    });

    archive.pipe(res);

    for (let i = 0; i < files.length; i++) {
      const fileId = extractFileId(files[i]);
      if (!fileId) continue;

      const downloadUrl = getDownloadUrl(fileId);

      try {
        const response = await axios({
          method: "GET",
          url: downloadUrl,
          responseType: "stream",
          maxRedirects: 5,
          headers: {
            "User-Agent": "Mozilla/5.0",
          },
        });

        const contentType = response.headers["content-type"];

        // ❌ Skip HTML response (Google warning page)
        if (contentType && contentType.includes("text/html")) {
          console.error(`❌ Skipped file ${i + 1} (HTML response)`);
          continue;
        }

        // ✅ Get filename
        let fileName = getFileNameFromHeaders(response.headers, i + 1);

        // ✅ Clean invalid characters
        fileName = fileName.replace(/[<>:"/\\|?*]+/g, "_");

        // ✅ Ensure extension exists
        if (!fileName.includes(".")) {
          const ext = getFileExtension(contentType);
          fileName += ext;
        }

        archive.append(response.data, {
          name: fileName,
        });

        console.log(`✅ Added: ${fileName}`);
      } catch (err) {
        console.error(`❌ Failed file ${i + 1}:`, err.message);
      }
    }

    await archive.finalize();
  } catch (error) {
    console.error("🔥 Error:", error);
    res.status(500).send("Error creating zip");
  }
});

app.listen(3000, () => {
  console.log("🚀 Server running at http://localhost:3000");
});
