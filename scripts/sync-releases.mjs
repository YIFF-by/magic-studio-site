import { readFile, writeFile } from 'node:fs/promises';
const file = new URL('../data/releases.json', import.meta.url);
const data = JSON.parse(await readFile(file, 'utf8'));
if (!data.products.some(product => product.id === 'magiccast')) {
  data.products.push({
    id: 'magiccast', name: 'MagicCast', repository: 'YIFF-by/magic-studio-site',
    releaseTagPrefix: 'magiccast-v', historyUrl: 'https://github.com/YIFF-by/magic-studio-site/releases',
    platformLabel: 'macOS · Apple 芯片与 Intel', supportNote: 'macOS 11 及以上。自动填表需新版 Microsoft Edge。'
  });
}
for (const product of data.products) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'Magic-Studio' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const endpoint = product.releaseTagPrefix ? 'releases?per_page=100' : 'releases/latest';
  const response = await fetch(`https://api.github.com/repos/${product.repository}/${endpoint}`, { headers, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${product.name}: GitHub 返回 ${response.status}，保留原清单`);
  const payload = await response.json();
  const release = product.releaseTagPrefix ? payload.find(item => !item.draft && !item.prerelease && item.tag_name.startsWith(product.releaseTagPrefix)) : payload;
  if (!release) throw new Error(`${product.name}: 未找到正式版本，保留原清单`);
  if (release.draft || release.prerelease) throw new Error(`${product.name}: 非正式版本`);
  const assets = release.assets.filter(asset => asset.state === 'uploaded');
  const asset = assets.find(asset => asset.name.startsWith(`${product.name}-`) && /-Mac-plugin\.pkg$/.test(asset.name))
    ?? assets.find(asset => asset.name.startsWith(`${product.name}-`) && /macOS-universal\.dmg$/.test(asset.name))
    ?? assets.find(asset => asset.name.startsWith(`${product.name}-`) && /macOS-universal\.zip$/.test(asset.name));
  const checksum = asset && assets.find(item => item.name === `${asset.name}.sha256`);
  if (!asset || !checksum || !asset.size) throw new Error(`${product.name}: 缺少通用安装包或校验文件，保留原清单`);
  const versionTag = product.releaseTagPrefix ? release.tag_name.slice(product.releaseTagPrefix.length) : release.tag_name;
  const version = versionTag.match(/^v?(\d+\.\d+\.\d+)(?:$|[-+])/)?.[1];
  if (!version) throw new Error(`${product.name}: 版本标签无效，保留原清单`);
  if (!asset.name.startsWith(product.name + '-' + (product.releaseTagPrefix ? '' : 'v') + version + '-')) {
    throw new Error(product.name + ' 安装包版本与标签不匹配');
  }
  if (product.id === 'magicfile') {
    product.supportNote = version === '0.13.50' ? 'macOS 13.5 及以上。应用未签名，请核对来源和校验值。' : '支持 macOS 13.5 及以上。';
  }
  const updatedAt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date(asset.updated_at || release.published_at));
  Object.assign(product, { version, updatedAt, format: asset.name.endsWith('.pkg') ? 'PKG' : asset.name.endsWith('.dmg') ? 'DMG' : 'ZIP', sizeBytes: asset.size, downloadUrl: asset.browser_download_url, checksumUrl: checksum.browser_download_url });
  if (product.releaseTagPrefix) product.guideUrl = release.html_url;
  delete product.publishedAt;
  console.log(`${product.name} ${product.version} (${product.format})`);
}
// Atomic at the product-set level: do not overwrite the file if any lookup fails.
await writeFile(file, JSON.stringify(data, null, 2) + '\n');
