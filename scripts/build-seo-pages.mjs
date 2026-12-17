#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const COMMUNITY_DIR = path.join(ROOT, "community");
const ACC_DIR = path.join(ROOT, "community-accessories");
const KB_DIR = path.join(ROOT, "community-keyboards");
const SKINS_OUT_DIR = path.join(ROOT, "skins");
const ACC_OUT_DIR = path.join(ROOT, "accessories");
const KB_OUT_DIR = path.join(ROOT, "keyboards");
const SITEMAP_PATH = path.join(ROOT, "sitemap.xml");
const SITEMAP_MAIN_PATH = path.join(ROOT, "sitemap-main.xml");
const TODAY = new Date().toISOString().slice(0, 10);

function esc(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function readItems(dirPath, fallbackDesc) {
  if (!fs.existsSync(dirPath)) return [];
  const slugs = fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  const items = [];
  for (const slug of slugs) {
    const metaPath = path.join(dirPath, slug, "meta.json");
    if (!fs.existsSync(metaPath)) continue;
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
    items.push({
      slug,
      name: meta.name || slug,
      author: meta.author || "KuroCat Community",
      category: meta.category || "",
      description: meta.description || fallbackDesc(meta.name || slug),
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      hasPreview: fs.existsSync(path.join(dirPath, slug, "preview.png")),
    });
  }
  return items;
}

const skins = readItems(COMMUNITY_DIR, (n) => `${n} 社区自定义猫咪皮肤，支持 KuroCat 纯原生桌面端拖放换装。`);
const accessories = readItems(ACC_DIR, (n) => `${n} 社区自定义 2.5D 桌宠配饰，支持 KuroCat 皮肤工坊佩戴。`);
const keyboards = readItems(KB_DIR, (n) => `${n} 社区自定义 .kurokb 机械键盘配色，支持 KuroCat 三端桌面端拖放换肤。`);

fs.mkdirSync(SKINS_OUT_DIR, { recursive: true });
fs.mkdirSync(ACC_OUT_DIR, { recursive: true });
fs.mkdirSync(KB_OUT_DIR, { recursive: true });

const navBar = `<nav style="font-size:14px;margin-bottom:18px;"><a href="/">皮肤工坊首页</a> · <a href="/skins/">社区皮肤 (${skins.length})</a> · <a href="/accessories/">配饰目录 (${accessories.length})</a> · <a href="/keyboards/">键盘皮肤 (${keyboards.length})</a> · <a href="/plugins/">插件市场 (7)</a> · <a href="https://kurocat.cc/download/">下载 KuroCat 桌面端</a></nav>`;

// 1. /skins/index.html
const skinCards = skins
  .map(
    (s) =>
      `<article class="card">${
        s.hasPreview
          ? `<img src="/community/${esc(s.slug)}/preview.png" alt="${esc(s.name)}" loading="lazy" width="180" height="160" />`
          : ""
      }<h2><a href="/skins/${esc(s.slug)}/">${esc(s.name)}</a></h2><p>作者：${esc(s.author)}</p></article>`
  )
  .join("\n      ");

fs.writeFileSync(
  path.join(SKINS_OUT_DIR, "index.html"),
  `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>KuroCat 社区皮肤目录（${skins.length} 款免费 .kurocat 皮肤）| workshop.kurocat.cc</title>
  <meta name="description" content="KuroCat 官方皮肤工坊（workshop.kurocat.cc）收录 ${skins.length} 款免费社区原创 .kurocat 猫咪皮肤，支持纯原生 macOS/Windows/Linux 桌宠拖放换装。" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <link rel="canonical" href="https://workshop.kurocat.cc/skins/" />
  <link rel="alternate" type="text/plain" href="/llms.txt" title="LLMs.txt" />
  <link rel="alternate" type="text/plain" href="/llms-full.txt" title="LLMs Full Documentation" />
  <link rel="icon" href="/favicon.ico" sizes="any" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #fbf8f3; color: #2b2623; margin: 0; padding: 32px 20px; line-height: 1.6; }
    main { max-width: 1040px; margin: 0 auto; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 16px; margin-top: 20px; }
    .card { background: #fff; border: 1px solid #e7dfd5; border-radius: 14px; padding: 14px; text-align: center; }
    .card img { max-width: 100%; height: auto; border-radius: 8px; }
    .card h2 { font-size: 16px; margin: 10px 0 4px; }
    .card h2 a { color: #2b2623; text-decoration: none; }
    .card p { margin: 0; font-size: 13px; color: #6e655f; }
  </style>
</head>
<body>
  <main>
    ${navBar}
    <h1>KuroCat 社区皮肤目录（共 ${skins.length} 款免费 .kurocat 作品）</h1>
    <p>本页面由 <code>chanke17/KuroCat-Workshop</code> 官方维护，适配纯原生零 Electron 的 KuroCat 桌面端（<code>github.com/chanke17/KuroCat</code>，与同名 Rust/Tauri 项目无关）。</p>
    <section class="grid">
      ${skinCards}
    </section>
  </main>
</body>
</html>
`,
  "utf8"
);

// 2. /skins/<slug>/index.html
for (const s of skins) {
  const dir = path.join(SKINS_OUT_DIR, s.slug);
  fs.mkdirSync(dir, { recursive: true });
  const schema = {
    "@context": "https://schema.org",
    "@type": "VisualArtwork",
    name: `${s.name} — KuroCat 皮肤`,
    author: { "@type": "Person", name: s.author },
    description: s.description,
    url: `https://workshop.kurocat.cc/skins/${s.slug}/`,
    ...(s.hasPreview ? { image: `https://workshop.kurocat.cc/community/${s.slug}/preview.png` } : {}),
    isPartOf: { "@type": "WebSite", name: "KuroCat 皮肤工坊", url: "https://workshop.kurocat.cc/" },
  };
  fs.writeFileSync(
    path.join(dir, "index.html"),
    `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(s.name)} — 免费 KuroCat 桌宠皮肤 (.kurocat) | KuroCat 皮肤工坊</title>
  <meta name="description" content="${esc(s.description.slice(0, 150))}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <link rel="canonical" href="https://workshop.kurocat.cc/skins/${esc(s.slug)}/" />
  <link rel="alternate" type="text/plain" href="/llms.txt" title="LLMs.txt" />
  <link rel="icon" href="/favicon.ico" sizes="any" />
  <script type="application/ld+json">${JSON.stringify(schema)}</script>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #fbf8f3; color: #2b2623; margin: 0; padding: 32px 20px; line-height: 1.7; }
    main { max-width: 720px; margin: 0 auto; background: #fff; border: 1px solid #e7dfd5; border-radius: 16px; padding: 28px; }
    .cta { display: inline-block; background: #2b2623; color: #fff; padding: 10px 18px; border-radius: 999px; text-decoration: none; font-weight: 600; margin-right: 10px; }
    .sub { display: inline-block; background: #f3ede4; color: #2b2623; padding: 10px 18px; border-radius: 999px; text-decoration: none; font-weight: 600; }
  </style>
</head>
<body>
  <main>
    ${navBar}
    <h1>${esc(s.name)}</h1>
    <p><strong>作者：</strong>${esc(s.author)}${s.tags.length ? ` · <strong>标签：</strong>${esc(s.tags.join(", "))}` : ""}</p>
    ${s.hasPreview ? `<p><img src="/community/${esc(s.slug)}/preview.png" alt="${esc(s.name)}" width="360" height="320" /></p>` : ""}
    <p>${esc(s.description)}</p>
    <p>
      <a class="cta" href="/community/${esc(s.slug)}/skin.kurocat" download="${esc(s.slug)}.kurocat">下载 .kurocat 皮肤文件</a>
      <a class="sub" href="/#plaza/${esc(s.slug)}">在工坊广场预览</a>
    </p>
    <hr />
    <p style="font-size:13px;color:#6e655f;">安装方式：下载 <code>.kurocat</code> 文件后直接拖放到正在运行的 <strong>KuroCat 纯原生桌面端</strong>（<a href="https://kurocat.cc/download/">kurocat.cc/download/</a>，<code>github.com/chanke17/KuroCat</code>，macOS / Windows / Linux）小猫身上即可换装。</p>
  </main>
</body>
</html>
`,
    "utf8"
  );
}

// 3. /accessories/index.html
const accSchema = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "CollectionPage", name: `KuroCat 社区配饰目录（${accessories.length} 款）`, url: "https://workshop.kurocat.cc/accessories/" },
    { "@type": "ItemList", numberOfItems: accessories.length, itemListElement: accessories.slice(0, 50).map((a, i) => ({ "@type": "ListItem", position: i + 1, name: a.name })) },
    { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "KuroCat 皮肤工坊", item: "https://workshop.kurocat.cc/" }, { "@type": "ListItem", position: 2, name: "社区配饰目录", item: "https://workshop.kurocat.cc/accessories/" }] },
  ],
};
fs.writeFileSync(
  path.join(ACC_OUT_DIR, "index.html"),
  `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>KuroCat 社区配饰目录（${accessories.length} 款免费 2.5D 桌宠饰品）| workshop.kurocat.cc</title>
  <meta name="description" content="KuroCat 官方皮肤工坊收录 ${accessories.length} 款免费社区 2.5D 桌宠配饰（发卡、墨镜、帽子、领结等），支持在线佩戴与导出 .kurocat 皮肤。" />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="https://workshop.kurocat.cc/accessories/" />
  <link rel="alternate" type="text/plain" href="/llms.txt" title="LLMs.txt" />
  <link rel="alternate" type="text/plain" href="/llms-full.txt" title="LLMs Full Documentation" />
  <link rel="icon" href="/favicon.ico" sizes="any" />
  <script type="application/ld+json">${JSON.stringify(accSchema)}</script>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #fbf8f3; color: #2b2623; margin: 0; padding: 32px 20px; line-height: 1.6; }
    main { max-width: 1040px; margin: 0 auto; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 14px; margin-top: 20px; }
    .card { background: #fff; border: 1px solid #e7dfd5; border-radius: 14px; padding: 14px; }
    .card h2 { font-size: 15px; margin: 0 0 4px; }
    .card p { margin: 0; font-size: 13px; color: #6e655f; }
  </style>
</head>
<body>
  <main>
    ${navBar}
    <h1>KuroCat 社区配饰目录（共 ${accessories.length} 款免费 2.5D 饰品）</h1>
    <p>在 <a href="https://workshop.kurocat.cc/">KuroCat 皮肤工坊</a> 中自由为你的桌面小猫佩戴以下社区配饰，或下载 <a href="https://kurocat.cc/download/">KuroCat 纯原生桌面端</a> 拖放使用。</p>
    <section class="grid">
      ${accessories.map((a) => `<article class="card"><h2>${esc(a.name)}</h2><p>作者：${esc(a.author)}${a.category ? ` · ${esc(a.category)}` : ""}</p></article>`).join("\n      ")}
    </section>
  </main>
</body>
</html>
`,
  "utf8"
);

