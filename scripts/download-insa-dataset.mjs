import { inflateRawSync } from "node:zlib";
import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const outputDirectory = path.join(root, "data", "raw", "insa-soil");
const recordUrl = "https://zenodo.org/api/records/13322242";
const archiveUrl =
  "https://zenodo.org/api/records/13322242/files/RGB_Camera.zip/content";
const requestHeaders = {
  Accept: "application/json",
  "User-Agent": "SoilSense dataset downloader",
};
const labels = new Map([
  ["ClayKaolinite", "clay_kaolinite"],
  ["Gravel", "gravel"],
  ["Gravel-Hostun", "gravel_hostun_mixture"],
  ["Gravel-SyntheticSand", "gravel_synthetic_sand_mixture"],
  ["SandHostun", "hostun_sand"],
  ["Silt-Limon", "silt_limon"],
  ["SyntheticSand", "synthetic_sand"],
]);
const defaultPerLabel = 3;
const maximumPerLabel = 10;

function assertRangeResponse(response, expectedStart, expectedEnd) {
  const contentRange = response.headers.get("content-range");
  const match = contentRange?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);

  if (
    response.status !== 206 ||
    !match ||
    Number(match[1]) !== expectedStart ||
    Number(match[2]) !== expectedEnd
  ) {
    throw new Error(
      `The dataset server returned an unexpected partial response for bytes ${expectedStart}-${expectedEnd}.`
    );
  }

  return Number(match[3]);
}

async function fetchRange(start, end, totalSize) {
  const response = await fetch(archiveUrl, {
    headers: { ...requestHeaders, Range: `bytes=${start}-${end}` },
  });
  const actualSize = assertRangeResponse(response, start, end);

  if (totalSize !== undefined && actualSize !== totalSize) {
    throw new Error("The dataset archive size changed during download.");
  }

  return Buffer.from(await response.arrayBuffer());
}

function readCentralDirectory(buffer) {
  let eocdOffset = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));

  if (eocdOffset < 0 || eocdOffset + 22 > buffer.length) {
    throw new Error("The dataset ZIP index could not be read.");
  }

  const entryCount = buffer.readUInt16LE(eocdOffset + 10);
  const directorySize = buffer.readUInt32LE(eocdOffset + 12);
  const directoryOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (
    entryCount === 0xffff ||
    directorySize === 0xffffffff ||
    directoryOffset === 0xffffffff
  ) {
    throw new Error("ZIP64 archives are not supported by this downloader.");
  }

  return { entryCount, directorySize, directoryOffset };
}

function parseEntries(directory, expectedCount) {
  const entries = [];

  for (let offset = 0; offset < directory.length;) {
    if (directory.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error("The dataset ZIP index contains an invalid entry.");
    }

    const method = directory.readUInt16LE(offset + 10);
    const crc32 = directory.readUInt32LE(offset + 16);
    const compressedSize = directory.readUInt32LE(offset + 20);
    const uncompressedSize = directory.readUInt32LE(offset + 24);
    const filenameLength = directory.readUInt16LE(offset + 28);
    const extraLength = directory.readUInt16LE(offset + 30);
    const commentLength = directory.readUInt16LE(offset + 32);
    const localHeaderOffset = directory.readUInt32LE(offset + 42);
    const name = directory
      .toString("utf8", offset + 46, offset + 46 + filenameLength)
      .replaceAll("\\", "/");

    if (
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff
    ) {
      throw new Error("ZIP64 image entries are not supported.");
    }

    entries.push({
      name,
      method,
      crc32,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      filenameLength,
    });
    offset += 46 + filenameLength + extraLength + commentLength;
  }

  if (entries.length !== expectedCount) {
    throw new Error("The dataset ZIP index is incomplete.");
  }

  return entries;
}

async function extractEntry(entry, archiveSize) {
  const prefixLength = 30 + entry.filenameLength + 4096;
  const requestedEnd =
    entry.localHeaderOffset + prefixLength + entry.compressedSize - 1;
  const segment = await fetchRange(
    entry.localHeaderOffset,
    requestedEnd,
    archiveSize
  );

  if (segment.readUInt32LE(0) !== 0x04034b50) {
    throw new Error(`Invalid ZIP file header for ${entry.name}.`);
  }

  const localFilenameLength = segment.readUInt16LE(26);
  const extraLength = segment.readUInt16LE(28);
  const dataOffset = 30 + localFilenameLength + extraLength;

  if (
    localFilenameLength !== entry.filenameLength ||
    extraLength > 4096 ||
    dataOffset + entry.compressedSize > segment.length
  ) {
    throw new Error(`Unsupported ZIP header for ${entry.name}.`);
  }

  const compressed = segment.subarray(
    dataOffset,
    dataOffset + entry.compressedSize
  );
  let image;

  if (entry.method === 0) {
    image = compressed;
  } else if (entry.method === 8) {
    image = inflateRawSync(compressed, {
      maxOutputLength: entry.uncompressedSize,
    });
  } else {
    throw new Error(`Unsupported ZIP compression method for ${entry.name}.`);
  }

  if (image.length !== entry.uncompressedSize) {
    throw new Error(`The downloaded image is incomplete: ${entry.name}.`);
  }

  return image;
}

