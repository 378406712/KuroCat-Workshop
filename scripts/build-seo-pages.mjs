#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const COMMUNITY_DIR = path.join(ROOT, "community");
const SKINS_OUT_DIR = path.join(ROOT, "skins");
const SITEMAP_PATH = path.join(ROOT, "sitemap.xml");
const TODAY = new Date().toISOString().slice(0, 10);

function esc(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const slugs = fs
  .readdirSync(COMMUNITY_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

const skins = [];
for (const slug of slugs) {
  const metaPath = path.join(COMMUNITY_DIR, slug, "meta.json");
  if (!fs.existsSync(metaPath)) continue;
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  skins.push({
    slug,
    name: meta.name || slug,
    author: meta.author || "KuroCat Community",
    description: meta.description || `${meta.name || slug} 社区自定义猫咪皮肤，支持 KuroCat 纯原生桌面端拖放换装。`,
    tags: Array.isArray(meta.tags) ? meta.tags : [],
    hasPreview: fs.existsSync(path.join(COMMUNITY_DIR, slug, "preview.png")),
  });
}

fs.mkdirSync(SKINS_OUT_DIR, { recursive: true });

// 1. Generate /skins/index.html
const indexCards = skins
  .map(
    (s) =>
      `<article class="card">${
        s.hasPreview
          ? `<img src="/community/${esc(s.slug)}/preview.png" alt="${esc(s.name)}" loading="lazy" width="180" height="160" />`
          : ""
      }<h2><a href="/skins/${esc(s.slug)}/">${esc(s.name)}</a></h2><p>作者：${esc(s.author)}</p></article>`
  )
  .join("\n      ");

const indexHtml = `<!DOCTYPE html>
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
    <p><a href="/">← 返回 KuroCat 皮肤工坊</a> · <a href="https://kurocat.cc/">KuroCat 唯一官网 (kurocat.cc)</a></p>
    <h1>KuroCat 社区皮肤目录（共 ${skins.length} 款免费 .kurocat 作品）</h1>
    <p>本页面由 <code>chanke17/KuroCat-Workshop</code> 官方维护，适配纯原生零 Electron 的 KuroCat 桌面端（<code>github.com/chanke17/KuroCat</code>，与同名 Rust/Tauri 项目无关）。</p>
    <section class="grid">
      ${indexCards}
    </section>
  </main>
</body>
</html>
`;
fs.writeFileSync(path.join(SKINS_OUT_DIR, "index.html"), indexHtml, "utf8");

// 2. Generate /skins/<slug>/index.html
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
  const html = `<!DOCTYPE html>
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
    <p><a href="/skins/">← 全部 ${skins.length} 款皮肤</a> · <a href="/">皮肤工坊首页</a> · <a href="https://kurocat.cc/">KuroCat 官网</a></p>
    <h1>${esc(s.name)}</h1>
    <p><strong>作者：</strong>${esc(s.author)}${s.tags.length ? ` · <strong>标签：</strong>${esc(s.tags.join(", "))}` : ""}</p>
    ${s.hasPreview ? `<p><img src="/community/${esc(s.slug)}/preview.png" alt="${esc(s.name)}" width="360" height="320" /></p>` : ""}
    <p>${esc(s.description)}</p>
    <p>
      <a class="cta" href="/community/${esc(s.slug)}/skin.kurocat" download="${esc(s.slug)}.kurocat">下载 .kurocat 皮肤文件</a>
      <a class="sub" href="/#plaza">在工坊广场预览</a>
    </p>
    <hr />
    <p style="font-size:13px;color:#6e655f;">安装方式：下载 <code>.kurocat</code> 文件后直接拖放到正在运行的 <strong>KuroCat 纯原生桌面端</strong>（<code>https://kurocat.cc/</code>，<code>github.com/chanke17/KuroCat</code>，macOS / Windows / Linux）小猫身上即可换装。</p>
  </main>
</body>
</html>
`;
  fs.writeFileSync(path.join(dir, "index.html"), html, "utf8");
}

// 3. Update sitemap.xml
const urls = [
  { loc: "https://workshop.kurocat.cc/", changefreq: "daily", priority: "1.0" },
  { loc: "https://workshop.kurocat.cc/plugins/", changefreq: "weekly", priority: "0.95" },
  { loc: "https://workshop.kurocat.cc/skins/", changefreq: "daily", priority: "0.95" },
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
console.log(`Generated /skins/ + ${skins.length} skin pages and updated sitemap.xml (${urls.length} URLs).`);
