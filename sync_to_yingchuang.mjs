#!/usr/bin/env node
/**
 * 将 AI漫剧工作流/产出分镜/ 中的标准分镜文档 (.md / .txt)
 * 直接同步写入 傻逼映创.app 的当前激活剧目 (project.json + drama-library.json)。
 *
 * 用法：
 *   node sync_to_yingchuang.mjs                 # 同步 产出分镜/ 下全部 .md/.txt
 *   node sync_to_yingchuang.mjs 第1集分镜.md     # 仅同步指定文件
 *   node sync_to_yingchuang.mjs --dry-run       # 仅预览解析结果，不写入磁盘
 *   node sync_to_yingchuang.mjs --drama "剧名"   # 指定目标剧目（默认当前激活剧目）
 */

import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const APP_ROOT = "/Users/zhishu/Desktop/墨鱼丸工作台.app/Contents/Resources/app";
const DATA_DIR = path.join(APP_ROOT, "data");
const LIBRARY_FILE = path.join(DATA_DIR, "drama-library.json");
const STORYBOARD_DIR = path.join(__dirname, "产出分镜");

const { appendImportedStoryboards } = await import(
  path.join(APP_ROOT, "electron/storyboard-asset-pipeline.mjs")
);
const { groupChapters } = await import(
  path.join(APP_ROOT, "electron/chapters.mjs")
);

function isAppRunning() {
  try {
    const out = execSync('pgrep -f "墨鱼丸工作台.app/Contents/MacOS/Electron"', {
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim();
    return out.length > 0;
  } catch {
    return false;
  }
}

function parseArgs(argv) {
  const args = { dryRun: false, force: false, drama: null, files: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--force") args.force = true;
    else if (a === "--drama" && argv[i + 1]) args.drama = argv[++i];
    else args.files.push(a);
  }
  return args;
}

function collectFiles(targets) {
  const cleanTargets = targets.filter((t) => typeof t === "string" && t.trim().length > 0);
  if (cleanTargets.length > 0) {
    return cleanTargets.map((t) => {
      const p = path.isAbsolute(t) ? t : path.join(STORYBOARD_DIR, t);
      if (!fs.existsSync(p) || !fs.statSync(p).isFile()) {
        throw new Error(`找不到指定文件: ${p}`);
      }
      return p;
    });
  }
  if (!fs.existsSync(STORYBOARD_DIR)) {
    throw new Error(`找不到分镜目录: ${STORYBOARD_DIR}`);
  }
  return fs
    .readdirSync(STORYBOARD_DIR)
    .filter((f) => /\.(md|txt|markdown)$/i.test(f) && !f.startsWith("."))
    .map((f) => path.join(STORYBOARD_DIR, f))
    .filter((p) => fs.statSync(p).isFile())
    .sort((a, b) => a.localeCompare(b, "zh-CN", { numeric: true }));
}

function writeAtomic(filePath, dataObj) {
  const tmp = `${filePath}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(dataObj), "utf8");
  fs.renameSync(tmp, filePath);
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.dryRun && !args.force && isAppRunning()) {
    console.error(
      "❌ 检测到「傻逼映创.app」正在运行！\n" +
        "   为避免软件退出时用内存覆盖磁盘数据，请先退出「傻逼映创」后再运行本脚本（或加 --dry-run 预览）。"
    );
    process.exit(1);
  }

  if (!fs.existsSync(LIBRARY_FILE)) {
    throw new Error(`找不到剧目索引文件: ${LIBRARY_FILE}`);
  }
  const library = JSON.parse(fs.readFileSync(LIBRARY_FILE, "utf8"));
  const targetDrama = args.drama
    ? library.dramas.find((d) => d.id === args.drama || d.name === args.drama)
    : library.dramas.find((d) => d.id === library.activeId) || library.dramas[0];

  if (!targetDrama) {
    throw new Error(`未找到目标剧目: ${args.drama || library.activeId}`);
  }

  const projectFile = path.join(DATA_DIR, "dramas", targetDrama.id, "project.json");
  if (!fs.existsSync(projectFile)) {
    throw new Error(`找不到剧目数据文件: ${projectFile}`);
  }

  const files = collectFiles(args.files);
  if (files.length === 0) {
    console.log(`ℹ️ ${STORYBOARD_DIR} 中暂无可同步的 .md / .txt 分镜文件。`);
    return;
  }

  const newDocs = files.map((fp) => ({
    id: randomUUID(),
    name: path.basename(fp),
    content: fs.readFileSync(fp, "utf8"),
    importedAt: new Date().toISOString(),
  }));

  const currentState = JSON.parse(fs.readFileSync(projectFile, "utf8"));
  const { state: nextState, added } = appendImportedStoryboards(currentState, newDocs);

  if (added.length === 0) {
    console.log("ℹ️ 所有文件均已存在且内容未变化，无需重复写入。");
    return;
  }

  const chapters = groupChapters(nextState.documents || [], nextState.videos || []);
  const summary = {
    drama: `${targetDrama.name} (${targetDrama.id})`,
    addedDocs: added.length,
    totalDocuments: (nextState.documents || []).length,
    totalChapters: chapters.length,
    totalVideos: (nextState.videos || []).length,
    totalAssets: (nextState.assets || []).length,
  };

  if (args.dryRun) {
    console.log("🔍 [Dry Run] 解析预览结果（未写入磁盘）：");
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  // 写入前自动备份
  fs.copyFileSync(projectFile, `${projectFile}.bak`);
  writeAtomic(projectFile, nextState);

  const nowIso = new Date().toISOString();
  const nextLibrary = {
    ...library,
    dramas: library.dramas.map((d) =>
      d.id === targetDrama.id
        ? {
            ...d,
            updatedAt: nowIso,
            documentCount: summary.totalDocuments,
            chapterCount: summary.totalChapters,
            videoCount: summary.totalVideos,
            assetCount: summary.totalAssets,
          }
        : d
    ),
  };
  writeAtomic(LIBRARY_FILE, nextLibrary);

  console.log("✅ 已成功同步写入「傻逼映创.app」！");
  console.log(JSON.stringify(summary, null, 2));
}

main();