async function main() {
  const perLabel = Number(process.argv[2] || defaultPerLabel);

  if (
    !Number.isInteger(perLabel) ||
    perLabel < 1 ||
    perLabel > maximumPerLabel
  ) {
    throw new Error(
      `Choose between 1 and ${maximumPerLabel} images per soil label.`
    );
  }

  const recordResponse = await fetch(recordUrl, { headers: requestHeaders });

  if (!recordResponse.ok) {
    throw new Error(`Zenodo metadata request failed (${recordResponse.status}).`);
  }

  const record = await recordResponse.json();

  if (
    record.id !== 13322242 ||
    record.metadata?.license?.id !== "cc-by-4.0" ||
    record.status !== "published"
  ) {
    throw new Error(
      "The Zenodo record is not the expected published CC BY 4.0 dataset."
    );
  }

  const tailLength = 128 * 1024;
  const tailResponse = await fetch(archiveUrl, {
    headers: { ...requestHeaders, Range: `bytes=-${tailLength}` },
  });
  const tailRange = tailResponse.headers
    .get("content-range")
    ?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);

  if (tailResponse.status !== 206 || !tailRange) {
    throw new Error("The dataset server does not support safe partial downloads.");
  }

  const archiveSize = Number(tailRange[3]);
  const tailStart = Number(tailRange[1]);
  const tail = Buffer.from(await tailResponse.arrayBuffer());
  const { entryCount, directorySize, directoryOffset } =
    readCentralDirectory(tail);
  const directory = await fetchRange(
    directoryOffset,
    directoryOffset + directorySize - 1,
    archiveSize
  );
  const images = parseEntries(directory, entryCount)
    .map((entry) => {
      const match = entry.name.match(/^RGB_Camera\/([^/]+)\/(.+\.png)$/i);
      if (!match || !labels.has(match[1])) return null;
      const relativeName = match[2];

      return {
        ...entry,
        label: labels.get(match[1]),
        group: relativeName.includes("/")
          ? relativeName.slice(0, relativeName.lastIndexOf("/"))
          : "",
        filename: relativeName
          .replaceAll("/", "__")
          .replace(/[^a-z0-9._-]/gi, "_"),
      };
    })
    .filter(Boolean);

  if (tailStart + tail.length !== archiveSize) {
    throw new Error("The dataset ZIP tail is incomplete.");
  }

  const groupedImages = new Map();

  for (const image of images.sort((left, right) =>
    left.name.localeCompare(right.name)
  )) {
    const groups = groupedImages.get(image.label) || new Map();
    const groupImages = groups.get(image.group) || [];
    groupImages.push(image);
    groups.set(image.group, groupImages);
    groupedImages.set(image.label, groups);
  }

  if (groupedImages.size !== labels.size) {
    throw new Error("The dataset archive is missing one or more soil labels.");
  }

  const selected = new Map();

  for (const [label, groups] of groupedImages) {
    const groupEntries = [...groups.entries()].sort(([left], [right]) =>
      left.localeCompare(right)
    );
    const labelImages = [];

    while (labelImages.length < perLabel) {
      let addedImage = false;

      for (const [, groupImages] of groupEntries) {
        const nextImage = groupImages.shift();
        if (!nextImage) continue;

        labelImages.push(nextImage);
        addedImage = true;
        if (labelImages.length === perLabel) break;
      }

      if (!addedImage) break;
    }

    selected.set(label, labelImages);
  }

  let downloaded = 0;

  for (const [label, labelImages] of selected) {
    const directoryPath = path.join(outputDirectory, label);
    await mkdir(directoryPath, { recursive: true });

    for (const image of labelImages) {
      const destination = path.join(directoryPath, image.filename);

      try {
        await access(destination);
        continue;
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }

      const bytes = await extractEntry(image, archiveSize);
      await writeFile(destination, bytes, { flag: "wx" });
      downloaded += 1;
      console.log(`Downloaded ${label}/${image.filename}`);
    }
  }

  console.log(
    `Downloaded ${downloaded} image(s) across ${selected.size} licensed soil labels.`
  );
  console.log(
    "This is a capped starter subset; the source archive is much larger."
  );
}

main().catch((error) => {
  console.error("Dataset download failed:", error.message);
  process.exitCode = 1;
});
