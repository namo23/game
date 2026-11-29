/* 把本地 D:\gift-cloud 的内容推到 GitHub 的 namo23/game，触发 Cloudflare 自动部署。
 *
 * 用法：
 *   $env:GITHUB_TOKEN = 'ghp_...'
 *   node scripts/push.mjs
 *
 * 只用 api.github.com（这台机器到 github.com 的 git 通道不通，API 通）。
 * 文件按内容比对，只有变了的才提交；本地删掉的文件也会在远端删掉（限白名单）。
 */
import fs from "node:fs";
import path from "node:path";
import https from "node:https";

const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
const OWNER = process.env.GH_OWNER || "namo23";
const REPO = process.env.GH_REPO || "game";
const BRANCH = process.env.GH_BRANCH || "main";
const ROOT = path.resolve(import.meta.dirname, "..");
const MESSAGE = process.env.GH_MESSAGE || "feat: 接入 gift v2（属性 / 36 件奖品 / 接星星 / 好友串门 / 控制端）";

// 只提交这些目录/文件，避免把 node_modules 之类塞上去
const INCLUDE_PREFIX = ["public/", "src/", "scripts/"];
const INCLUDE_FILES = [
  "wrangler.jsonc", "package.json", "package-lock.json",
  "DEPLOYMENT.md", "README.md", ".gitignore"
];
// 远端有、本地没有时可以删掉的路径（换掉旧的 demo 前端）
const DELETE_ALLOW = ["public/game.js", "public/styles.css", "scripts/smoke.mjs"];

if (!TOKEN) {
  console.error("缺少 GITHUB_TOKEN。用法：$env:GITHUB_TOKEN='ghp_...'; node scripts/push.mjs");
  process.exit(1);
}

function req(method, apiPath, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const options = {
      hostname: "api.github.com",
      path: `/repos/${OWNER}/${REPO}${apiPath}`,
      method,
      headers: {
        "user-agent": "gift-push",
        accept: "application/vnd.github+json",
        authorization: `Bearer ${TOKEN}`,
        "content-type": "application/json",
        ...(data ? { "content-length": Buffer.byteLength(data) } : {})
      }
    };
    const r = https.request(options, (res) => {
      let buf = "";
      res.setEncoding("utf8");
      res.on("data", (d) => { buf += d; });
      res.on("end", () => {
        let obj = null;
        try { obj = JSON.parse(buf); } catch { obj = buf; }
        resolve({ status: res.statusCode, data: obj });
      });
    });
    r.on("error", reject);
    if (data) r.write(data);
    r.end();
  });
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function want(rel) {
  if (INCLUDE_FILES.includes(rel)) return true;
  return INCLUDE_PREFIX.some((p) => rel.startsWith(p));
}

async function remoteSha(rel) {
  const r = await req("GET", `/contents/${encodeURIComponent(rel).replace(/%2F/g, "/")}?ref=${BRANCH}`);
  if (r.status === 200 && r.data && r.data.sha) return r.data.sha;
  return null;
}

async function main() {
  console.log(`推送到 ${OWNER}/${REPO}@${BRANCH}`);
  const files = walk(ROOT)
    .map((f) => path.relative(ROOT, f).replace(/\\/g, "/"))
    .filter(want);

  let ok = 0;
  let changed = 0;
  const errors = [];

  for (const rel of files) {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    const sha = await remoteSha(rel);

    // 内容比对
    if (sha) {
      const cur = await req("GET", `/contents/${rel}?ref=${BRANCH}`);
      if (cur.status === 200 && cur.data && cur.data.content) {
        const remote = Buffer.from(cur.data.content.replace(/\s/g, ""), "base64");
        if (remote.equals(buf)) { ok++; continue; }
      }
    }

    const body = {
      message: MESSAGE,
      content: buf.toString("base64"),
      branch: BRANCH
    };
    if (sha) body.sha = sha;

    const put = await req("PUT", `/contents/${rel}`, body);
    if (put.status === 200 || put.status === 201) {
      ok++; changed++;
      console.log(`  ↑ ${rel}`);
    } else {
      errors.push(`${rel}: ${put.status} ${JSON.stringify(put.data).slice(0, 160)}`);
      console.error(`  ✗ ${rel}: ${put.status}`);
    }
  }

  for (const rel of DELETE_ALLOW) {
    const sha = await remoteSha(rel);
    if (!sha) continue;
    const del = await req("DELETE", `/contents/${rel}`, { message: MESSAGE, sha, branch: BRANCH });
    if (del.status === 200) {
      changed++;
      ok++;
      console.log(`  − ${rel}`);
    } else {
      errors.push(`${rel} delete: ${del.status}`);
    }
  }

  console.log(`\n完成：${ok} 个文件，其中 ${changed} 个有变化`);
  if (errors.length) {
    console.log("失败：");
    errors.forEach((e) => console.log("  - " + e));
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error("崩了：", e.message);
  process.exitCode = 1;
});
