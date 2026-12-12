import { createHash } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Exact x265 ABI and its MinGW runtime from pillow-heif 1.8.1 (cp312-win_amd64).
const libraries = {
  'libx265-217-276e7d75772a32bd086b54d54e01fd11.dll': '44df67a67937277dc37c1fab3424c756ce3afd29ed55191f81234242048b2e59',
  'libgcc_s_seh-1-60817ff87b1fa8e35c12cd1a333734a3.dll': 'cf4e3bf58021159dc25a76b6cbee77e6403e756688937476a575203d1715cc5c',
  'libstdc++-6-e4d43a335d57132a6ec3004cece76b4f.dll': '815e046ec8ccf046c637abe6c718d3e0f608540bb4792207248296791edebfe9',
  'libwinpthread-1-71c5c74678606753e0a2f79ceb8c68f9.dll': '71c5c74678606753e0a2f79ceb8c68f928e6bb679163b0341c9e2d568a9c9360',
};

export function shareHeifEncoder(distribution, bin) {
  const packages = join(distribution, 'Lib/site-packages');
  for (const [name, expected] of Object.entries(libraries)) {
    const digest = createHash('sha256').update(readFileSync(join(packages, name))).digest('hex');
    if (digest !== expected) throw new Error('Incompatible pillow-heif dependency: ' + name);
  }
  for (const name of Object.keys(libraries)) renameSync(join(packages, name), join(bin, name));
  // The Windows loader searches beside ffmpeg.exe. Register that same private
  // directory for Python extension modules even with -I and an empty PATH.
  writeFileSync(join(packages, 'opendirector_media.pth'),
    'import os, sys; os.add_dll_directory(os.path.abspath(os.path.join(sys.prefix, "..", "..", "bin")))\n');
}
