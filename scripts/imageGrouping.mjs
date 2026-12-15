import { createHash } from "node:crypto";
import sharp from "sharp";

const HASH_SIZE = 32;
const LOW_FREQUENCY_SIZE = 8;
const MAX_PHASH_DISTANCE = 4;
const MAX_DHASH_DISTANCE = 8;

const DCT_NORMALIZATIONS = Float64Array.from(
  { length: LOW_FREQUENCY_SIZE },
  (_, frequency) =>
    Math.sqrt(2 / HASH_SIZE) / (frequency === 0 ? Math.sqrt(2) : 1)
);
const DCT_COSINES = Array.from({ length: LOW_FREQUENCY_SIZE }, (_, frequency) =>
  Float64Array.from({ length: HASH_SIZE }, (_, position) =>
    Math.cos((Math.PI / HASH_SIZE) * (position + 0.5) * frequency)
  )
);

function hammingDistance(left, right) {
  let value = BigInt(`0x${left}`) ^ BigInt(`0x${right}`);
  let distance = 0;

  while (value > 0n) {
    value &= value - 1n;
    distance += 1;
  }

  return distance;
}

function isNearDuplicate(left, right) {
  return (
    hammingDistance(left.perceptualHash, right.perceptualHash) <=
      MAX_PHASH_DISTANCE &&
    hammingDistance(left.differenceHash, right.differenceHash) <=
      MAX_DHASH_DISTANCE
  );
}

export async function inspectImageFingerprint(image) {
  const oriented = sharp(image).rotate();
  const metadata = await oriented.metadata();
  const [perceptualPixels, differencePixels] = await Promise.all([
    sharp(image)
      .rotate()
      .resize(HASH_SIZE, HASH_SIZE, { fit: "fill" })
      .greyscale()
      .raw()
      .toBuffer(),
    sharp(image)
      .rotate()
      .resize(9, 8, { fit: "fill" })
      .greyscale()
      .raw()
      .toBuffer(),
  ]);
  const rowDct = new Float64Array(HASH_SIZE * LOW_FREQUENCY_SIZE);

  for (let row = 0; row < HASH_SIZE; row += 1) {
    for (let frequency = 0; frequency < LOW_FREQUENCY_SIZE; frequency += 1) {
      let sum = 0;
      for (let column = 0; column < HASH_SIZE; column += 1) {
        sum +=
          perceptualPixels[row * HASH_SIZE + column] *
          DCT_COSINES[frequency][column];
      }
      rowDct[row * LOW_FREQUENCY_SIZE + frequency] =
        sum * DCT_NORMALIZATIONS[frequency];
    }
  }

  const coefficients = [];
  for (let vertical = 0; vertical < LOW_FREQUENCY_SIZE; vertical += 1) {
    for (let horizontal = 0; horizontal < LOW_FREQUENCY_SIZE; horizontal += 1) {
      let sum = 0;
      for (let row = 0; row < HASH_SIZE; row += 1) {
        sum +=
          DCT_COSINES[vertical][row] *
          rowDct[row * LOW_FREQUENCY_SIZE + horizontal];
      }
      coefficients.push(sum * DCT_NORMALIZATIONS[vertical]);
    }
  }

  const medianCoefficients = coefficients.slice(1).sort((left, right) => left - right);
  const median = medianCoefficients[Math.floor(medianCoefficients.length / 2)];
  let perceptualHash = 0n;
  for (const coefficient of coefficients) {
    perceptualHash =
      (perceptualHash << 1n) | (coefficient > median ? 1n : 0n);
  }

  let differenceHash = 0n;
  for (let row = 0; row < 8; row += 1) {
    for (let column = 0; column < 8; column += 1) {
      differenceHash =
        (differenceHash << 1n) |
        (differencePixels[row * 9 + column] >
        differencePixels[row * 9 + column + 1]
          ? 1n
          : 0n);
    }
  }

  return {
    width: metadata.width,
    height: metadata.height,
    perceptualHash: perceptualHash.toString(16).padStart(16, "0"),
    differenceHash: differenceHash.toString(16).padStart(16, "0"),
  };
}

export function groupImageEntries(entries) {
  const parents = entries.map((_, index) => index);
  const find = (index) => {
    if (parents[index] !== index) parents[index] = find(parents[index]);
    return parents[index];
  };
  const conflicts = [];

  for (let left = 0; left < entries.length; left += 1) {
    for (let right = left + 1; right < entries.length; right += 1) {
      const first = entries[left];
      const second = entries[right];
      if (!isNearDuplicate(first, second)) continue;

      const perceptualDistance = hammingDistance(
        first.perceptualHash,
        second.perceptualHash
      );
      const differenceDistance = hammingDistance(
        first.differenceHash,
        second.differenceHash
      );

      if (first.label !== second.label) {
        conflicts.push({
          first,
          second,
          perceptualDistance,
          differenceDistance,
        });
        continue;
      }

      const firstRoot = find(left);
      const secondRoot = find(right);
      if (firstRoot !== secondRoot) parents[secondRoot] = firstRoot;
    }
  }

  const groups = new Map();
  const entryIndices = new Map(entries.map((entry, index) => [entry, index]));
  entries.forEach((entry, index) => {
    const root = find(index);
    const members = groups.get(root) || [];
    members.push(entry);
    groups.set(root, members);
  });

  const conflictingRoots = new Set(
    conflicts.flatMap(({ first, second }) => [
      find(entryIndices.get(first)),
      find(entryIndices.get(second)),
    ])
  );
  const representatives = [];
  const duplicateGroups = [];
  let duplicateImagesOmitted = 0;
  let conflictingImagesExcluded = 0;

  for (const [root, members] of groups) {
    if (conflictingRoots.has(root)) {
      conflictingImagesExcluded += members.length;
      continue;
    }

    const orderedMembers = [...members].sort(
      (left, right) =>
        right.width * right.height - left.width * left.height ||
        left.digest.localeCompare(right.digest)
    );
    const groupDigest = createHash("sha256")
      .update(
        orderedMembers
          .map((entry) => entry.digest)
          .sort()
          .join("\n")
      )
      .digest("hex");
    const representative = {
      ...orderedMembers[0],
      sourceGroup: groupDigest,
    };

    representatives.push(representative);
    duplicateImagesOmitted += members.length - 1;
    if (members.length > 1) {
      duplicateGroups.push({
        label: representative.label,
        source_group: groupDigest,
        retained_source_path: representative.sourcePath,
        omitted_source_paths: orderedMembers
          .slice(1)
          .map((entry) => entry.sourcePath),
      });
    }
  }

  return {
    representatives,
    duplicateGroups,
    conflicts: conflicts.map(
      ({ first, second, perceptualDistance, differenceDistance }) => ({
        first: first.sourcePath,
        firstLabel: first.label,
        second: second.sourcePath,
        secondLabel: second.label,
        perceptualDistance,
        differenceDistance,
      })
    ),
    duplicateImagesOmitted,
    conflictingImagesExcluded,
  };
}