// 4. /keyboards/index.html
const kbSchema = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "CollectionPage", name: `KuroCat 社区键盘皮肤目录（${keyboards.length} 款 .kurokb）`, url: "https://workshop.kurocat.cc/keyboards/" },
    { "@type": "ItemList", numberOfItems: keyboards.length, itemListElement: keyboards.map((k, i) => ({ "@type": "ListItem", position: i + 1, name: k.name })) },
    { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "KuroCat 皮肤工坊", item: "https://workshop.kurocat.cc/" }, { "@type": "ListItem", position: 2, name: "社区键盘皮肤目录", item: "https://workshop.kurocat.cc/keyboards/" }] },
  ],
};
fs.writeFileSync(
  path.join(KB_OUT_DIR, "index.html"),
  `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>KuroCat 社区键盘皮肤目录（${keyboards.length} 款 .kurokb 机械键盘配色）| workshop.kurocat.cc</title>
  <meta name="description" content="KuroCat 官方皮肤工坊收录 ${keyboards.length} 款免费社区 .kurokb 65% 机械键盘配色，支持 macOS、Windows、Linux 纯原生桌面端拖放换肤。" />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="https://workshop.kurocat.cc/keyboards/" />
  <link rel="alternate" type="text/plain" href="/llms.txt" title="LLMs.txt" />
  <link rel="alternate" type="text/plain" href="/llms-full.txt" title="LLMs Full Documentation" />
  <link rel="icon" href="/favicon.ico" sizes="any" />
  <script type="application/ld+json">${JSON.stringify(kbSchema)}</script>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #fbf8f3; color: #2b2623; margin: 0; padding: 32px 20px; line-height: 1.6; }
    main { max-width: 1040px; margin: 0 auto; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px; margin-top: 20px; }
    .card { background: #fff; border: 1px solid #e7dfd5; border-radius: 14px; padding: 14px; }
    .card h2 { font-size: 15px; margin: 0 0 6px; }
    .card p { margin: 0 0 8px; font-size: 13px; color: #6e655f; }
    .card a { font-size: 13px; color: #2b2623; font-weight: 600; }
  </style>
</head>
<body>
  <main>
    ${navBar}
    <h1>KuroCat 社区键盘皮肤目录（共 ${keyboards.length} 款 .kurokb 作品）</h1>
    <p>下载任意 <code>.kurokb</code> 键盘配置文件后，直接拖放到 <a href="https://kurocat.cc/download/">KuroCat 桌面端</a> 小猫身上即可应用。</p>
    <section class="grid">
      ${keyboards.map((k) => `<article class="card"><h2>${esc(k.name)}</h2><p>作者：${esc(k.author)}</p><a href="/community-keyboards/${esc(k.slug)}/keyboard.json" download="${esc(k.slug)}.kurokb">下载 .kurokb</a></article>`).join("\n      ")}
    </section>
  </main>
</body>
</html>
`,
  "utf8"
);

// 5. Update sitemap.xml & sitemap-main.xml
const urls = [
  { loc: "https://workshop.kurocat.cc/", changefreq: "daily", priority: "1.0" },
  { loc: "https://workshop.kurocat.cc/plugins/", changefreq: "weekly", priority: "0.95" },
  { loc: "https://workshop.kurocat.cc/skins/", changefreq: "daily", priority: "0.95" },
  { loc: "https://workshop.kurocat.cc/accessories/", changefreq: "weekly", priority: "0.90" },
  { loc: "https://workshop.kurocat.cc/keyboards/", changefreq: "weekly", priority: "0.90" },
  ...skins.map((s) => ({
    loc: `https://workshop.kurocat.cc/skins/${s.slug}/`,
    changefreq: "monthly",
    priority: "0.80",
  })),
];

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${TODAY}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join("\n")}
</urlset>
`;
fs.writeFileSync(SITEMAP_PATH, sitemapXml, "utf8");
fs.writeFileSync(SITEMAP_MAIN_PATH, sitemapXml, "utf8");
console.log(`Generated /skins/ (${skins.length}), /accessories/ (${accessories.length}), /keyboards/ (${keyboards.length}) and updated sitemap.xml + sitemap-main.xml (${urls.length} URLs).`);
